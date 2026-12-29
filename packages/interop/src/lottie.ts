// Export to Lottie (bodymovin 5): a composition and the compositions it
// nests become a Lottie animation that lottie-web and the native players read.
//   - keyframes with Bézier eases map one to one (same tangent model);
//     expressions, links and modifiers are baked frame by frame
//   - shapes become shape layers (rect, ellipse, path, fill, stroke, gradients)
//   - text becomes a text layer (static weight); images are embedded
//   - groups become null parents; nested compositions become precomps
//   - clips become alpha track mattes; blur and drop shadow become Lottie effects
// A layer drawn by code comes as pictures where the caller can draw it (plan
// D16): one still picture when it does not change, a picture per frame
// otherwise, the weight reported. What Lottie cannot express otherwise
// (finishing effects, motion blur) is left out and reported in `warnings`.

import { hasPathMods, matchPaths, pathsMatch, cornersAsked, rectCornersOutline, withHeads, drawnPathOf, ellipseOutline, dashRuns, taperedStroke, trimRuns, type TrimProps, isShapedEase, drawingAt, Evaluator, pathLength, physicalAlign, textDirection, textPathOf, fontSettings, isRuns, plainText, getAt, localFrame, modsOf, parseColor, pointer, propKind, resolveTokens, staticValue, type Composition, type TrammeDoc, type Keyframe, type Layer, type PathValue, type PropDef, type Registry, type TextAnimator } from '@tramme/core';
import { toBase64 } from './bytes.ts';
import { frameInLayer, jsonData, plainHost, type CodeDrawing } from './code-drawing.ts';
import { exportedTextBox, isBoxText } from './text-box.ts';
import { pngFile } from './png.ts';
import { straightKeys } from './lottie-keys.ts';
import { lottieTextAnimators } from './lottie-text-animators.ts';

type Json = Record<string, any>;

export interface LottieOptions {
  compId?: string;
  /** bytes of an asset file, for embedding images (Node: read from disk) */
  readAsset?: (assetId: string) => { data: Uint8Array; mime: string; width: number; height: number } | null;
  /** how layers drawn by code come in: their pictures, frame by frame (a page or the sandbox gives them; without, they are left out) */
  code?: CodeDrawing;
}

/** the most pictures a layer drawn by code takes in Lottie: a minute at 30 fps (the rest of a longer layer holds its last picture) */
export const LOTTIE_PICTURE_FRAMES = 1800;

export interface LottieResult { lottie: Json; warnings: string[] }

const r3 = (x: number) => Math.round(x * 1000) / 1000;
/** a path's first contour as Lottie's path */
const lottiePath = (p: PathValue) => { const z = p.v.map(() => [0, 0]); return { c: !!p.closed, v: p.v.map((q) => q.map(r3)), i: (p.i ?? z).map((q) => q.map(r3)), o: (p.o ?? z).map((q) => q.map(r3)) }; };
const rgba01 = (css: string) => { const [r, g, b, a] = parseColor(css); return [r3(r / 255), r3(g / 255), r3(b / 255), r3(a)]; };

class Exporter {
  doc: TrammeDoc;
  ev: Evaluator;
  reg: Registry;
  opts: LottieOptions;
  warnings: string[] = [];
  assets: Json[] = [];
  fonts = new Map<string, Json>();
  private precomps = new Set<string>();

  constructor(doc: TrammeDoc, reg: Registry, opts: LottieOptions) {
    this.doc = doc; this.reg = reg; this.opts = opts;
    this.ev = new Evaluator(doc, reg, { data: jsonData(opts.code, opts.readAsset) });
  }

  warn(s: string) { if (!this.warnings.includes(s)) this.warnings.push(s); }

  // ── properties ─────────────────────────────────────────────
  /**
   * A Lottie property from a Tramme one: keyframes as keyframes when they
   * are plain, a baked track otherwise, a static value when nothing moves.
   */
  prop(compId: string, address: string, raw: unknown, def: PropDef, map: (v: unknown) => number[] | number, range: [number, number], spatial = false): Json {
    const comp = this.doc.compositions[compId];
    const fps = comp.fps;
    const kind = raw === undefined ? 'static' : propKind(raw);
    // a spring, steps or a curve by its points (plan L1) is no Bézier: the track is baked, sampled frame by frame
    const plain = kind === 'keyframes' && !(raw as any).$expr && !modsOf(raw) && ['number', 'vec2', 'color'].includes(def.type) && !this.shaped((raw as { $k: Keyframe[] }).$k);
    if (kind === 'static' && !modsOf(raw)) return { a: 0, k: map(this.ev.value(address, range[0], compId)) };
    if (plain) {
      const keys = (raw as { $k: Keyframe[] }).$k;
      if (keys.length === 1) return { a: 0, k: map(resolveTokens(def.type, keys[0].v, this.doc.tokens)) };
      return {
        a: 1,
        k: keys.map((key, i) => {
          const s = map(resolveTokens(def.type, key.v, this.doc.tokens));
          const out: Json = { t: r3(key.t * fps), s: Array.isArray(s) ? s : [s] };
          if (i < keys.length - 1) {
            const e = this.bezier(key.ease);
            if (e === 'hold') out.h = 1;
            else { out.o = { x: [e[0]], y: [e[1]] }; out.i = { x: [e[2]], y: [e[3]] }; }
            // a point's tangents through space (plan K8): Lottie's own
            if (spatial) { const bo = key.bend?.out, bi = keys[i + 1].bend?.in; out.to = bo ? [r3(bo[0]), r3(bo[1]), 0] : [0, 0, 0]; out.ti = bi ? [r3(bi[0]), r3(bi[1]), 0] : [0, 0, 0]; }
          }
          return out;
        }),
      };
    }
    return this.bake(compId, address, map, range, spatial);
  }

  /** whether a segment's curve, or a token it names, is a spring, steps or points (plan L1), which Lottie has no key for */
  shaped(keys: Keyframe[]): boolean {
    return keys.slice(0, -1).some((k) => isShapedEase(typeof k.ease === 'string' && k.ease.startsWith('@') ? this.doc.tokens[k.ease.slice(1)]?.value : k.ease));
  }

  bezier(e: Keyframe['ease']): [number, number, number, number] | 'hold' {
    if (e === undefined || e === 'linear') return [0, 0, 1, 1];
    if (e === 'hold') return 'hold';
    if (typeof e === 'string') { const v = this.doc.tokens[e.slice(1)]?.value; return Array.isArray(v) ? (v as any) : [0, 0, 1, 1]; }
    return Array.isArray(e) ? e : [0, 0, 1, 1];
  }

  /** sample every frame, then keep only the frames needed for linear keys to stay within 0.01 of every sample */
  bake(compId: string, address: string, map: (v: unknown) => number[] | number, [a, b]: [number, number], spatial: boolean): Json {
    const fps = this.doc.compositions[compId].fps;
    const f0 = Math.floor(a * fps), f1 = Math.ceil(b * fps);
    const vals: number[][] = [];
    for (let f = f0; f <= f1; f++) {
      const v = map(this.ev.value(address, f / fps, compId));
      vals.push(Array.isArray(v) ? v : [v]);
    }
    return straightKeys(vals, f0, spatial);
  }

