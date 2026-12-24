// A preset's layer made for one composition (plan C19): centred when it has no position, and, for a
// relative preset, its shares of the composition turned into pixels, so a light leak sits on the
// picture whatever its size and shape. And the reverse (plan C23): a layer kept as a relative preset.

import type { Layer } from './types.ts';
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
    if (g.type === 'radial' || g.type === 'linear') {
      const out: Record<string, unknown> = { ...g };
      for (const k of ['center', 'radius', 'from', 'to']) if (k in g) out[k] = length(g[k], s);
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
      ? { ...pos, $mod: ((pos as { $mod: Record<string, unknown>[] }).$mod).map((m) => (typeof m.amp === 'number' || isNums(m.amp) ? { ...m, amp: length(m.amp, s) } : m)) }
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
