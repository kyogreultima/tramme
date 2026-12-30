// Validation in two passes: the structure (zod), then the meaning against the
// registry: layer tree, references (clips, assets, tokens, links), property
// values against the node schemas, keyframes, expressions that compile.
// Errors carry the JSON Pointer of the faulty value, the same paths as ops.

import { isShapedEase, shapedIssue } from './eases.ts';
import { COLOR_SPACES, parseColor } from './color.ts';
import { meshShaped } from './mesh.ts';
import { compileExpr } from './expr.ts';
import { pointer } from './ops.ts';
import { asExpr, asKeyframed, asLink, propKind, staticValue } from './props.ts';
import { CAMERA_SCHEMA, IMAGE_FITS, MASK_SCHEMA, PATTERN_REPEATS, MOTION_BLUR_SCHEMA, SOUND_MIX_SCHEMA, TRANSFORM_SCHEMA, type PropDef, type PropSchema, type Registry } from './registry.ts';
import { addressDef, componentOf, PARAM_TYPES, paramDef, paramFits, sceneParamDef, sceneParams } from './components.ts';
import { DocSchema } from './schema.ts';
import type { ColorSpace, Composition, TemplateField, TrammeDoc } from './types.ts';
import { runsIssue } from './rich-text.ts';

export interface Issue { path: string; message: string }

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isVec2 = (v: unknown) => Array.isArray(v) && v.length === 2 && v.every(isNum);
const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);

export function validate(doc: unknown, registry: Registry): Issue[] {
  const parsed = DocSchema.safeParse(doc);
  if (!parsed.success) {
    return parsed.error.issues.map((i) => ({ path: pointer(...(i.path as (string | number)[])), message: i.message }));
  }
  return new Checker(doc as TrammeDoc, registry).run();
}

/** throws with every issue listed */
export function assertValid(doc: unknown, registry: Registry): asserts doc is TrammeDoc {
  const issues = validate(doc, registry);
  if (issues.length) throw new Error(`invalid document:\n${issues.map((i) => `  ${i.path || '/'}: ${i.message}`).join('\n')}`);
}

class Checker {
  issues: Issue[] = [];
  doc: TrammeDoc;
  reg: Registry;
  constructor(doc: TrammeDoc, reg: Registry) { this.doc = doc; this.reg = reg; }

  err(path: string, message: string) { this.issues.push({ path, message }); }

  run(): Issue[] {
    const { doc } = this;
    if (!doc.compositions[doc.root]) this.err('/root', `unknown root composition "${doc.root}"`);
    (doc.plugins || []).forEach((id, i) => {
      if (doc.assets[id]?.type !== 'module') this.err(`/plugins/${i}`, `plugin "${id}" must be an asset of type module`);
    });
    for (const [id, a] of Object.entries(doc.assets)) {
      if (a.proxy === undefined) continue;
      if (a.type !== 'video') this.err(pointer('assets', id, 'proxy'), 'only a video has a proxy');
      else if (doc.assets[a.proxy]?.type !== 'video' || a.proxy === id) this.err(pointer('assets', id, 'proxy'), `the proxy "${a.proxy}" must be another video asset`);
    }
    for (const [id, a] of Object.entries(doc.assets)) {
      if (a.interpolated === undefined) continue;
      if (a.type !== 'video') this.err(pointer('assets', id, 'interpolated'), 'only a video has an interpolated copy');
      else if (doc.assets[a.interpolated]?.type !== 'video' || a.interpolated === id) this.err(pointer('assets', id, 'interpolated'), `the interpolated copy "${a.interpolated}" must be another video asset`);
    }
    for (const [id, a] of Object.entries(doc.assets)) {
      if (a.clean === undefined) continue;
      if (a.type !== 'audio' && a.type !== 'video') this.err(pointer('assets', id, 'clean'), 'only a sound or a video has a cleaned voice');
      else if (doc.assets[a.clean]?.type !== 'audio' || a.clean === id) this.err(pointer('assets', id, 'clean'), `the cleaned voice "${a.clean}" must be another sound asset`);
    }
    for (const [id, a] of Object.entries(doc.assets)) if (a.reference && a.type !== 'video' && a.type !== 'image' && a.type !== 'json') this.err(pointer('assets', id, 'reference'), 'a reference is a video, a gif or a Lottie');
    for (const [id, a] of Object.entries(doc.assets)) {
      if (a.of === undefined && a.range === undefined) continue;
      const of = a.of === undefined ? undefined : doc.assets[a.of];
      if (a.of !== undefined && !of) this.err(pointer('assets', id, 'of'), `unknown asset "${a.of}"`);
      else if (of && (of.type !== a.type || (a.type !== 'video' && a.type !== 'audio'))) this.err(pointer('assets', id, 'of'), `a sub-clip is a range of an asset of the same kind (a video or a sound), "${a.of}" is ${of.type}`);
      else if (of?.of !== undefined) this.err(pointer('assets', id, 'of'), `"${a.of}" is itself a sub-clip: a sub-clip is a range of a media file`);
      if (a.of === undefined || a.range === undefined || !(a.range[0] >= 0 && a.range[1] > a.range[0])) this.err(pointer('assets', id, 'range'), 'a sub-clip needs the media it is a range of and a range that starts at 0 or later and ends after it starts');
    }
    (doc.meta.fields ?? []).forEach((f, i) => this.field(f, pointer('meta', 'fields', i)));
    for (const [name, tk] of Object.entries(doc.tokens)) this.token(name, tk.type, tk.value);
    for (const [cid, comp] of Object.entries(doc.compositions)) this.comp(cid, comp);
    // a format links to the film it is a format of, which is no format itself (plan S5)
    for (const [cid, comp] of Object.entries(doc.compositions)) {
      if (comp.linked === undefined) continue;
      const to = doc.compositions[comp.linked];
      if (!to || comp.linked === cid) this.err(pointer('compositions', cid, 'linked'), `unknown composition "${comp.linked}"`);
      else if (to.linked !== undefined) this.err(pointer('compositions', cid, 'linked'), `"${comp.linked}" is itself a format of "${to.linked}": link to that one`);
      else if (comp.kind === 'sequence' || to.kind === 'sequence') this.err(pointer('compositions', cid, 'linked'), 'a sequence has no linked formats');
    }
    // a cover stands for a film of the project, not for itself (plan S14)
    for (const [cid, comp] of Object.entries(doc.compositions)) {
      if (comp.cover !== undefined && (!doc.compositions[comp.cover] || comp.cover === cid)) this.err(pointer('compositions', cid, 'cover'), `unknown composition "${comp.cover}"`);
    }
    this.nestingCycles();
    return this.issues;
  }