  // ── layers ─────────────────────────────────────────────────
  transform(compId: string, id: string, layer: Layer, range: [number, number], extraAnchor: [number, number] = [0, 0], scaleBy: [number, number] = [1, 1]): Json {
    const t = layer.transform || {};
    const d = (k: string): PropDef => ({ anchor: { type: 'vec2', default: [0, 0] }, position: { type: 'vec2', default: [0, 0] }, scale: { type: 'vec2', default: [1, 1] }, rotation: { type: 'number', default: 0 }, opacity: { type: 'number', default: 1 } } as Record<string, PropDef>)[k];
    const A = `${id}.transform.`;
    return {
      // anchor' = (anchor + extra) / scaleBy: the inner framing of images and nested compositions
      a: this.prop(compId, A + 'anchor', t.anchor, d('anchor'), (v) => { const [x, y] = v as number[]; return [r3((x + extraAnchor[0]) / scaleBy[0]), r3((y + extraAnchor[1]) / scaleBy[1]), 0]; }, range, true),
      p: this.prop(compId, A + 'position', t.position, d('position'), (v) => [r3((v as number[])[0]), r3((v as number[])[1]), 0], range, true),
      s: this.prop(compId, A + 'scale', t.scale, d('scale'), (v) => [r3((v as number[])[0] * 100 * scaleBy[0]), r3((v as number[])[1] * 100 * scaleBy[1]), 100], range),
      // a layer turned with its path: Lottie adds the path's direction itself (ao), so its own rotation goes alone
      r: t.orient && !modsOf(t.rotation) && propKind(t.rotation ?? 0) === 'static' ? { a: 0, k: r3(Number(resolveTokens('number', staticValue(t.rotation ?? 0), this.doc.tokens)) || 0) } : this.prop(compId, A + 'rotation', t.rotation, d('rotation'), (v) => r3(v as number), range),
      o: this.prop(compId, A + 'opacity', t.opacity, d('opacity'), (v) => r3((v as number) * 100), range),
    };
  }

  /** Lottie layers of a composition (top first, as Lottie wants) */
  layers(compId: string): Json[] {
    const comp = this.doc.compositions[compId];
    const out: Json[] = [];
    let ind = 0;
    const walk = (ids: string[], parent: number | null, range: [number, number]) => {
      for (let i = ids.length - 1; i >= 0; i--) {
        const id = ids[i], layer = comp.layers[id];
        if (!layer || layer.visible === false) continue;
        const r: [number, number] = [Math.max(range[0], layer.in ?? 0), Math.min(range[1], layer.out ?? comp.duration)];
        if (r[1] <= r[0]) continue;
        const made = this.layer(compId, id, layer, r, ++ind);
        if (!made) continue;
        if (parent !== null) made.parent = parent;
        if (layer.clip && comp.layers[layer.clip]) {
          const matte = this.layer(compId, layer.clip, comp.layers[layer.clip], r, ++ind);
          if (matte) {
            matte.td = 1;
            if (parent !== null) matte.parent = parent;
            out.push(matte);
            made.tt = 1;
          } else this.warn(`clip of "${layer.name ?? id}" not exported`);
        }
        out.push(made);
        if (layer.children?.length && !(this.reg.hasNode(layer.type) && this.reg.node(layer.type).shapeChildren)) walk(layer.children, made.ind, r);
      }
    };
    walk(comp.order, null, [0, comp.duration]);
    return out;
  }

  base(compId: string, id: string, layer: Layer, range: [number, number], ind: number, ty: number): Json {
    const fps = this.doc.compositions[compId].fps;
    const out: Json = { ddd: 0, ind, ty, nm: layer.name ?? id, sr: 1, ao: layer.transform?.orient ? 1 : 0, ip: r3(range[0] * fps), op: r3(range[1] * fps), st: 0, bm: BLEND[layer.blend ?? 'normal'] ?? 0 };
    if (layer.blend && BLEND[layer.blend] === undefined) this.warn(`"${layer.name ?? id}": blend mode ${layer.blend} has no Lottie equivalent, drawn normally`);
    const fx = this.effects(compId, id, layer, range);
    if (fx.length) out.ef = fx;
    return out;
  }

