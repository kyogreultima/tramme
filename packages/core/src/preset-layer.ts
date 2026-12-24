// A preset's layer made for one composition (plan C19): centred when it has no position, and, for a
// relative preset, its shares of the composition turned into pixels, so a light leak sits on the
// picture whatever its size and shape.

import type { Layer } from './types.ts';
import type { PresetType, PropDef, Registry } from './registry.ts';

const round = (x: number) => Math.round(x * 100) / 100;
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

/** a length (a number, a pair, a gradient's centre and radius) as a share of `u` turned into pixels */
function length(v: unknown, u: number): unknown {
  if (typeof v === 'number') return round(v * u);
  if (isNums(v)) return v.map((x) => round(x * u));
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const g = v as Record<string, unknown>;
    if (g.type === 'radial' || g.type === 'linear') {
      const out: Record<string, unknown> = { ...g };
      for (const k of ['center', 'radius', 'from', 'to']) if (k in g) out[k] = length(g[k], u);
      return out;
    }
  }
  return v;
}

/** a node's or an effect's props with their lengths (px, gradients) in pixels */
function lengths(props: Record<string, unknown> | undefined, defs: Record<string, PropDef> | undefined, u: number): Record<string, unknown> | undefined {
  if (!props || !defs) return props;
  const out: Record<string, unknown> = { ...props };
  for (const [k, v] of Object.entries(props)) {
    const d = defs[k];
    if (d && (d.unit === 'px' || d.type === 'paint')) out[k] = eachValue(v, (x) => length(x, u));
  }
  return out;
}

/** the layer a preset adds to a composition of this size: a copy, centred when it has no position, its shares in pixels when relative */
export function presetLayerOf(p: PresetType, c: { width: number; height: number }, reg: Registry): Omit<Layer, 'children'> {
  const layer = structuredClone(p.layer!);
  const tr = { ...(layer.transform ?? {}) } as Record<string, unknown>;
  if (p.relative) {
    const u = Math.min(c.width, c.height);
    if (tr.position !== undefined) {
      const pos = eachValue(tr.position, (v) => (isNums(v) ? [round(v[0] * c.width), round(v[1] * c.height), ...v.slice(2)] : v));
      // a wiggle of the position moves by a share of the picture too
      tr.position = pos && typeof pos === 'object' && Array.isArray((pos as { $mod?: unknown }).$mod)
        ? { ...pos, $mod: ((pos as { $mod: Record<string, unknown>[] }).$mod).map((m) => (typeof m.amp === 'number' || isNums(m.amp) ? { ...m, amp: length(m.amp, u) } : m)) }
        : pos;
    }
    if (reg.hasNode(layer.type)) layer.props = lengths(layer.props, reg.node(layer.type).props, u);
    if (layer.effects) layer.effects = layer.effects.map((e) => (reg.hasEffect(e.type) ? { ...e, props: lengths(e.props, reg.effect(e.type).props, u) } : e));
  }
  if (tr.position === undefined) tr.position = [c.width / 2, c.height / 2];
  layer.transform = tr as Layer['transform'];
  return layer;
}