  /** a composition must not contain itself, directly or through others */
  nestingCycles() {
    const refs = new Map<string, Set<string>>();
    for (const [cid, comp] of Object.entries(this.doc.compositions)) {
      const out = new Set<string>();
      for (const layer of Object.values(comp.layers)) {
        if (!this.reg.hasNode(layer.type)) continue;
        for (const [name, def] of Object.entries(this.reg.node(layer.type).props)) {
          const v = staticValue(layer.props?.[name]);
          if (def.type === 'comp' && typeof v === 'string') out.add(v);
        }
      }
      refs.set(cid, out);
    }
    const state = new Map<string, number>();
    const visit = (c: string, path: string[]): void => {
      if (state.get(c) === 2) return;
      if (state.get(c) === 1) { this.err(`/compositions/${path[0]}`, `compositions nested in a loop: ${[...path, c].join(' → ')}`); return; }
      state.set(c, 1);
      for (const n of refs.get(c) || []) if (this.doc.compositions[n]) visit(n, [...path, c]);
      state.set(c, 2);
    };
    for (const c of refs.keys()) visit(c, []);
  }

  /** a template's field aims at something the document has: a layer and its property, an asset of the right kind, a colour token */
  field(f: TemplateField, p: string) {
    const { doc } = this;
    if (f.kind === 'text') {
      const cid = f.comp ?? doc.root, layer = doc.compositions[cid]?.layers[f.layer];
      if (!doc.compositions[cid]) this.err(`${p}/comp`, `unknown composition "${cid}"`);
      else if (!layer) this.err(`${p}/layer`, `unknown layer "${f.layer}" in "${cid}"`);
      else if (this.reg.hasNode(layer.type) && !(this.reg.node(layer.type).props[f.prop ?? 'text'])) this.err(`${p}/prop`, `"${f.layer}" (${layer.type}) has no property "${f.prop ?? 'text'}"`);
    } else if (f.kind === 'image' || f.kind === 'logo' || f.kind === 'music') {
      const a = doc.assets[f.asset], want = f.kind === 'music' ? 'audio' : 'image';
      if (!a) this.err(`${p}/asset`, `unknown asset "${f.asset}"`);
      else if (a.type !== want && !(f.kind === 'image' && a.type === 'video')) this.err(`${p}/asset`, `a ${f.kind} field needs ${want === 'audio' ? 'a sound' : 'a picture'}, "${f.asset}" is ${a.type}`);
    } else if (f.kind === 'color') {
      if (doc.tokens[f.token]?.type !== 'color') this.err(`${p}/token`, `"${f.token}" is not a colour token`);
    } else if (f.min !== undefined && f.max !== undefined && f.min > f.max) this.err(`${p}/min`, 'the shortest duration is longer than the longest');
  }