  layer(compId: string, id: string, layer: Layer, range: [number, number], ind: number): Json | null {
    const name = layer.name ?? id;
    const turned = (v: unknown) => v !== undefined && v !== null && v !== 0;
    if (turned(layer.transform?.rotationX) || turned(layer.transform?.rotationY) || layer.effects?.some((e) => e.type === 'fx.pin')) this.warn(`"${name}" is turned or pinned in perspective: drawn flat in Lottie`);
    if (turned(layer.transform?.skewX) || turned(layer.transform?.skewY)) this.warn(`"${name}" is slanted: drawn without its slant in Lottie`);
    if (!this.reg.hasNode(layer.type)) { this.warn(`unknown type "${layer.type}": "${name}" left out`); return null; }
    const P = (n: string) => layer.props?.[n];
    const def = (n: string) => this.reg.node(layer.type).props[n];
    const at = (n: string) => this.ev.value(`${id}.${n}`, range[0], compId);
    // a shape given as a path (plan J1) goes the way of shape.path
    // a rectangle whose corners are not all one round radius (plan J2) goes that way too, as its path
    const cornered = layer.type === 'shape.rect' && cornersAsked(Object.fromEntries(['radiusTopLeft', 'radiusTopRight', 'radiusBottomRight', 'radiusBottomLeft', 'cornerStyle', 'radiusUnit'].map((k) => [k, staticValue(layer.props?.[k])])));
    // a shape its path modifiers change (plan J6): its outline as they leave it, frame by frame
    const modded = hasPathMods(this.reg, layer.effects);
    const outline = modded ? (p: any) => p.$outline as PathValue : this.reg.node(layer.type).outline ?? (cornered ? (p: any) => rectCornersOutline(p) : undefined);
    switch (outline ? 'shape.path' : layer.type) {
      case 'group': return { ...this.base(compId, id, layer, range, ind, 3), ks: this.transform(compId, id, layer, range) };
      case 'shape.rect': case 'shape.ellipse': case 'shape.path': {
        const drawn = outline ? this.outlineShapes(compId, id, layer, range, outline) : null;
        const geo: Json = drawn ? drawn[0] : layer.type === 'shape.rect'
          ? { ty: 'rc', d: 1, p: { a: 0, k: [0, 0] }, s: this.prop(compId, `${id}.size`, P('size'), def('size'), (v) => (v as number[]).map(r3), range), r: this.prop(compId, `${id}.radius`, P('radius'), def('radius'), (v) => r3(v as number), range) }
          : layer.type === 'shape.ellipse'
            ? { ty: 'el', d: 1, p: { a: 0, k: [0, 0] }, s: this.prop(compId, `${id}.size`, P('size'), def('size'), (v) => (v as number[]).map(r3), range) }
            : { ty: 'sh', d: 1, ks: this.pathProp(compId, id, P('path'), range) };
        // a path's other contours (plan I7): more paths in the same group, filled with it as one shape
        const more: Json[] = drawn ? drawn.slice(1) : layer.type === 'shape.path' ? ((this.ev.value(`${id}.path`, range[0], compId) as PathValue).contours ?? []).map((c) => ({ ty: 'sh', d: 1, ks: { a: 0, k: lottiePath(c) } })) : [];
        if (more.length && propKind(P('path')) !== 'static') this.warn(`"${name}": its other contours stay as they are at its first frame in Lottie`);
        // a path's heads (plan J3.2): more paths, as they are at its first frame
        if (layer.type === 'shape.path' && (P('startHead') !== undefined || P('endHead') !== undefined)) {
          const at0 = this.ev.layerAt(id, range[0], compId).props as any, line = at0.path as PathValue;
          const heads = (withHeads({ ...line, contours: [] }, at0.startHead, at0.endHead, at0.headSize).contours ?? []);
          more.push(...heads.map((c) => ({ ty: 'sh', d: 1, ks: { a: 0, k: lottiePath(c) } })));
          if (heads.length && propKind(P('path')) !== 'static') this.warn(`"${name}": its heads stay where they are at its first frame in Lottie`);
        }
        // a path's sharp points rounded (plan J2): Lottie's own round corners
        if (layer.type === 'shape.path' && P('corner') !== undefined) more.push({ ty: 'rd', nm: 'Round corners', r: this.prop(compId, `${id}.corner`, P('corner'), def('corner'), (v) => r3(v as number), range) });
        const fill = this.paint(compId, id, 'fill', range, false);
        let stroke = this.paint(compId, id, 'stroke', range, true);
        // a width that changes along the stroke (plan J3.3): the stroke as a filled shape, as at its first frame
        const tapered = this.taperedShape(compId, id, layer, range, outline ?? (layer.type === 'shape.rect' ? (p: any) => rectCornersOutline(p) : layer.type === 'shape.ellipse' ? (p: any) => ellipseOutline(p.size) : (p: any) => drawnPathOf(p)));
        if (tapered) stroke = null;
        // a second stroke round the first (plan J3.2): one more stroke, last so it is drawn behind
        const second = this.secondStroke(compId, id, layer, range);
        const trItem = (): Json => ({ ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } });
        // the trim, only on layers that carry one (old documents export unchanged); the fill keeps its own group, whole
        const trim = P('trimStart') !== undefined || P('trimEnd') !== undefined || P('trimOffset') !== undefined;
        const tm: Json | null = trim
          ? { ty: 'tm', s: this.prop(compId, `${id}.trimStart`, P('trimStart'), { type: 'number', default: 0 }, (v) => r3((v as number) * 100), range), e: this.prop(compId, `${id}.trimEnd`, P('trimEnd'), { type: 'number', default: 1 }, (v) => r3((v as number) * 100), range), o: this.prop(compId, `${id}.trimOffset`, P('trimOffset'), { type: 'number', default: 0 }, (v) => r3((v as number) * 360), range), m: 1 }
          : null;
        // Lottie draws its first item on top, so the stroke always leads its fill. Untrimmed: one group, as
        // before the trim existed. Trimmed: the trim would cut the fill too, so the fill keeps a group of its
        // own, under the stroke's
        const shapes: Json[] = tm
          ? [{ ty: 'gr', nm: name, it: [geo, ...more, ...(stroke ? [stroke] : []), tm, trItem()] }, ...(fill ? [{ ty: 'gr', nm: name, it: [geo, ...more, fill, trItem()] }] : []), ...(second ? [{ ty: 'gr', nm: name, it: [geo, ...more, second, { ...tm }, trItem()] }] : [])]
          : [{ ty: 'gr', nm: name, it: [geo, ...more, ...(stroke ? [stroke] : []), ...(fill ? [fill] : []), ...(second ? [second] : []), trItem()] }];
        if (tapered) shapes.unshift({ ty: 'gr', nm: name, it: [...tapered, trItem()] });
        return { ...this.base(compId, id, layer, range, ind, 4), ks: this.transform(compId, id, layer, range), shapes };
      }
      case 'text': return this.text(compId, id, layer, range, ind);
      case 'image': return this.image(compId, id, layer, range, ind);
      case 'sequence': return this.sequence(compId, id, layer, range, ind);
      case 'comp': {
        const target = at('comp') as string | null;
        const nested = target ? this.doc.compositions[target] : null;
        if (!nested) return null;
        this.precomp(target!);
        const fps = this.doc.compositions[compId].fps;
        const out: Json = { ...this.base(compId, id, layer, range, ind, 0), refId: `comp_${target}`, w: nested.width, h: nested.height, ks: this.transform(compId, id, layer, range, [nested.width / 2, nested.height / 2]) };
        const p = { start: at('start') as number, speed: at('speed') as number, loop: at('loop') as boolean, remap: at('remap') as number | null };
        const simple = propKind(P('start') ?? 0) === 'static' && propKind(P('speed') ?? 1) === 'static' && !p.loop && p.remap === null && P('remap') === undefined;
        if (simple && p.speed > 0) { out.st = r3(((layer.in ?? 0) - p.start / p.speed) * fps); out.sr = r3(1 / p.speed); }
        else {
          // local time, baked as a Lottie time remap (seconds)
          const keys: Json[] = [];
          for (let f = Math.floor(range[0] * fps); f <= Math.ceil(range[1] * fps); f++) {
            const t = f / fps;
            let lt: number = (this.ev.value(`${id}.remap`, t, compId) as number | null) ?? (this.ev.value(`${id}.start`, t, compId) as number) + (t - (layer.in ?? 0)) * (this.ev.value(`${id}.speed`, t, compId) as number);
            if (p.loop) lt = ((lt % nested.duration) + nested.duration) % nested.duration;
            keys.push({ t: f, s: [r3(lt)], o: { x: [0], y: [0] }, i: { x: [1], y: [1] }, h: 1 });
          }
          out.tm = { a: 1, k: keys };
        }
        return out;
      }
      case 'audio': return null;
      default: {
        // a plugin node may give its Lottie shapes, from its props at the in point
        const ex = this.reg.node(layer.type).export?.lottie;
        if (ex) {
          if (Object.values(layer.props ?? {}).some((v) => propKind(v) !== 'static')) this.warn(`animated properties of "${name}": frozen at its first frame in Lottie`);
          const items = ex(this.ev.layerAt(id, range[0], compId).props) as Json[];
          items.push({ ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } });
          return { ...this.base(compId, id, layer, range, ind, 4), ks: this.transform(compId, id, layer, range), shapes: [{ ty: 'gr', nm: name, it: items }] };
        }
      }
        return this.pictures(compId, id, layer, range, ind);
    }
  }

  /**
   * A layer drawn by code, as pictures: a precomposition over the union of the
   * pictures' boxes, holding an image layer per run of the same picture (one
   * when it never changes).
   */
  pictures(compId: string, id: string, layer: Layer, range: [number, number], ind: number): Json | null {
    const name = layer.name ?? id;
    const picture = this.opts.code?.picture;
    if (!picture) { this.warn(`"${name}" (${layer.type}) has no Lottie equivalent: left out`); return null; }
    const fps = this.doc.compositions[compId].fps;
    const f0 = Math.floor(range[0] * fps + 1e-6), f1 = Math.ceil(range[1] * fps - 1e-6), last = Math.min(f1, f0 + LOTTIE_PICTURE_FRAMES);
    const runs: { key: string; f0: number; f1: number; box: { x: number; y: number; w: number; h: number } }[] = [];
    const kept = new Map<string, { refId: string; width: number; height: number; bytes: number }>();
    for (let f = f0; f < last; f++) {
      const t = f / fps;
      let pic;
      try { pic = picture(this.ev.layerAt(id, t, compId), compId, t, frameInLayer(this.doc, this.ev, compId, id, t)); } catch { pic = null; }
      if (!pic) continue;
      const key = `${pictureKey(pic.rgba)}:${pic.width}x${pic.height}`;
      const prev = runs.at(-1);
      const same = prev && prev.key === key && prev.f1 === f && prev.box.x === pic.box.x && prev.box.y === pic.box.y && prev.box.w === pic.box.w && prev.box.h === pic.box.h;
      if (same) { prev.f1 = f + 1; continue; }
      if (!kept.has(key)) {
        const png = pngFile(pic.rgba, pic.width, pic.height), refId = `pic_${compId}_${id}_${kept.size}`;
        this.assets.push({ id: refId, w: pic.width, h: pic.height, u: '', p: `data:image/png;base64,${toBase64(png)}`, e: 1 });
        kept.set(key, { refId, width: pic.width, height: pic.height, bytes: png.length });
      }
      runs.push({ key, f0: f, f1: f + 1, box: { ...pic.box } });
    }
    if (!runs.length) { this.warn(`"${name}" (${layer.type}) could not be drawn as pictures: left out of the Lottie`); return null; }
    // a longer layer holds its last picture
    if (last < f1) { runs.at(-1)!.f1 = f1; this.warn(`"${name}": only its first ${LOTTIE_PICTURE_FRAMES / 30 | 0} s come as pictures in Lottie, its last picture stays on after`); }
    const ux0 = Math.min(...runs.map((r) => r.box.x)), uy0 = Math.min(...runs.map((r) => r.box.y));
    const ux1 = Math.max(...runs.map((r) => r.box.x + r.box.w)), uy1 = Math.max(...runs.map((r) => r.box.y + r.box.h));
    const w = Math.max(1, Math.ceil(ux1 - ux0)), h = Math.max(1, Math.ceil(uy1 - uy0));
    const inner: Json[] = runs.map((r, i) => {
      const k = kept.get(r.key)!;
      return {
        ddd: 0, ind: i + 1, ty: 2, nm: `${name} ${i + 1}`, refId: k.refId, sr: 1, ao: 0, ip: r.f0, op: r.f1, st: 0, bm: 0,
        ks: { o: { a: 0, k: 100 }, r: { a: 0, k: 0 }, p: { a: 0, k: [r3(r.box.x - ux0), r3(r.box.y - uy0), 0] }, a: { a: 0, k: [0, 0, 0] }, s: { a: 0, k: [r3((r.box.w / k.width) * 100), r3((r.box.h / k.height) * 100), 100] } },
      };
    });
    const bytes = [...kept.values()].reduce((n, k) => n + k.bytes, 0);
    this.warn(kept.size === 1
      ? `"${name}" (${layer.type}) comes as a still picture in Lottie (${kb(bytes)})`
      : `"${name}" (${layer.type}) comes as ${kept.size} pictures in Lottie (${kb(bytes)})`);
    const refId = `pics_${compId}_${id}`;
    this.assets.push({ id: refId, nm: name, fr: fps, layers: inner });
    return { ...this.base(compId, id, layer, range, ind, 0), refId, w, h, ks: this.transform(compId, id, layer, range, [-ux0, -uy0]) };
  }

  /** a shape given as a path (plan J1): its contours as Lottie paths, held on every frame where a prop moves */
  outlineShapes(compId: string, id: string, layer: Layer, range: [number, number], outline: (p: any) => PathValue): Json[] {
    const at = (t: number) => outline(this.ev.layerAt(id, t, compId).props);
    const contours = (o: PathValue) => [o, ...(o.contours ?? [])];
    const first = contours(at(range[0]));
    // an end held to another layer (plan J1.3) moves with it, whatever its own props
    // a boolean group (plan J4) moves with its children, whatever its own props
    const node = this.reg.node(layer.type), held = !!node.shapeChildren || hasPathMods(this.reg, layer.effects) || Object.entries(node.props).some(([n, d]) => d.attach && layer.props?.[n]);
    if (!held && Object.values(layer.props ?? {}).every((v) => propKind(v) === 'static')) return first.map((c) => ({ ty: 'sh', d: 1, ks: { a: 0, k: lottiePath(c) } }));
    const fps = this.doc.compositions[compId].fps, frames: { f: number; c: PathValue[] }[] = [];
    for (let f = Math.floor(range[0] * fps); f <= Math.ceil(range[1] * fps); f++) frames.push({ f, c: contours(at(f / fps)) });
    // a contour that comes and goes (a head switched on) is left empty where it is not
    const n = Math.max(...frames.map((x) => x.c.length));
    return Array.from({ length: n }, (_, k) => ({ ty: 'sh', d: 1, ks: { a: 1, k: frames.map(({ f, c }) => ({ t: f, s: [lottiePath(c[k] ?? { v: [], closed: false })], h: 1 })) } }));
  }

  pathProp(compId: string, id: string, raw: unknown, range: [number, number]): Json {
    const toL = (v: unknown) => lottiePath(v as PathValue);
    if (raw === undefined || propKind(raw) === 'static') return { a: 0, k: toL(this.ev.value(`${id}.path`, range[0], compId)) };
    const kf = (raw as { $k?: Keyframe[] }).$k;
    if (propKind(raw) === 'keyframes' && kf && !(raw as any).$expr && !modsOf(raw)) {
      const fps = this.doc.compositions[compId].fps;
      // a spring, steps or points between two shapes (plan L1): a key on every frame of the segment, straight between them
      if (this.shaped(kf)) {
        const frames: number[] = [];
        for (let f = Math.ceil(kf[0].t * fps); f <= Math.floor(kf[kf.length - 1].t * fps); f++) frames.push(f);
        return { a: 1, k: frames.map((f) => ({ t: f, s: [toL(this.ev.value(`${id}.path`, f / fps, compId))], o: { x: [0], y: [0] }, i: { x: [1], y: [1] } })) };
      }
      return {
        a: 1, k: kf.map((key, i) => {
          const out: Json = { t: r3(key.t * fps), s: [toL(key.v)] };
          // two shapes of different points (plan J8): the pair made alike, its end given with the key
          const next = kf[i + 1];
          if (next && !pathsMatch(key.v as PathValue, next.v as PathValue)) { const [a, b] = matchPaths(key.v as PathValue, next.v as PathValue); out.s = [toL(a)]; out.e = [toL(b)]; }
          if (i < kf.length - 1) { const e = this.bezier(key.ease); if (e === 'hold') out.h = 1; else { out.o = { x: [e[0]], y: [e[1]] }; out.i = { x: [e[2]], y: [e[3]] }; } }
          return out;
        }),
      };
    }
    this.warn(`path of "${id}" driven by an expression: frozen at its first frame`);
    return { a: 0, k: toL(this.ev.value(`${id}.path`, range[0], compId)) };
  }

  /** a stroke whose width changes along it (plan J3.3), as a filled shape at its first frame; null when it does not */
  taperedShape(compId: string, id: string, layer: Layer, range: [number, number], shapeOf: ((p: any) => PathValue) | null | undefined): Json[] | null {
    if (!shapeOf || !this.reg.node(layer.type).props.widthProfile) return null;
    const p = this.ev.layerAt(id, range[0], compId).props as any;
    if (!p.widthProfile || p.widthProfile === 'even' || !p.stroke || !(p.strokeWidth > 0)) return null;
    const pv = shapeOf(p), runs = trimRuns(p as TrimProps), L0 = pathLength(pv);
    const kept = Number(p.dash) > 0 ? dashRuns(L0, p.dash, p.dashGap ?? p.dash, p.dashOffset ?? 0, runs) : runs;
    const body = kept && !kept.length ? null : taperedStroke(pv, p.strokeWidth, p.widthProfile, p.widthMin ?? 0.1, kept);
    if (!body || typeof p.stroke !== 'string') return null;
    if (Object.values(layer.props ?? {}).some((v) => propKind(v) !== 'static')) this.warn(`"${layer.name ?? id}": its stroke of changing width stays as it is at its first frame in Lottie`);
    const c = rgba01(p.stroke);
    return [...[body, ...(body.contours ?? [])].map((x) => ({ ty: 'sh', d: 1, ks: { a: 0, k: lottiePath(x) } })), { ty: 'fl', c: { a: 0, k: c }, o: { a: 0, k: r3(c[3] * 100) }, r: 1 }];
  }

  /** a shape's second stroke round its first (plan J3.2), at its first frame; a gradient along the stroke said to be across */
  secondStroke(compId: string, id: string, layer: Layer, range: [number, number]): Json | null {
    const schema = this.reg.node(layer.type).props;
    if (!schema.stroke2) return null;
    const p = this.ev.layerAt(id, range[0], compId).props as any;
    if (p.strokeAlong && p.stroke && typeof p.stroke === 'object') this.warn(`"${layer.name ?? id}": its gradient along the stroke drawn across it in Lottie`);
    if (!p.stroke2 || typeof p.stroke2 !== 'string' || !(p.stroke2Width > 0)) return null;
    if (['stroke2', 'stroke2Width', 'strokeWidth'].some((k) => propKind(layer.props?.[k] ?? 0) !== 'static')) this.warn(`"${layer.name ?? id}": its second stroke stays as it is at its first frame in Lottie`);
    const c = rgba01(p.stroke2), w = (p.stroke && p.strokeWidth > 0 ? p.strokeWidth : 0) + 2 * p.stroke2Width;
    return { ty: 'st', nm: 'Second stroke', c: { a: 0, k: c }, o: { a: 0, k: r3(c[3] * 100) }, w: { a: 0, k: r3(w) }, lc: 2, lj: 2, ml: 4 };
  }

  /** fill or stroke item of a shape: colour or gradient */
  paint(compId: string, id: string, name: 'fill' | 'stroke', range: [number, number], stroke: boolean): Json | null {
    const layer = this.doc.compositions[compId].layers[id];
    const raw = layer.props?.[name];
    const value = this.ev.value(`${id}.${name}`, range[0], compId) as any;
    if (value === null || value === undefined) return null;
    const width = stroke ? this.prop(compId, `${id}.strokeWidth`, layer.props?.strokeWidth, { type: 'number', default: 2 }, (v) => r3(v as number), range) : null;
    const isPath = layer.type === 'shape.path' || !!this.reg.node(layer.type).outline;
    const lineCap = isPath ? { butt: 1, round: 2, square: 3 }[String(this.ev.value(`${id}.lineCap`, range[0], compId))] ?? 1 : 1;
    const lineJoin = isPath ? { miter: 1, round: 2, bevel: 3 }[String(this.ev.value(`${id}.lineJoin`, range[0], compId))] ?? 1 : 1;
    // dashes (plan J3.1): Lottie's own, the offset keyframed as it is; a stroke inside or outside drawn centred
    const schema = this.reg.node(layer.type).props;
    const dashed = stroke && !!schema.dash && Number(this.ev.value(`${id}.dash`, range[0], compId) ?? 0) > 0;
    const dashes = dashed ? { d: [
      { n: 'd', nm: 'dash', v: this.prop(compId, `${id}.dash`, layer.props?.dash, { type: 'number', default: 0 }, (v) => r3(v as number), range) },
      { n: 'g', nm: 'gap', v: this.prop(compId, `${id}.dashGap`, layer.props?.dashGap ?? layer.props?.dash, { type: 'number', default: 10 }, (v) => r3(Math.max(0, v as number)), range) },
      { n: 'o', nm: 'offset', v: this.prop(compId, `${id}.dashOffset`, layer.props?.dashOffset, { type: 'number', default: 0 }, (v) => r3(v as number), range) },
    ] } : {};
    if (stroke && schema.strokeAlign && ['inside', 'outside'].includes(String(this.ev.value(`${id}.strokeAlign`, range[0], compId) ?? 'center'))) this.warn(`"${layer.name ?? id}": its stroke drawn on the outline in Lottie, which has no inside or outside stroke`);
    const strokeExtra = stroke ? { w: width, lc: lineCap, lj: lineJoin, ml: 4, ...dashes } : {};
    if (typeof value === 'string') {
      const c = this.prop(compId, `${id}.${name}`, raw, { type: 'paint', default: null }, (v) => rgba01(v as string), range);
      return { ty: stroke ? 'st' : 'fl', c, o: { a: 0, k: r3(rgba01(value)[3] * 100) }, r: 1, ...strokeExtra };
    }
    if (propKind(raw) !== 'static') this.warn(`animated gradient of "${layer.name ?? id}": frozen at its first frame`);
    // a pattern (plan J9.3): Lottie has none
    if (value.type === 'pattern' || value.type === 'image') { this.warn(`${value.type === 'image' ? 'image fill' : 'pattern'} of "${layer.name ?? id}": left out of Lottie, which has no image fill`); return null; }
    // a mesh (plan J9.2): Lottie has none, a linear gradient from its first colour (top left) to its last (bottom right)
    if (value.type === 'mesh') {
      this.warn(`mesh gradient of "${layer.name ?? id}": a linear gradient in Lottie, which has no mesh one`);
      const [x, y, w, h] = value.box as number[], cols = value.colors as string[];
      const stops: [number, string][] = [[0, cols[0]], [1, cols[cols.length - 1]]];
      const g = { p: 2, k: { a: 0, k: [...stops.flatMap(([o, c]) => [o, ...rgba01(c).slice(0, 3)]), ...stops.flatMap(([o, c]) => [o, rgba01(c)[3]])] } };
      return { ty: stroke ? 'gs' : 'gf', o: { a: 0, k: 100 }, r: 1, s: { a: 0, k: [x, y].map(r3) }, e: { a: 0, k: [x + w, y + h].map(r3) }, t: 1, g, ...strokeExtra };
    }
    const stops = value.stops as [number, string][];
    const cols = stops.flatMap(([o, c]) => [r3(o), ...rgba01(c).slice(0, 3)]);
    const alphas = stops.flatMap(([o, c]) => [r3(o), rgba01(c)[3]]);
    const g = { p: stops.length, k: { a: 0, k: [...cols, ...alphas] } };
    // a conic gradient (plan J9.1): Lottie has none, a radial one with its stops instead
    if (value.type === 'conic') this.warn(`conic gradient of "${layer.name ?? id}": a radial gradient in Lottie, which has no conic one`);
    const [s, e] = value.type === 'linear' ? [value.from, value.to] : value.type === 'conic' ? [value.center, [value.center[0] + 100, value.center[1]]] : [value.center, [value.center[0] + value.radius, value.center[1]]];
    return { ty: stroke ? 'gs' : 'gf', o: { a: 0, k: 100 }, r: 1, s: { a: 0, k: s.map(r3) }, e: { a: 0, k: e.map(r3) }, t: value.type === 'linear' ? 1 : 2, g, ...strokeExtra };
  }

  text(compId: string, id: string, layer: Layer, range: [number, number], ind: number): Json {
    const v = (n: string) => this.ev.value(`${id}.${n}`, range[0], compId) as any;
    const fontId = v('font') as string | null;
    const family = fontId ? this.doc.assets[fontId]?.family || fontId : 'sans-serif';
    // Lottie has one weight per text: take where an animated weight settles
    const wraw = layer.props?.weight as { $k?: Keyframe[] } | undefined;
    const weight = Math.round(wraw?.$k ? Number(wraw.$k.at(-1)!.v) : v('weight'));
    const style = weight >= 700 ? 'Bold' : weight >= 600 ? 'SemiBold' : weight >= 500 ? 'Medium' : weight <= 300 ? 'Light' : 'Regular';
    const fName = `${family}-${style}`.replace(/\s+/g, '');
    if (!this.fonts.has(fName)) this.fonts.set(fName, { fName, fFamily: family, fStyle: style, ascent: 75 });
    if (propKind(layer.props?.weight ?? 0) !== 'static') this.warn(`animated weight of "${layer.name ?? id}": Lottie keeps a fixed weight`);
    // a variable font's axes and the font's features (plan I4): Lottie names a font, nothing more
    { const f = fontSettings({ wdth: v('wdth'), slnt: v('slnt'), opsz: v('opsz'), axes: v('axes'), features: v('features') }); if (f.variation || f.feature) this.warn(`"${layer.name ?? id}": Lottie leaves out its font's axes and features`); }
    const color = v('color');
    let size = v('size') as number, words = plainText(v('text'));
    // start and end made left or right by the way the text runs (plan I11)
    const align = physicalAlign(String(v('align')), textDirection(v('direction'), words, typeof this.doc.meta?.lang === 'string' ? this.doc.meta.lang : undefined));
    // set in a column (plan I1): the preview's lines and size, as typed lines (Lottie's own box breaks elsewhere)
    const props = Object.fromEntries(Object.keys(layer.props ?? {}).map((k) => [k, v(k)]));
    if (isBoxText(props)) {
      const l = exportedTextBox({ ...(props as any), text: words, size, lineHeight: v('lineHeight'), align, weight, tracking: v('tracking') }, family, this.opts.code);
      // a list's marks written before each item's first line (plan I14); its indent is the preview's alone
      const mark = new Map((l.markers ?? []).map((m) => [m.line, m.text]));
      // a line's tab cells written on it with an em space between them; columns one after the other (plan I14)
      size = l.size; words = l.lines.map((x, i) => (mark.has(i) ? `${mark.get(i)}\u2002${x.text}` : x.text)).reduce((out, t, i) => (i === 0 ? t : out + (l.lines[i].y === l.lines[i - 1].y && l.lines[i].x > l.lines[i - 1].x ? '\u2003' : '\n') + t), '');
      // a drop cap set back at the size of its line
      if (l.dropCap) { words = l.dropCap.text + words; this.warn(`"${layer.name ?? id}": Lottie sets its drop cap at the size of its line`); }
      if (Number(props.columns ?? 1) > 1) this.warn(`"${layer.name ?? id}": Lottie sets its columns one under the other`);
      if (words.includes('\u2003') && plainText(props.text).includes('\t')) this.warn(`"${layer.name ?? id}": Lottie writes its tab stops as spaces`);
      if (l.markers?.length) this.warn(`"${layer.name ?? id}": Lottie writes its list's marks in its lines, without their indent`);
      const what = [props.box && 'background', props.justify && 'justification', (l.lines[0]?.y ?? 0) !== 0 && 'vertical alignment', props.stroke2 && 'second stroke', props.underline && 'underline', props.strike && 'strikethrough', props.highlight && 'highlight', isRuns(props.text) && 'styles of its runs (drawn in the layer\'s)'].filter(Boolean);
      if (what.length) this.warn(`"${layer.name ?? id}": Lottie keeps its lines but not its ${what.join(', ')}`);
    }
    const doc: Json = {
      s: size, f: fName, t: words.replace(/\n/g, '\r'),
      j: { left: 0, right: 1, center: 2 }[align] ?? 0,
      tr: r3((v('tracking') as number) * 1000), lh: r3(size * (v('lineHeight') as number)), ls: 0,
      fc: typeof color === 'string' ? rgba01(color).slice(0, 3) : [1, 1, 1],
    };
    // its outline (plan I2): Lottie strokes a text on the letters' edge, behind them or over them
    const stroke = layer.props?.stroke ? v('stroke') : null, sw = Number(layer.props?.strokeWidth != null ? v('strokeWidth') : 4);
    if (typeof stroke === 'string' && sw > 0) Object.assign(doc, { sc: rgba01(stroke).slice(0, 3), sw: r3(v('strokePosition') === 'front' ? sw : sw * 2), of: v('strokePosition') === 'front' });
    // its animators (plan I5.4): Lottie's own range selectors, their offsets swept frame by frame
    const comp = this.doc.compositions[compId], animators = Array.isArray(v('animators')) ? v('animators') as TextAnimator[] : [];
    const anim = animators.length ? lottieTextAnimators(animators, { fps: comp.fps, layerIn: layer.in ?? 0, layerOut: layer.out ?? comp.duration, range, size, color: typeof color === 'string' ? color : '#FFFFFF' }) : { a: [], warnings: [] };
    for (const w of anim.warnings) this.warn(`"${layer.name ?? id}": ${w}`);
    // on a path (plan I6): Lottie's own text on a path, along a mask that draws nothing
    let onPath: Json = {}, masks: Json[] | null = null;
    if (v('onPath') && v('onPath') !== 'none') {
      const host = plainHost(this.doc, this.reg, this.ev, this.opts.readAsset, compId, range[0], id);
      const pv = textPathOf(props as any, host ?? undefined);
      if (pv) {
        const total = pathLength(pv), j = v('align') as string;
        // Lottie starts a left text at its first margin, centres a centred one on the path's middle plus it, ends a right one at the end plus it
        const margin = (o: unknown) => r3(((Number(o) || 0) - (j === 'center' ? 0.5 : j === 'right' ? 1 : 0)) * total);
        masks = [{ inv: false, mode: 'n', o: { a: 0, k: 100 }, x: { a: 0, k: 0 }, pt: { a: 0, k: { c: !!pv.closed, v: pv.v.map((q) => q.map(r3)), i: (pv.i ?? pv.v.map(() => [0, 0])).map((q) => q.map(r3)), o: (pv.o ?? pv.v.map(() => [0, 0])).map((q) => q.map(r3)) } } }];
        onPath = { m: 0, f: v('pathFit') ? { a: 0, k: 0 } : this.prop(compId, `${id}.pathOffset`, layer.props?.pathOffset, { type: 'number', default: 0.5 }, margin, range), l: { a: 0, k: 0 }, r: { a: 0, k: 0 }, a: { a: 0, k: v('pathOrient') === 'upright' ? 0 : 1 }, p: { a: 0, k: v('pathFit') ? 1 : 0 } };
      }
    }
    return { ...this.base(compId, id, layer, range, ind, 5), ...(masks ? { hasMask: true, masksProperties: masks } : {}), ks: this.transform(compId, id, layer, range), t: { d: { k: [{ s: doc, t: 0 }] }, p: onPath, m: { g: 1, a: { a: 0, k: [0, 0] } }, a: anim.a } };
  }

  /** a bitmap asset of the animation, once; null when the file cannot be read */
  bitmap(assetId: string): { refId: string; width: number; height: number } | null {
    const file = this.opts.readAsset?.(assetId);
    if (!file) return null;
    const refId = `img_${assetId}`;
    if (!this.assets.some((a) => a.id === refId)) this.assets.push({ id: refId, w: file.width, h: file.height, u: '', p: `data:${file.mime};base64,${toBase64(file.data)}`, e: 1 });
    return { refId, width: file.width, height: file.height };
  }

  /** drawn animation: a precomposition holding one image layer per run of the same drawing */
  sequence(compId: string, id: string, layer: Layer, range: [number, number], ind: number): Json | null {
    const fps = this.doc.compositions[compId].fps;
    const v = (n: string, t = range[0]) => this.ev.value(`${id}.${n}`, t, compId) as any;
    const frames = v('frames') as string[];
    const [w, h] = v('size') as number[], fit = v('fit');
    if (!frames.length || w <= 0 || h <= 0) return null;
    const runs: { d: number; f0: number; f1: number }[] = [];
    for (let f = Math.floor(range[0] * fps); f < Math.ceil(range[1] * fps); f++) {
      const t = f / fps;
      const d = drawingAt({ count: frames.length, hold: v('hold'), sheet: v('sheet'), loop: v('loop'), offset: v('offset', t), drawing: v('drawing', t) }, localFrame(t, layer.in ?? 0, fps));
      const last = runs.at(-1);
      if (last && last.d === d && last.f1 === f) last.f1 = f + 1;
      else runs.push({ d, f0: f, f1: f + 1 });
    }
    const inner: Json[] = [];
    for (const r of runs) {
      if (r.d < 0) continue;
      const bmp = this.bitmap(frames[r.d]);
      if (!bmp) { this.warn(`drawing "${frames[r.d]}" not embedded`); continue; }
      const s = fit === 'fill' ? [w / bmp.width, h / bmp.height] : (() => { const k = fit === 'cover' ? Math.max(w / bmp.width, h / bmp.height) : fit === 'contain' ? Math.min(w / bmp.width, h / bmp.height) : 1; return [k, k]; })();
      inner.push({
        ddd: 0, ind: inner.length + 1, ty: 2, nm: `${frames[r.d]}`, refId: bmp.refId, sr: 1, ao: 0, ip: r.f0, op: r.f1, st: 0, bm: 0,
        ks: { o: { a: 0, k: 100 }, r: { a: 0, k: 0 }, p: { a: 0, k: [w / 2, h / 2, 0] }, a: { a: 0, k: [bmp.width / 2, bmp.height / 2, 0] }, s: { a: 0, k: [r3(s[0] * 100), r3(s[1] * 100), 100] } },
      });
    }
    if (fit === 'cover') this.warn(`"${layer.name ?? id}": sequence set to "Fill", drawings not cropped to the frame in Lottie`);
    const refId = `seq_${compId}_${id}`;
    this.assets.push({ id: refId, nm: layer.name ?? id, fr: fps, layers: inner });
    return { ...this.base(compId, id, layer, range, ind, 0), refId, w, h, ks: this.transform(compId, id, layer, range, [w / 2, h / 2]) };
  }

  image(compId: string, id: string, layer: Layer, range: [number, number], ind: number): Json | null {
    const v = (n: string) => this.ev.value(`${id}.${n}`, range[0], compId) as any;
    const assetId = v('image') as string | null;
    const file = assetId ? this.opts.readAsset?.(assetId) : null;
    if (!assetId || !file) { this.warn(`image of "${layer.name ?? id}" not embedded`); return null; }
    const refId = `img_${assetId}`;
    if (!this.assets.some((a) => a.id === refId)) {
      this.assets.push({ id: refId, w: file.width, h: file.height, u: '', p: `data:${file.mime};base64,${toBase64(file.data)}`, e: 1 });
    }
    // the image node's framing (fit, focus, zoom, offset) as an inner offset and scale
    const [w, h] = v('size') as number[];
    const box = (v('box') as number[] | null) ?? this.doc.assets[assetId].box ?? [0, 0, file.width, file.height];
    const bw = box[2] - box[0], bh = box[3] - box[1], fit = v('fit'), zoom = v('zoom'), focus = v('focus'), off = v('offset');
    const s = fit === 'fill' ? [(w / bw) * zoom, (h / bh) * zoom] : (() => { const k = (fit === 'cover' ? Math.max(w / bw, h / bh) : fit === 'contain' ? Math.min(w / bw, h / bh) : 1) * zoom; return [k, k]; })();
    let ox = -(box[0] + bw * focus[0]) * s[0] + off[0], oy = -(box[1] + bh * focus[1]) * s[1] + off[1];
    if (fit === 'cover') { ox = Math.min(-w / 2, Math.max(w / 2 - file.width * s[0], ox)); oy = Math.min(-h / 2, Math.max(h / 2 - file.height * s[1], oy)); }
    // our transform on top, the framing as anchor and scale: the bitmap sits at (0,0) in Lottie
    const out: Json = { ...this.base(compId, id, layer, range, ind, 2), refId, ks: this.transform(compId, id, layer, range, [-ox, -oy], [s[0], s[1]]) };
    if (v('crop')) {
      const x0 = (-w / 2 - ox) / s[0], y0 = (-h / 2 - oy) / s[1], x1 = (w / 2 - ox) / s[0], y1 = (h / 2 - oy) / s[1];
      out.hasMask = true;
      out.masksProperties = [{ inv: false, mode: 'a', o: { a: 0, k: 100 }, x: { a: 0, k: 0 }, pt: { a: 0, k: { c: true, v: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], i: [[0, 0], [0, 0], [0, 0], [0, 0]], o: [[0, 0], [0, 0], [0, 0], [0, 0]] } } }];
    }
    return out;
  }

  effects(compId: string, id: string, layer: Layer, range: [number, number]): Json[] {
    const out: Json[] = [];
    for (const fx of layer.effects || []) {
      if (fx.enabled === false) continue;
      const address = (n: string) => `${id}.effects.${fx.id}.${n}`;
      const def = (n: string) => this.reg.effect(fx.type).props[n];
      // an effect parameter as a Lottie property, animated like any other
      const p = (n: string, map: (v: unknown) => number | number[]) => this.prop(compId, address(n), fx.props?.[n], def(n), map, range);
      const v = (n: string) => this.ev.value(address(n), range[0], compId) as any;
      if (fx.type === 'fx.blur') {
        out.push({ ty: 29, nm: 'Gaussian Blur', ef: [
          // lottie-web: sigma = 0.3 x blurriness; CSS blur(r): sigma = r
          { ty: 0, nm: 'Blurriness', v: p('radius', (x) => r3((x as number) / 0.3)) },
          { ty: 7, nm: 'Blur Dimensions', v: { a: 0, k: 1 } },
          { ty: 7, nm: 'Repeat Edge Pixels', v: { a: 0, k: 0 } },
        ] });
      } else if (fx.type === 'fx.shadow') {
        if (propKind(fx.props?.offset ?? 0) !== 'static' || propKind(fx.props?.color ?? '') !== 'static') this.warn(`animated shadow of "${layer.name ?? id}": offset and color frozen`);
        const [dx, dy] = v('offset') as number[];
        const c = rgba01(v('color'));
        out.push({ ty: 25, nm: 'Drop Shadow', ef: [
          { ty: 2, nm: 'Shadow Color', v: { a: 0, k: c } },
          { ty: 0, nm: 'Opacity', v: { a: 0, k: r3(c[3] * 255) } },
          // lottie-web: angle (direction - 90 deg), distance along it
          { ty: 1, nm: 'Direction', v: { a: 0, k: r3((Math.atan2(dy, dx) * 180) / Math.PI + 90) } },
          { ty: 0, nm: 'Distance', v: { a: 0, k: r3(Math.hypot(dx, dy)) } },
          // lottie-web: sigma = softness / 4; CSS drop-shadow blur b: sigma = b / 2
          { ty: 0, nm: 'Softness', v: p('blur', (x) => r3((x as number) * 2)) },
        ] });
      } else if (this.reg.hasEffect(fx.type) && this.reg.effect(fx.type).outline) {
        // a path modifier (plan J6): drawn into the shape's outline
      } else this.warn(`effect ${fx.type} of "${layer.name ?? id}" has no Lottie equivalent: left out`);
    }
    return out;
  }

  precomp(compId: string) {
    if (this.precomps.has(compId)) return;
    this.precomps.add(compId);
    const c = this.doc.compositions[compId];
    const layers = this.layers(compId);
    if (c.background) {
      layers.push({ ddd: 0, ind: layers.length + 1, ty: 1, nm: 'Background', sr: 1, ks: { o: { a: 0, k: 100 }, r: { a: 0, k: 0 }, p: { a: 0, k: [c.width / 2, c.height / 2, 0] }, a: { a: 0, k: [c.width / 2, c.height / 2, 0] }, s: { a: 0, k: [100, 100, 100] } }, ao: 0, sw: c.width, sh: c.height, sc: toHex(c.background, this.doc), ip: 0, op: c.duration * c.fps, st: 0, bm: 0 });
    }
    this.assets.push({ id: `comp_${compId}`, nm: c.name, fr: c.fps, layers });
  }
}

