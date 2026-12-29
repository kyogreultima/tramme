// A preset's layer made for one composition (plan C19): centred when it has no position, and, for a
// relative preset, its shares of the composition turned into pixels, so a light leak sits on the
// picture whatever its size and shape. And the reverse (plan C23): a layer kept as a relative preset.

import type { Layer, TrammeDoc } from './types.ts';
import { motionOf } from './motion-presets.ts';
import type { PresetType, PropDef, Registry } from './registry.ts';

const isNums = (v: unknown): v is number[] => Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'number');

/** a value of a prop, in whichever form it takes (raw, { $v }, keys), each value passed through f */
function eachValue(prop: unknown, f: (v: unknown) => unknown): unknown {
  if (prop && typeof prop === 'object' && !Array.isArray(prop)) {
    const o = prop as Record<string, unknown>;
    if ('$v' in o) return { ...o, $v: f(o.$v) };
    if (Array.isArray(o.$k)) return { ...o, $k: (o.$k as { v: unknown }[]).map((k) => ({ ...k, v: f(k.v) })) };
    if ('$expr' in o || '$link' in o) return prop;
  }
  return f(prop);
}

/** how a layer's numbers are scaled: the position by (x, y), the lengths by `len`, rounded to `digits` decimals */
interface Scale { x: number; y: number; len: number; digits: number }

/** a length (a number, a pair, a gradient's centre and radius) scaled */
function length(v: unknown, s: Scale): unknown {
  const round = (x: number) => Math.round(x * s.len * 10 ** s.digits) / 10 ** s.digits;
  if (typeof v === 'number') return round(v);
  if (isNums(v)) return v.map(round);
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const g = v as Record<string, unknown>;
    if (g.type === 'radial' || g.type === 'linear' || g.type === 'conic' || g.type === 'mesh') {
      const out: Record<string, unknown> = { ...g };
      for (const k of ['center', 'radius', 'from', 'to', 'box']) if (k in g) out[k] = length(g[k], s);
      return out;
    }
  }
  return v;
}

/** a node's or an effect's props with their lengths (px, gradients) scaled */
function lengths(props: Record<string, unknown> | undefined, defs: Record<string, PropDef> | undefined, s: Scale): Record<string, unknown> | undefined {
  if (!props || !defs) return props;
  const out: Record<string, unknown> = { ...props };
  for (const [k, v] of Object.entries(props)) {
    const d = defs[k];
    if (d && (d.unit === 'px' || d.type === 'paint')) out[k] = eachValue(v, (x) => length(x, s));
  }
  return out;
}

/** a layer's position (with its wiggle), its lengths and its effects' lengths scaled */
function scaled(layer: Omit<Layer, 'children'>, reg: Registry, s: Scale): Omit<Layer, 'children'> {
  const out = structuredClone(layer);
  const tr = { ...(out.transform ?? {}) } as Record<string, unknown>;
  if (tr.position !== undefined) {
    const k = 10 ** s.digits;
    const pos = eachValue(tr.position, (v) => (isNums(v) ? [Math.round(v[0] * s.x * k) / k, Math.round(v[1] * s.y * k) / k, ...v.slice(2)] : v));
    // a wiggle of the position moves by a share of the picture too
    tr.position = pos && typeof pos === 'object' && Array.isArray((pos as { $mod?: unknown }).$mod)
      ? { ...pos, $mod: ((pos as { $mod: Record<string, unknown>[] }).$mod).map((m) => (typeof m.amp === 'number' || isNums(m.amp) ? { ...m, amp: length(m.amp, s) } : m.type === 'motion' && typeof m.distance === 'number' ? { ...m, distance: length(m.distance, s) } : m)) }
      : pos;
    out.transform = tr as Layer['transform'];
  }
  if (reg.hasNode(out.type)) out.props = lengths(out.props, reg.node(out.type).props, s);
  if (out.effects) out.effects = out.effects.map((e) => (reg.hasEffect(e.type) ? { ...e, props: lengths(e.props, reg.effect(e.type).props, s) } : e));
  return out;
}