  token(name: string, type: string, value: unknown) {
    const p = pointer('tokens', name, 'value');
    if (typeof value === 'string' && value.startsWith('@')) {
      const target = this.doc.tokens[value.slice(1)];
      if (!target) this.err(p, `alias to an unknown token ${value}`);
      else if (target.type !== type) this.err(p, `alias to a token of type ${target.type}`);
      return;
    }
    const def: PropDef = { type: type === 'string' ? 'string' : (type as PropDef['type']), default: null };
    const bad = this.valueIssue(def, value);
    if (bad) this.err(p, bad);
  }

  comp(cid: string, comp: Composition) {
    const base = ['compositions', cid];
    // the tree: each layer reached exactly once, from the root order
    const seen = new Map<string, string>();
    const walk = (ids: string[], where: (string | number)[], depth: number) => {
      ids.forEach((lid, i) => {
        const p = pointer(...base, ...where, i);
        const layer = comp.layers[lid];
        if (!layer) return this.err(p, `unknown layer "${lid}"`);
        if (seen.has(lid)) return this.err(p, `layer "${lid}" placed twice (already in ${seen.get(lid)})`);
        seen.set(lid, pointer(...base, ...where));
        if (layer.children) {
          if (this.reg.hasNode(layer.type) && !this.reg.node(layer.type).container) {
            this.err(pointer(...base, 'layers', lid, 'children'), `${layer.type} does not accept children`);
          }
          if (depth < 64) walk(layer.children, ['layers', lid, 'children'], depth + 1);
        }
      });
    };
    walk(comp.order, ['order'], 0);
    for (const lid of Object.keys(comp.layers)) {
      if (!seen.has(lid)) this.err(pointer(...base, 'layers', lid), `layer "${lid}" missing from the tree (neither in order nor in a group)`);
    }

    const tracks = new Set<string>();
    (comp.tracks || []).forEach((t, i) => {
      if (tracks.has(t.id)) this.err(pointer(...base, 'tracks', i, 'id'), `duplicate track id "${t.id}"`);
      tracks.add(t.id);
      if (t.effects !== undefined && t.kind !== 'audio') this.err(pointer(...base, 'tracks', i, 'effects'), 'only a sound track has audio effects');
      t.effects?.forEach((effect, index) => {
        if (effect.kind === 'delay' && !effect.bypass && typeof effect.time === 'string' && !isNum(comp.sound?.tempo)) this.err(pointer(...base, 'tracks', i, 'effects', index, 'time'), 'a composition tempo is required for an active note delay');
      });
    });
    (comp.tracks || []).forEach((t, i) => {
      if (t.volumeBlocks !== undefined && t.kind !== 'audio') this.err(pointer(...base, 'tracks', i, 'volumeBlocks'), 'only a sound track has volume blocks');
      if (t.duckUnder !== undefined) {
        const source = comp.tracks!.find((x) => x.id === t.duckUnder);
        if (t.kind !== 'audio' || t.bus || !source || source.kind !== 'audio' || source.bus || source.id === t.id) this.err(pointer(...base, 'tracks', i, 'duckUnder'), 'duck source must be another sound track');
      }
      if (t.to === undefined) return;
      const bus = comp.tracks!.find((x) => x.id === t.to);
      if (!bus || !bus.bus || t.bus || t.kind !== 'audio') this.err(pointer(...base, 'tracks', i, 'to'), t.kind !== 'audio' ? 'only a sound track feeds a bus' : t.bus ? 'a bus does not feed another bus' : `"${t.to}" is not a bus (a sound track with bus: true)`);
    });
    for (const [lid, l] of Object.entries(comp.layers)) {
      if (l.track !== undefined && !tracks.has(l.track)) this.err(pointer(...base, 'layers', lid, 'track'), `unknown track "${l.track}"`);
    }

    const markers = new Set<string>();
    (comp.markers || []).forEach((m, i) => {
      if (markers.has(m.id)) this.err(pointer(...base, 'markers', i, 'id'), `duplicate marker id "${m.id}"`);
      markers.add(m.id);
    });

    if (comp.background !== undefined && comp.background !== null) {
      this.prop(cid, pointer(...base, 'background'), { type: 'color', default: null, nullable: true }, comp.background);
    }
    if (comp.motionBlur) this.props(cid, pointer(...base, 'motionBlur'), MOTION_BLUR_SCHEMA, comp.motionBlur);
    if (comp.sound) this.props(cid, pointer(...base, 'sound'), SOUND_MIX_SCHEMA, comp.sound);
    if (comp.camera) this.props(cid, pointer(...base, 'camera'), CAMERA_SCHEMA, comp.camera);
    this.effects(cid, pointer(...base, 'effects'), comp.effects, 'finish');
    this.params(cid, comp);

    for (const [lid, layer] of Object.entries(comp.layers)) {
      const lp = pointer(...base, 'layers', lid);
      if (layer.in !== undefined && layer.out !== undefined && layer.out <= layer.in) this.err(lp + '/out', 'out must come after in');
      if (layer.clip !== undefined) {
        const target = comp.layers[layer.clip];
        if (!target) this.err(lp + '/clip', `unknown clip layer "${layer.clip}"`);
        else if (layer.clip === lid) this.err(lp + '/clip', 'a layer cannot clip itself');
        else if (this.reg.hasNode(target.type) && !this.reg.node(target.type).path) {
          this.err(lp + '/clip', `${target.type} has no outline: it cannot be used as a clip`);
        }
      }
      if (!this.reg.hasNode(layer.type)) { this.err(lp + '/type', `unknown node type "${layer.type}"`); continue; }
      const node = this.reg.node(layer.type);
      if (layer.transform) this.props(cid, lp + '/transform', TRANSFORM_SCHEMA, layer.transform);
      if (layer.props) this.props(cid, lp + '/props', node.props, layer.props);
      this.effects(cid, lp + '/effects', layer.effects, 'layer');
      const masks = new Set<string>();
      (layer.masks || []).forEach((mk, i) => {
        if (masks.has(mk.id)) this.err(`${lp}/masks/${i}/id`, `duplicate mask id "${mk.id}"`);
        masks.add(mk.id);
        if (mk.props) this.props(cid, `${lp}/masks/${i}/props`, MASK_SCHEMA, mk.props);
      });
      this.instance(cid, lid, lp);
      (layer.styles || []).forEach((use, i) => {
        const style = this.doc.styles?.[use.style];
        if (!style) return this.err(`${lp}/styles/${i}/style`, `unknown style "${use.style}"`);
        for (const [name, v] of Object.entries(style.props)) {
          const to = use.map?.[name] ?? name, def = addressDef(this.doc, this.reg, comp, `${lid}.${to}`);
          if (!def) { this.err(`${lp}/styles/${i}`, `${layer.type} has no property "${to}" for the style "${use.style}"`); continue; }
          this.prop(cid, pointer('styles', use.style, 'props', name), def, v);
        }
        for (const from of Object.keys(use.map || {})) if (!(from in style.props)) this.err(`${lp}/styles/${i}/map/${from}`, `the style "${use.style}" has no property "${from}"`);
      });
    }
  }

