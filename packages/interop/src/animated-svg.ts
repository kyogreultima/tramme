// An animated SVG (plan D16, Q6): a simple film — layers that only move,
// turn, scale and fade, their content the same from start to end — as one SVG
// whose layers carry CSS keyframes, played by any browser without a script.
// Each layer's transform and opacity are sampled over the film and written as
// keyframes; its content is written once. A film where a layer changes its
// content (a text that counts, a shape that grows, a layer drawn by code) is
// not simple: the reason names the first such layer.

import { cameraPlace, layerMatrix, type EvaluatedFrame, type EvaluatedLayer, type Registry, type TrammeDoc } from '@tramme/core';
import { BLEND, esc, n, nestedTime, svgDocument, SvgWriter, colorAttrs, type SvgOptions } from './svg.ts';

/** the most keyframe samples a film takes (two minutes at 30 a second); a longer film is sampled more sparsely */
export const ANIMATED_SAMPLES = 3600;

/** the layer types whose content an animated SVG writes once (the others change with time on their own) */
const STILL_CONTENT = new Set(['shape.rect', 'shape.ellipse', 'shape.path', 'text', 'image', 'group', 'comp', 'audio']);

interface Track {
  key: string;
  /** the layer at the first sample it shows in, for its content */
  first: EvaluatedLayer;
  firstT: number;
  compId: string;
  /** per sample: its matrix and opacity, or null while it does not show */
  samples: ({ m: string; o: number } | null)[];
  /** what its content is made of, to see it change */
  content: string;
  /** its children's keys, in drawing order, and, for a nested composition, the inner composition's keys */
  kids: string[];
}

/** a frame's root layers through its composition's camera, as the renderer places them */
const placed = (f: EvaluatedFrame): EvaluatedLayer[] => (f.camera ? f.layers.map((L) => (L.node.composes === 'adjust' ? L : cameraPlace(L, f.camera!, f.comp.width, f.comp.height))).filter((L): L is EvaluatedLayer => !!L) : f.layers);

const stable = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === 'number' ? Math.round(x * 1e4) / 1e4 : x));

function samplesOf(doc: TrammeDoc, compId: string, rate?: number): number[] {
  const c = doc.compositions[compId];
  const per = Math.min(rate ?? c.fps, c.fps, 60);
  const count = Math.min(ANIMATED_SAMPLES, Math.max(1, Math.ceil(c.duration * per)));
  // the last sample a hair before the end, where the layers still show (a layer's out point is not shown)
  return Array.from({ length: count + 1 }, (_, k) => (k === count ? Math.max(0, c.duration - 1e-6) : (k / count) * c.duration));
}

/** the layers of a film, sampled: their tracks by key, and the root's keys in drawing order */
/** why a film is not simple: its first layer drawn by code, or whose content changes */
export interface AnimatedSvgProblem { layer: string; type: string; kind: 'code' | 'content' }