const kb = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/** a quick fingerprint of a picture's pixels (FNV-1a over every byte), to find the frames that repeat one */
function pictureKey(rgba: Uint8Array | Uint8ClampedArray): string {
  let h1 = 0x811c9dc5, h2 = 0x01000193 ^ rgba.length;
  for (let i = 0; i < rgba.length; i++) { h1 = Math.imul(h1 ^ rgba[i], 0x01000193); if ((i & 3) === 3) h2 = Math.imul(h2 ^ h1, 0x85ebca6b); }
  return `${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`;
}

const BLEND: Record<string, number> = {
  normal: 0, multiply: 1, screen: 2, overlay: 3, darken: 4, lighten: 5, add: 16,
  // plan J11: Lottie's own codes; subtract, divide, linear, vivid and pin light, dissolve have none
  'color-dodge': 6, 'color-burn': 7, 'hard-light': 8, 'soft-light': 9, difference: 10, exclusion: 11, hue: 12, saturation: 13, color: 14, luminosity: 15,
};

function toHex(color: unknown, doc: TrammeDoc): string {
  const c = resolveTokens('color', color, doc.tokens) as string;
  const [r, g, b] = parseColor(c);
  return '#' + [r, g, b].map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');
}

/** the layer types the Lottie export writes as Lottie layers of their own (the others, without a Lottie form of their own, come as pictures) */
const NATIVE = new Set(['group', 'shape.rect', 'shape.ellipse', 'shape.path', 'text', 'image', 'sequence', 'comp', 'audio']);