  /** what a composition exposes as a component: known types, targets that exist and take the type, a default of the type */
  params(cid: string, comp: Composition) {
    for (const [name, p] of Object.entries(comp.params || {})) {
      const pp = pointer('compositions', cid, 'params', name);
      if (!PARAM_TYPES.includes(p.type as never)) { this.err(pp + '/type', `unknown type "${p.type}" (one of ${PARAM_TYPES.join(', ')})`); continue; }
      if (!p.targets.length) this.err(pp + '/targets', 'at least one target expected');
      p.targets.forEach((target, i) => {
        const def = addressDef(this.doc, this.reg, comp, target);
        if (!def) this.err(`${pp}/targets/${i}`, `nothing at "${target}" in the composition`);
        else if (!paramFits(p.type, def.type)) this.err(`${pp}/targets/${i}`, `"${target}" is ${def.type}, the parameter ${p.type}`);
        else if (def.animatable === false && p.type !== def.type) this.err(`${pp}/targets/${i}`, `"${target}" takes only a ${def.type}`);
      });
      if (p.default !== undefined) { const bad = this.valueIssue(paramDef(p), p.default); if (bad) this.err(pp + '/default', bad); }
    }
  }

  /** a distribution: its data, the layer its points come from, a rule per parameter of the component */
  distribution(cid: string, lid: string, lp: string, innerId: string) {
    const comp = this.doc.compositions[cid], d = comp.layers[lid].distribute!, inner = this.doc.compositions[innerId];
    if (d.rows !== undefined && this.doc.assets[d.rows]?.type !== 'json') this.err(`${lp}/distribute/rows`, `"${d.rows}" is not a JSON asset`);
    if (d.layout.type === 'points') {
      const src = comp.layers[d.layout.layer], parent = (id: string) => Object.entries(comp.layers).find(([, l]) => l.children?.includes(id))?.[0];
      if (!src) this.err(`${lp}/distribute/layout/layer`, `unknown layer "${d.layout.layer}"`);
      else if (!this.reg.hasNode(src.type) || !Object.values(this.reg.node(src.type).props).some((p) => p.type === 'path')) this.err(`${lp}/distribute/layout/layer`, `${src.type} has no path to take points from`);
      else if (parent(d.layout.layer) !== parent(lid)) this.err(`${lp}/distribute/layout/layer`, `"${d.layout.layer}" must have the same parent`);
    }
    if (d.time) {
      this.prop(cid, `${lp}/distribute/time/amount`, { type: 'number', default: 0 }, d.time.amount);
      if (d.time.seed !== undefined) this.prop(cid, `${lp}/distribute/time/seed`, { type: 'number', default: 0 }, d.time.seed);
    }
    for (const [name, rule] of Object.entries(d.params || {})) {
      const p = inner.params?.[name], rp = `${lp}/distribute/params/${name}`;
      if (!p) { this.err(rp, `"${innerId}" has no parameter "${name}"`); continue; }
      if (isObj(rule) && '$palette' in rule) {
        if (rule.$palette !== 'order' && rule.$palette !== 'random') this.err(rp + '/$palette', "'order' or 'random' expected");
        if (p.type !== 'color' && p.type !== 'paint') this.err(rp, `the palette gives colours, "${name}" is ${p.type}`);
        (Array.isArray(rule.colors) ? rule.colors : []).forEach((c: unknown, i: number) => { const bad = this.colorIssue(c); if (bad) this.err(`${rp}/colors/${i}`, bad); });
      } else if (isObj(rule) && '$expr' in rule) this.expr(rp + '/$expr', rule.$expr);
      else if (PARAM_TYPES.includes(p.type as never)) { const bad = this.valueIssue(paramDef(p), staticValue(rule)); if (bad) this.err(rp, bad); }
    }
  }