/** the layer a preset adds to a composition of this size: a copy, centred when it has no position, its shares in pixels when relative */
export function presetLayerOf(p: PresetType, c: { width: number; height: number }, reg: Registry): Omit<Layer, 'children'> {
  const layer = p.relative ? scaled(p.layer!, reg, { x: c.width, y: c.height, len: Math.min(c.width, c.height), digits: 2 }) : structuredClone(p.layer!);
  const tr = { ...(layer.transform ?? {}) } as Record<string, unknown>;
  if (tr.position === undefined) tr.position = [c.width / 2, c.height / 2];
  layer.transform = tr as Layer['transform'];
  return layer;
}

/**
 * A layer kept as a relative preset (plan C23, "save as preset"): the reverse of presetLayerOf, its
 * position in shares of the composition, its lengths in shares of the shorter side, so it fits the
 * next film whatever its size. One layer: what it holds, the layer it is clipped by and its link stay behind.
 */
export function presetOfLayer(layer: Layer, c: { width: number; height: number }, reg: Registry, name: string, title: string): PresetType {
  const { children: _children, clip: _clip, link: _link, ...one } = structuredClone(layer);
  return { name, title, relative: true, layer: scaled(one, reg, { x: 1 / c.width, y: 1 / c.height, len: 1 / Math.min(c.width, c.height), digits: 4 }) };
}

// ── what a person keeps (plan F3) ─────────────────────────────
/** what a preset keeps of a layer */
export type PresetKind = 'layer' | 'group' | 'effects' | 'motion' | 'text' | 'color';
/** the type settings a text style keeps */
export const TEXT_STYLE_PROPS = ['font', 'size', 'weight', 'italic', 'tracking', 'color', 'align', 'lineHeight', 'fill'] as const;

const toShares = (c: { width: number; height: number }) => ({ x: 1 / c.width, y: 1 / c.height, len: 1 / Math.min(c.width, c.height), digits: 4 });
const staticOf = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) && '$v' in (v as object) ? (v as { $v: unknown }).$v : v);

/** what each kind of preset can be made from this layer: the kinds it has something for */
export function presetKindsOf(layer: Layer, reg: Registry): PresetKind[] {
  const out: PresetKind[] = [layer.children?.length ? 'group' : 'layer'];
  if ((layer.effects ?? []).some((e) => !String(e.id).startsWith('motion-'))) out.push('effects');
  if (Object.keys(motionOf(layer)).length) out.push('motion');
  const schema = reg.hasNode(layer.type) ? reg.node(layer.type).props : {};
  if (layer.type.startsWith('text') || ('font' in schema && 'size' in schema)) out.push('text');
  if (colorOf(layer)) out.push('color');
  return out;
}