/** what a pixel of a layer's picture weighs in a Lottie file, on average (a PNG of a drawing over transparency, in base64): measured on the examples, from sparse particles to a full-frame shader */
const PICTURE_BYTES = 0.05;

export interface PictureEstimate { compId: string; id: string; name: string; type: string; frames: number; bytes: number }

/**
 * Before a Lottie export, the layers that will come as pictures and about how
 * heavy they get: every frame of the layer as a PNG of its bounds (the frame
 * for a node that cannot say), at PICTURE_BYTES a pixel. A layer that does
 * not change takes one picture, and lighter drawings weigh less.
 */
export function lottiePictureEstimate(doc: TrammeDoc, registry: Registry, opts: { compId?: string } = {}): PictureEstimate[] {
  const out: PictureEstimate[] = [], seen = new Set<string>();
  const ev = new Evaluator(doc, registry);
  const walk = (compId: string) => {
    if (seen.has(compId)) return;
    seen.add(compId);
    const comp = doc.compositions[compId];
    if (!comp) return;
    for (const [id, layer] of Object.entries(comp.layers)) {
      if (layer.visible === false || !registry.hasNode(layer.type)) continue;
      if (layer.type === 'comp') { const target = layer.props?.comp; if (typeof target === 'string') walk(target); continue; }
      const node = registry.node(layer.type);
      if (NATIVE.has(layer.type) || node.export?.lottie || node.outline) continue;
      const t0 = layer.in ?? 0, t1 = Math.min(layer.out ?? comp.duration, comp.duration);
      const frames = Math.min(LOTTIE_PICTURE_FRAMES, Math.max(1, Math.ceil((t1 - t0) * comp.fps)));
      let area = comp.width * comp.height;
      try {
        const props = ev.layerAt(id, t0, compId).props;
        const host = plainHost(doc, registry, ev, undefined, compId, t0, id);
        const b = node.inkBounds?.(props, host) ?? node.bounds?.(props, host);
        if (b && b.w > 0 && b.h > 0) area = Math.min(area, b.w * b.h);
      } catch { /* the composition's size stands */ }
      out.push({ compId, id, name: layer.name ?? id, type: layer.type, frames, bytes: Math.round(frames * area * PICTURE_BYTES) });
    }
  };
  walk(opts.compId ?? doc.root);
  return out;
}