  /** a comp layer's parameter values (in the composition holding it) and overrides (in the component) */
  instance(cid: string, lid: string, lp: string) {
    const layer = this.doc.compositions[cid].layers[lid];
    if (!layer.params && !layer.overrides && !layer.distribute) return;
    if (layer.type === 'webscene') {
      const declared = sceneParams(layer);
      if (layer.overrides || layer.distribute) this.err(lp + (layer.overrides ? '/overrides' : '/distribute'), 'a web scene takes parameter values only');
      for (const [name, v] of Object.entries(layer.params || {})) {
        if (!declared[name]) { this.err(`${lp}/params/${name}`, `the scene declares no parameter "${name}" (props.parameters)`); continue; }
        this.prop(cid, `${lp}/params/${name}`, sceneParamDef(declared[name], name), v);
      }
      return;
    }
    const inner = componentOf(this.doc, layer);
    if (!inner) return this.err(lp + (layer.type === 'comp' ? '/props/comp' : '/type'), 'parameters and overrides belong to a comp layer holding a composition');
    const innerId = String(staticValue(layer.props?.comp));
    for (const [name, v] of Object.entries(layer.params || {})) {
      const p = inner.params?.[name];
      if (!p) { this.err(`${lp}/params/${name}`, `"${innerId}" has no parameter "${name}"`); continue; }
      if (PARAM_TYPES.includes(p.type as never)) this.prop(cid, `${lp}/params/${name}`, paramDef(p), v);
    }
    if (layer.distribute) this.distribution(cid, lid, lp, innerId);
    for (const [address, v] of Object.entries(layer.overrides || {})) {
      const def = addressDef(this.doc, this.reg, inner, address);
      if (!def) { this.err(lp + pointer('overrides', address), `nothing at "${address}" in "${innerId}"`); continue; }
      this.prop(innerId, lp + pointer('overrides', address), def, v);
    }
  }

  effects(cid: string, path: string, effects: { id: string; type: string; props?: Record<string, unknown> }[] | undefined, stage: 'layer' | 'finish') {
    const ids = new Set<string>();
    (effects || []).forEach((e, i) => {
      const p = `${path}/${i}`;
      if (ids.has(e.id)) this.err(p + '/id', `duplicate effect id "${e.id}"`);
      ids.add(e.id);
      if (!this.reg.hasEffect(e.type)) return this.err(p + '/type', `unknown effect type "${e.type}"`);
      if (this.reg.effect(e.type).stage !== stage) return this.err(p + '/type', stage === 'layer' ? `${e.type} applies to the composition, not to a layer` : `${e.type} applies to a layer, not to the composition`);
      if (e.props) this.props(cid, p + '/props', this.reg.effect(e.type).props, e.props);
    });
  }