/** a layer's colour: its fill, else its text's colour, when it is one plain colour */
export function colorOf(layer: Layer): string | null {
  for (const k of ['fill', 'color']) { const v = staticOf(layer.props?.[k]); if (typeof v === 'string' && /^#|^@|^rgb|^hsl|^oklch/i.test(v)) return v; }
  return null;
}

/** the assets a layer (and what it holds) names, by id */
export function assetsOf(doc: TrammeDoc, compId: string, id: string, reg: Registry, only?: readonly string[]): string[] {
  const c = doc.compositions[compId], out = new Set<string>();
  const walk = (lid: string) => {
    const l = c?.layers[lid];
    if (!l) return;
    const schema = reg.hasNode(l.type) ? reg.node(l.type).props : {};
    for (const [k, d] of Object.entries(schema)) {
      if (d.type !== 'asset' || (only && !only.includes(k))) continue;
      const v = staticOf(l.props?.[k]);
      if (typeof v === 'string' && doc.assets[v]) out.add(v);
    }
    for (const k of l.children ?? []) walk(k);
  };
  walk(id);
  return [...out];
}

/**
 * A layer kept as a preset of one kind (plan F3): the layer itself, a group and what it holds, its
 * effects, its animations, its text style or its colour, in shares of the composition (so it fits the
 * next film), marked as the person's own, filed in `folder`. The files it names are listed in
 * `files` (their bytes go in its package beside it).
 */
export function presetFrom(kind: PresetKind, doc: TrammeDoc, compId: string, id: string, reg: Registry, meta: { name: string; title: string; folder?: string; licence?: string; author?: string }): PresetType {
  const c = doc.compositions[compId], layer = c?.layers[id];
  if (!layer) throw new Error(`no layer "${id}"`);
  const base: PresetType = { name: meta.name, title: meta.title, kept: true, ...(meta.folder ? { folder: meta.folder } : {}), ...(meta.licence ? { licence: meta.licence } : {}), ...(meta.author ? { author: meta.author } : {}) };
  const files = (ids: string[]) => {
    if (!ids.length) return {};
    const out: NonNullable<PresetType['files']> = {};
    for (const a of ids) { const asset = doc.assets[a]; out[a] = { path: `files/${a}-${(asset.src.split('/').pop() ?? a).replace(/[^\w.-]+/g, '-')}`, type: asset.type, ...(asset.name ? { name: asset.name } : {}), ...(asset.licence ? { licence: asset.licence } : {}) }; }
    return { files: out };
  };
  switch (kind) {
    case 'layer': return { ...presetOfLayer(layer, c, reg, meta.name, meta.title), ...base, ...files(assetsOf(doc, compId, id, reg)) };
    case 'group': {
      if (!layer.children?.length) throw new Error(`"${id}" holds no layers`);
      const layers: Record<string, Layer> = {};
      const walk = (lid: string) => {
        const { clip: _clip, link: _link, ...one } = structuredClone(c.layers[lid]);
        layers[lid] = scaled(one, reg, toShares(c)) as Layer;
        for (const k of c.layers[lid].children ?? []) if (c.layers[k]) walk(k);
      };
      walk(id);
      return { ...base, relative: true, tree: { root: id, layers }, ...files(assetsOf(doc, compId, id, reg)) };
    }
    case 'effects': {
      const effects = (layer.effects ?? []).filter((e) => !String(e.id).startsWith('motion-')).map((e) => ({ type: e.type, ...(e.props ? { props: structuredClone(e.props) as Record<string, unknown> } : {}) }));
      if (!effects.length) throw new Error(`"${id}" has no effects`);
      return { ...base, effects };
    }
    case 'motion': {
      const m = motionOf(layer);
      const motion = (Object.entries(m) as [ 'in' | 'out' | 'loop', NonNullable<(typeof m)['in']>][]).map(([role, x]) => ({ role, kind: x.kind, settings: { ...x.settings } as Record<string, unknown> }));
      if (!motion.length) throw new Error(`"${id}" has no animation`);
      return { ...base, motion };
    }
    case 'text': {
      const text: Record<string, unknown> = {};
      for (const k of TEXT_STYLE_PROPS) if (layer.props?.[k] !== undefined) text[k] = structuredClone(layer.props[k]);
      if (!Object.keys(text).length) throw new Error(`"${id}" has no text style of its own`);
      return { ...base, text, ...files(assetsOf(doc, compId, id, reg, ['font'])) };
    }
    case 'color': {
      const color = colorOf(layer);
      if (!color) throw new Error(`"${id}" has no plain colour`);
      return { ...base, color };
    }
  }
}

/** the layers a group preset adds to a composition of this size: fresh ids (made by `fresh`), the root centred when it has no position */
export function presetTreeOf(p: PresetType, c: { width: number; height: number }, reg: Registry, fresh: (wanted: string) => string): { root: string; layers: Record<string, Layer> } {
  const tree = p.tree!;
  const ids = new Map<string, string>();
  for (const old of Object.keys(tree.layers)) ids.set(old, fresh(old));
  const s = { x: c.width, y: c.height, len: Math.min(c.width, c.height), digits: 2 };
  const layers: Record<string, Layer> = {};
  for (const [old, l] of Object.entries(tree.layers)) {
    const one = (p.relative ? scaled(l, reg, s) : structuredClone(l)) as Layer;
    if (l.children) one.children = l.children.filter((k) => ids.has(k)).map((k) => ids.get(k)!);
    if (one.clip && ids.has(one.clip)) one.clip = ids.get(one.clip); else delete one.clip;
    layers[ids.get(old)!] = one;
  }
  const root = layers[ids.get(tree.root)!];
  const tr = { ...(root.transform ?? {}) } as Record<string, unknown>;
  if (tr.position === undefined) tr.position = [c.width / 2, c.height / 2];
  root.transform = tr as Layer['transform'];
  return { root: ids.get(tree.root)!, layers };
}