/** a Lottie animation of one composition (the root by default) */
export function toLottie(doc: TrammeDoc, registry: Registry, opts: LottieOptions = {}): LottieResult {
  const compId = opts.compId ?? doc.root;
  const comp: Composition = doc.compositions[compId];
  const x = new Exporter(doc, registry, opts);
  const layers = x.layers(compId);
  if (comp.background) {
    layers.push({ ddd: 0, ind: layers.length + 1, ty: 1, nm: 'Background', sr: 1, ks: { o: { a: 0, k: 100 }, r: { a: 0, k: 0 }, p: { a: 0, k: [comp.width / 2, comp.height / 2, 0] }, a: { a: 0, k: [comp.width / 2, comp.height / 2, 0] }, s: { a: 0, k: [100, 100, 100] } }, ao: 0, sw: comp.width, sh: comp.height, sc: toHex(comp.background, doc), ip: 0, op: comp.duration * comp.fps, st: 0, bm: 0 });
  }
  if ((comp.effects || []).some((e) => e.enabled !== false)) x.warn('finishing effects (grain, glow, vignette): not exported to Lottie');
  if (comp.motionBlur && Number(getAt(doc, pointer('compositions', compId, 'motionBlur', 'samples'))) > 1) x.warn('motion blur: not exported to Lottie');
  for (const [cid, c] of Object.entries(doc.compositions)) if (c.camera && (cid === compId || x.assets.some((a) => a.id === `comp_${cid}`))) x.warn(`the camera of "${c.name ?? cid}": not exported to Lottie, its layers are seen without it`);
  const lottie: Json = {
    v: '5.7.4', fr: comp.fps, ip: 0, op: Math.round(comp.duration * comp.fps), w: comp.width, h: comp.height,
    nm: doc.meta.title, ddd: 0, assets: x.assets, layers,
  };
  if (x.fonts.size) lottie.fonts = { list: [...x.fonts.values()] };
  return { lottie, warnings: x.warnings };
}