  props(cid: string, path: string, schema: PropSchema, values: object) {
    for (const [name, v] of Object.entries(values)) {
      const def = schema[name];
      if (!def) { this.err(`${path}/${name}`, `unknown property "${name}"`); continue; }
      this.prop(cid, `${path}/${name}`, def, v);
    }
  }

  prop(cid: string, path: string, def: PropDef, v: unknown) {
    const kind = propKind(v);
    const mods = isObj(v) ? v.$mod : undefined;
    if ((kind !== 'static' || mods !== undefined) && def.animatable === false) return this.err(path, 'property cannot be animated: static value expected');
    if (mods !== undefined) this.mods(path + '/$mod', def, mods);
    switch (kind) {
      case 'static': {
        const isWrapped = isObj(v) && '$v' in v;
        if (isObj(v) && !isWrapped && Object.keys(v).some((k) => k.startsWith('$'))) {
          const extra = Object.keys(v).filter((k) => k.startsWith('$') && k !== '$mod');
          return this.err(path, extra.length ? `unknown reserved key ${extra.join(', ')}` : '$mod on a fixed value: write { "$v": value, "$mod": [...] }');
        }
        const bad = this.valueIssue(def, staticValue(v));
        if (bad) this.err(isWrapped ? path + '/$v' : path, bad);
        break;
      }
      case 'keyframes': {
        const kp = asKeyframed(v);
        if (!Array.isArray(kp.$k) || kp.$k.length === 0) return this.err(path + '/$k', 'at least one keyframe expected');
        let prev = -Infinity;
        kp.$k.forEach((k, i) => {
          const kpth = `${path}/$k/${i}`;
          if (!isObj(k) || !isNum(k.t)) return this.err(kpth, 'keyframe { t, v, ease? } expected');
          if (k.t < prev) this.err(kpth + '/t', 'keyframes must be sorted by time');
          prev = k.t;
          const bad = this.valueIssue(def, k.v);
          if (bad) this.err(kpth + '/v', bad);
          if (k.ease !== undefined) { const be = this.easeIssue(k.ease); if (be) this.err(kpth + '/ease', be); }
          if (k.space !== undefined && !COLOR_SPACES.includes(k.space as ColorSpace)) this.err(kpth + '/space', "space: 'srgb', 'oklab' or 'oklch'");
          if (k.bend !== undefined) {
            const isPt = (x: unknown) => Array.isArray(x) && x.length === 2 && x.every((n) => typeof n === 'number' && Number.isFinite(n));
            if (def.type !== 'vec2') this.err(kpth + '/bend', 'bend: on the keys of a point (vec2) only');
            else if (!isObj(k.bend) || Object.keys(k.bend).some((x) => x !== 'in' && x !== 'out') || (k.bend.in !== undefined && !isPt(k.bend.in)) || (k.bend.out !== undefined && !isPt(k.bend.out))) this.err(kpth + '/bend', 'bend: { in?: [x, y], out?: [x, y] } expected');
          }
        });
        if (kp.$expr !== undefined) this.expr(path + '/$expr', kp.$expr);
        break;
      }
      case 'expression':
        this.expr(path + '/$expr', asExpr(v).$expr);
        break;
      case 'split': {
        // a point whose axes move on their own (plan L13): two number properties
        const xy = (v as { $xy?: unknown }).$xy;
        if (def.type !== 'vec2') return this.err(path + '/$xy', '$xy: on a point (vec2) only');
        if (!Array.isArray(xy) || xy.length !== 2) return this.err(path + '/$xy', '$xy: [x, y] expected, each a number property');
        if (Object.keys(v as object).some((k) => k !== '$xy' && k !== '$mod')) return this.err(path, '$xy goes alone (with $mod)');
        const fallback = Array.isArray(def.default) ? def.default : [0, 0];
        xy.forEach((axis, i) => this.prop(cid, `${path}/$xy/${i}`, { ...def, type: 'number', default: fallback[i] ?? 0, min: undefined, max: undefined } as PropDef, axis));
        break;
      }
      case 'link': {
        const target = asLink(v).$link;
        if (typeof target !== 'string') return this.err(path + '/$link', 'address expected');
        if (target.startsWith('@')) {
          if (!this.doc.tokens[target.slice(1)]) this.err(path + '/$link', `unknown token ${target}`);
        } else {
          const bad = this.addressIssue(cid, target);
          if (bad) this.err(path + '/$link', bad);
        }
        break;
      }
    }
  }