function track(w: SvgWriter, compId: string, times: number[]): { tracks: Map<string, Track>; roots: string[]; problem: AnimatedSvgProblem | null } {
  const tracks = new Map<string, Track>();
  const roots: string[] = [];
  let problem: AnimatedSvgProblem | null = null;
  const say = (L: EvaluatedLayer, kind: AnimatedSvgProblem['kind']) => { problem ??= { layer: L.layer.name ?? L.id, type: L.layer.type, kind }; };
  times.forEach((t, k) => {
    const visit = (L: EvaluatedLayer, cid: string, at: number, prefix: string, into: string[]) => {
      const key = `${prefix}${L.id}`;
      if (!into.includes(key)) into.push(key);
      let tr = tracks.get(key);
      if (!STILL_CONTENT.has(L.layer.type) && !L.node.export?.svg && !L.node.outline && (L.node.render.canvas2d || L.node.render.gl)) say(L, 'code');
      const content = stable({ props: L.props, effects: L.effects.map((e) => [e.type, e.props]), clip: L.clip ? [L.clip.transform, L.clip.props] : null, blend: L.layer.blend ?? null });
      if (!tr) {
        tr = { key, first: L, firstT: at, compId: cid, samples: times.map(() => null), content, kids: [] };
        tracks.set(key, tr);
      } else if (tr.content !== content) say(L, 'content');
      tr.samples[k] = { m: layerMatrix(L.transform).map(n).join(','), o: L.transform.opacity };
      if (!L.node.shapeChildren) for (const child of L.children) visit(child, cid, at, prefix, tr.kids);
      if (L.layer.type === 'comp') {
        const p = L.props as { comp?: string; remap?: number | null; start: number; speed: number; loop?: boolean };
        const inner = p.comp ? w.doc.compositions[p.comp] : null;
        if (inner) {
          const lt = nestedTime(p, L.layer.in ?? 0, at, inner.duration);
          for (const c of placed(w.ev.frame(lt, p.comp!))) visit(c, p.comp!, lt, `${key}/`, tr.kids);
        }
      }
    };
    for (const L of placed(w.ev.frame(t, compId))) visit(L, compId, t, '', roots);
  });
  return { tracks, roots, problem };
}

/** the reason a film is not simple, in words */
export const problemText = (p: AnimatedSvgProblem) => p.kind === 'code'
  ? `"${p.layer}" (${p.type}) is drawn by code and changes on its own`
  : `"${p.layer}" changes its content during the film (only moving, turning, scaling and fading layers stay simple)`;

/** why a film cannot be an animated SVG (the first layer that changes its content), or null when it can */
export function animatedSvgProblem(doc: TrammeDoc, registry: Registry, opts: Pick<SvgOptions, 'compId'> & { rate?: number } = {}): AnimatedSvgProblem | null {
  const compId = opts.compId ?? doc.root;
  const w = new SvgWriter(doc, registry, {});
  return track(w, compId, samplesOf(doc, compId, opts.rate)).problem;
}

/**
 * The film as an animated SVG: layers in place with their content, their
 * transforms and opacities as CSS keyframes over the film's duration, played
 * in a loop. Throws, with the reason, when the film is not simple.
 */