  mods(path: string, def: PropDef, mods: unknown) {
    if (!Array.isArray(mods)) return this.err(path, 'list of modifiers expected');
    if (def.type !== 'number' && def.type !== 'vec2' && !(def.type === 'path' && mods.every((m) => isObj(m) && m.type === 'deform'))) return this.err(path, `modifiers apply to numbers and vectors, not to ${def.type}`);
    mods.forEach((m, i) => {
      const p = `${path}/${i}`;
      if (!isObj(m) || typeof m.type !== 'string') return this.err(p, 'modifier { type, ...params } expected');
      if (!this.reg.hasModifier(m.type)) return this.err(p + '/type', `unknown modifier "${m.type}"`);
      const schema = this.reg.modifier(m.type).params;
      for (const [k, val] of Object.entries(m)) {
        if (k === 'type') continue;
        const d = schema[k];
        if (!d) { this.err(`${p}/${k}`, `unknown parameter "${k}"`); continue; }
        // a number or a vector may be keyframed: it slides (an amount, a seed)
        if (propKind(val) === 'keyframes' && (d.type === 'number' || d.type === 'vec2')) { this.prop('', `${p}/${k}`, { ...d, animatable: true }, { $k: (val as { $k: unknown }).$k }); continue; }
        const bad = this.valueIssue(d, val);
        if (bad) this.err(`${p}/${k}`, bad);
      }
    });
  }

  expr(path: string, src: unknown) {
    if (typeof src !== 'string') return this.err(path, 'JavaScript source expected');
    try { compileExpr(src); } catch (e) { this.err(path, (e as Error).message); }
  }

  addressIssue(cid: string, address: string): string | null {
    const comp = this.doc.compositions[cid];
    const [lid, a, b, ...rest] = address.split('.');
    if (lid === '$comp') return null; // composition settings: checked at evaluation
    const layer = comp.layers[lid];
    if (!layer) return `unknown layer "${lid}"`;
    if (a === 'transform') return TRANSFORM_SCHEMA[b] && !rest.length ? null : `unknown transform.${b}`;
    if (a === 'params') return addressDef(this.doc, this.reg, comp, address) ? null : `"${lid}" has no parameter "${b}"`;
    if (b !== undefined) return `invalid address "${address}"`;
    if (!this.reg.hasNode(layer.type)) return null;
    return this.reg.node(layer.type).props[a] ? null : `${layer.type} has no property "${a}"`;
  }

  easeIssue(e: unknown): string | null {
    if (e === 'linear' || e === 'hold') return null;
    if (typeof e === 'string' && e.startsWith('@')) {
      const tk = this.doc.tokens[e.slice(1)];
      if (!tk) return `unknown curve token ${e}`;
      return tk.type === 'ease' ? null : `${e} is not a curve`;
    }
    if (Array.isArray(e) && e.length === 4 && e.every(isNum)) {
      return e[0] >= 0 && e[0] <= 1 && e[2] >= 0 && e[2] <= 1 ? null : 'x1 and x2 must stay between 0 and 1';
    }
    if (isShapedEase(e)) return shapedIssue(e as unknown as Record<string, unknown>)?.message ?? null;
    return "curve expected: 'linear', 'hold', [x1, y1, x2, y2], '@token', { spring }, { steps } or { points }";
  }

  colorIssue(v: unknown): string | null {
    if (typeof v !== 'string') return 'color expected';
    if (v.startsWith('@')) {
      const tk = this.doc.tokens[v.slice(1)];
      if (!tk) return `unknown token ${v}`;
      return tk.type === 'color' ? null : `${v} is not a color`;
    }
    try { parseColor(v); return null; } catch (e) { return (e as Error).message; }
  }