export function toAnimatedSvg(doc: TrammeDoc, registry: Registry, opts: SvgOptions & { rate?: number; loop?: boolean } = {}): { svg: string; warnings: string[] } {
  const compId = opts.compId ?? doc.root;
  const c = doc.compositions[compId];
  const w = new SvgWriter(doc, registry, opts);
  const times = samplesOf(doc, compId, opts.rate);
  const { tracks, roots, problem } = track(w, compId, times);
  if (problem) throw new Error(`not a simple film: ${problemText(problem)}`);
  const frame0 = w.ev.frame(0, compId);
  if (frame0.motionBlur.samples > 1) w.warn('motion blur: not shown in a vector image');
  if (frame0.effects.length) w.warn('finishing effects (grain, glow, vignette): not shown in SVG');
  if (Object.values(doc.compositions).some((k) => k.camera?.blur)) w.warn('the camera\'s depth of field: not shown in an animated SVG');
  const css: string[] = [];
  const last = times.length - 1;
  const pct = (k: number) => n((k / Math.max(1, last)) * 100);
  let anim = 0;
  const animation = (tr: Track): string => {
    const shown = tr.samples.map((s, k) => s ?? tr.samples.slice(0, k).reverse().find(Boolean) ?? tr.samples.slice(k).find(Boolean)!);
    const vis = tr.samples.map((s) => (s ? s.o : 0));
    const steady = shown.every((s) => s.m === shown[0].m) && vis.every((o) => o === vis[0]);
    if (steady) return '';
    // the samples kept: the ends, every change of showing, and where the move bends (a straight stretch keeps its two ends)
    const vec = (k: number) => [...shown[k].m.split(',').map(Number), vis[k]];
    const on = (k: number) => !!tr.samples[k];
    const straight = (a: number, b: number) => {
      const va = vec(a), vb = vec(b);
      for (let j = a + 1; j < b; j++) {
        const f = (j - a) / (b - a), vj = vec(j);
        for (let i = 0; i < vj.length; i++) if (Math.abs(va[i] + (vb[i] - va[i]) * f - vj[i]) > (i === 4 || i === 5 ? 0.01 : 1e-4)) return false;
      }
      return true;
    };
    const keep = [0];
    for (let k = 1; k < last; k++) {
      const a = keep.at(-1)!;
      if (on(k) !== on(a) || on(k) !== on(k + 1) || !straight(a, k + 1)) keep.push(k);
    }
    if (last > 0) keep.push(last);
    const frames: string[] = [];
    for (const k of keep) {
      // a layer coming or going does so at once, not faded over one sample
      if (k > 0 && on(k) !== on(k - 1)) frames.push(`${n((k / Math.max(1, last)) * 100 - 0.001)}%{transform:matrix(${shown[k - 1].m});opacity:${n(vis[k - 1])}}`);
      frames.push(`${pct(k)}%{transform:matrix(${shown[k].m});opacity:${n(vis[k])}}`);
    }
    const name = `a${++anim}`;
    css.push(`@keyframes ${name}{${frames.join('')}}.${name}{animation:${name} ${n(c.duration)}s linear ${opts.loop === false ? '1 both' : 'infinite'}}`);
    return name;
  };
  const write = (key: string): string => {
    const tr = tracks.get(key)!;
    const L = tr.first;
    let clip = '';
    if (L.clip) {
      const id = w.id('c');
      w.defs.push(`<clipPath id="${id}" transform="matrix(${layerMatrix(L.clip.transform).map(n).join(' ')})">${w.drawing(L.clip, tr.compId, tr.firstT)}</clipPath>`);
      clip = ` clip-path="url(#${id})"`;
    }
    const style = L.layer.blend && BLEND[L.layer.blend] ? ` style="mix-blend-mode:${BLEND[L.layer.blend]}"` : '';
    const at = tr.samples.find(Boolean)!;
    const cls = animation(tr);
    // a nested composition's content is its inner layers, animated each on their own: its frame alone here
    let inner: string;
    if (L.layer.type === 'comp') {
      const p = L.props as { comp?: string; crop?: boolean };
      const ic = p.comp ? doc.compositions[p.comp] : null;
      let crop = '';
      if (ic && p.crop) {
        const id = w.id('c');
        w.defs.push(`<clipPath id="${id}"><rect x="0" y="0" width="${ic.width}" height="${ic.height}"/></clipPath>`);
        crop = ` clip-path="url(#${id})"`;
      }
      const back = p.comp ? w.ev.frame(0, p.comp).background : null;
      const bg = ic && back ? `<rect width="${ic.width}" height="${ic.height}" ${colorAttrs(back, 'fill')}/>` : '';
      inner = ic ? `<g transform="translate(${n(-ic.width / 2)} ${n(-ic.height / 2)})"${crop}>${bg}${tr.kids.map(write).join('')}</g>` : '';
    } else inner = w.content(L, tr.compId, tr.firstT) + tr.kids.map(write).join('');
    const opacity = at.o < 1 ? ` opacity="${n(at.o)}"` : '';
    const body = `<g transform="matrix(${at.m.replace(/,/g, ' ')})"${opacity}${cls ? ` class="${cls}"` : ''}>${inner}</g>`;
    return `<g id="${esc(key)}" data-name="${esc(L.layer.name ?? L.id)}"${clip}${style}${w.filter(L)}>${body}</g>`;
  };
  const bg = frame0.background ? `<rect width="${c.width}" height="${c.height}" ${colorAttrs(frame0.background, 'fill')}/>` : '';
  const body = bg + roots.map(write).join('');
  return { svg: svgDocument(w, c.width, c.height, body, css.join('')), warnings: w.warnings };
}