  valueIssue(def: PropDef, v: unknown): string | null {
    if (v === null) return def.nullable || def.type === 'paint' ? null : 'null value not allowed';
    switch (def.type) {
      case 'number': return isNum(v) ? null : 'number expected';
      case 'vec2': return isVec2(v) ? null : '[x, y] expected';
      case 'bool': return typeof v === 'boolean' ? null : 'boolean expected';
      case 'string': return typeof v === 'string' ? null : 'text expected';
      // a rich text prop takes runs in several styles too (plan I3)
      case 'text': return typeof v === 'string' ? null : def.rich ? runsIssue(v) : 'text expected';
      case 'enum': return typeof v === 'string' && def.options?.includes(v) ? null : `one of ${def.options?.join(', ')}`;
      case 'color': return this.colorIssue(v);
      case 'ease': return this.easeIssue(v);
      case 'json': return null;
      case 'comp': return typeof v === 'string' && this.doc.compositions[v] ? null : `unknown composition "${String(v)}"`;
      case 'layer': return typeof v === 'string' && Object.values(this.doc.compositions).some((c) => c.layers[v]) ? null : `unknown layer "${String(v)}"`;
      case 'asset': {
        if (typeof v !== 'string') return 'asset id expected';
        const a = this.doc.assets[v];
        if (!a) return `unknown asset "${v}"`;
        if (a.reference) return `"${v}" is a reference: the film is made the way it is made, it is never shown`;
        // a sound layer plays the sound of a video file as well (a video's sound detached onto its own layer)
        return !def.assetType || a.type === def.assetType || (def.assetType === 'audio' && a.type === 'video') ? null : `asset of type ${def.assetType} expected ("${v}" is ${a.type})`;
      }
      case 'assets': {
        if (!Array.isArray(v)) return 'list of asset ids expected';
        for (const id of v) {
          const issue = this.valueIssue({ ...def, type: 'asset' }, id);
          if (issue) return issue;
        }
        return null;
      }
      case 'paint': {
        if (typeof v === 'string') return this.colorIssue(v);
        // an image framed in the layer (plan J10)
        if (isObj(v) && v.type === 'image') {
          const img = this.valueIssue({ type: 'asset', default: null, assetType: 'image' }, v.asset);
          if (img) return `image fill: ${img}`;
          if (!IMAGE_FITS.includes(v.fit) || !isVec2(v.focus)) return "image fill: fit 'cover', 'contain', 'fill' or 'none' and focus [x, y]";
          return null;
        }
        // a pattern (plan J9.3): an image of the project, a scale, an offset
        if (isObj(v) && v.type === 'pattern') {
          const img = this.valueIssue({ type: 'asset', default: null, assetType: 'image' }, v.asset);
          if (img) return `pattern: ${img}`;
          if (!isNum(v.scale) || v.scale <= 0 || !isVec2(v.offset)) return 'pattern: scale above 0 and offset [x, y]';
          if (v.repeat !== undefined && !PATTERN_REPEATS.includes(v.repeat)) return "pattern: repeat 'both', 'across', 'down' or 'none'";
          return null;
        }
        // a mesh (plan J9.2): its grid and a colour for each crossing
        if (isObj(v) && v.type === 'mesh') {
          if (!meshShaped(v)) return 'mesh gradient: box [x, y, w, h], 2 to 4 columns and rows, columns × rows colors';
          if (v.space !== undefined && !COLOR_SPACES.includes(v.space as ColorSpace)) return "gradient: space 'srgb', 'oklab' or 'oklch'";
          for (const c of v.colors) { const issue = this.colorIssue(c); if (issue) return issue; }
          return null;
        }
        if (!isObj(v) || !Array.isArray(v.stops)) return 'color or gradient expected';
        if (v.type === 'linear' && !(isVec2(v.from) && isVec2(v.to))) return 'linear gradient: from and to [x, y]';
        if (v.type === 'radial' && !(isVec2(v.center) && isNum(v.radius))) return 'radial gradient: center [x, y] and radius';
        if (v.type === 'conic' && !(isVec2(v.center) && isNum(v.angle))) return 'conic gradient: center [x, y] and angle';
        if (v.type !== 'linear' && v.type !== 'radial' && v.type !== 'conic') return "gradient: type 'linear', 'radial', 'conic' or 'mesh'";
        if (v.space !== undefined && !COLOR_SPACES.includes(v.space as ColorSpace)) return "gradient: space 'srgb', 'oklab' or 'oklch'";
        for (const s of v.stops) {
          if (!Array.isArray(s) || !isNum(s[0])) return 'stops [position, color] expected';
          const c = this.colorIssue(s[1]);
          if (c) return c;
        }
        return null;
      }
      case 'path': {
        if (!isObj(v) || !Array.isArray(v.v) || !v.v.every(isVec2)) return 'path { v: [[x, y], ...], i?, o?, closed? } expected';
        for (const k of ['i', 'o'] as const) {
          if (v[k] !== undefined && (!Array.isArray(v[k]) || v[k].length !== v.v.length || !v[k].every(isVec2))) return `${k}: one tangent per vertex`;
        }
        if (v.contours !== undefined) {
          if (!Array.isArray(v.contours)) return 'contours: a list of paths';
          for (const c of v.contours) { const e = this.valueIssue({ type: 'path' } as PropDef, c); if (e) return `contours: ${e}`; }
        }
        return null;
      }
    }
  }
}
