// The small animated example of a property or an effect (plan S9.3): a film of two seconds where a sample layer shows
// the property going from its default to another value and back (or an effect's main setting rising and falling),
// drawn small on hover. A property that holds a file, a text, a code or a list, or one that cannot be animated, has
// no example: its sentence stands alone.

import { validate, type EffectType, type PropDef, type Registry, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import type { HelpOwner } from './prop-help.ts';

/** the example's frame, drawn at an eighth of its size, and its length */
export const EXAMPLE_W = 1920, EXAMPLE_H = 1080, EXAMPLE_SECONDS = 2;
const EASE: [number, number, number, number] = [0.45, 0, 0.55, 1];
const ACCENT = '#2EC4B6', OTHER = '#FF9F1C';

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isVec = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && v.every(isNum);

/** the value a property goes to in its example: far enough from its default to be seen, within its range */
export function otherValue(def: PropDef, from: unknown): unknown {
  switch (def.type) {
    case 'number': {
      const a = isNum(from) ? from : 0, lo = def.min ?? -Infinity, hi = def.max ?? Infinity;
      const span = Number.isFinite(hi) && Number.isFinite(lo) ? hi - lo : Math.max(Math.abs(a), def.unit === 'deg' ? 90 : def.unit === 'px' ? 120 : 1);
      const up = a + span * 0.6;
      return +Math.min(hi, Math.max(lo, up <= hi ? up : a - span * 0.6)).toFixed(4);
    }
    case 'vec2': {
      const [x, y] = isVec(from) ? from : [0, 0];
      return x === 0 && y === 0 ? [160, 90] : [Math.round(x * 1.6), Math.round(y * 1.6)];
    }
    case 'color': case 'paint': return typeof from === 'string' && from.toUpperCase() === OTHER ? ACCENT : OTHER;
    case 'bool': return !from;
    case 'enum': return def.options?.find((o) => o !== from);
    default: return undefined;
  }
}

/** a property's keys in its example: there and back, eased, or held for a choice that does not blend */
function keys(def: PropDef, a: unknown, b: unknown) {
  const held = def.type === 'bool' || def.type === 'enum';
  return { $k: held
    ? [{ t: 0, v: a, ease: 'hold' }, { t: 0.7, v: b, ease: 'hold' }, { t: 1.4, v: a, ease: 'hold' }]
    : [{ t: 0, v: a, ease: EASE }, { t: 1, v: b, ease: EASE }, { t: EXAMPLE_SECONDS, v: a }] };
}

/** whether a property can show in an example */
const shown = (def: PropDef) => def.animatable !== false && ['number', 'vec2', 'color', 'paint', 'bool', 'enum'].includes(def.type);

/** the sample a property of the transform, or an effect, is shown on: a rounded square in a gradient, with a word on it */
function sample(): Record<string, unknown> {
  return {
    type: 'shape.rect', name: 'Sample', in: 0, out: EXAMPLE_SECONDS, transform: { position: [EXAMPLE_W / 2, EXAMPLE_H / 2] },
    props: { size: [900, 560], radius: 80, fill: { type: 'linear', from: [-450, -280], to: [450, 280], stops: [[0, ACCENT], [1, OTHER]] } },
  };
}

function film(): TrammeDoc {
  const { doc } = newProject({ name: 'Example', width: EXAMPLE_W, height: EXAMPLE_H, fps: 30, duration: EXAMPLE_SECONDS });
  doc.compositions[doc.root].background = '#15171C';
  return doc;
}

/** a valid example, or none */
const checked = (doc: TrammeDoc, reg: Registry) => (validate(doc, reg).length ? null : doc);

/** the example of a property of a kind of layer, an effect or the transform; null when it has none */
export function propExample(reg: Registry, owner: HelpOwner, name: string, def: PropDef): TrammeDoc | null {
  if (!shown(def)) return null;
  const doc = film(), c = doc.compositions[doc.root];
  try {
    if (owner.kind === 'transform') {
      const layer = sample() as { transform: Record<string, unknown> };
      const a = layer.transform[name] ?? def.default, b = otherValue(def, a);
      if (b === undefined) return null;
      layer.transform[name] = keys(def, a, b);
      c.layers.sample = layer as never;
    } else if (owner.kind === 'node') {
      const node = reg.node(owner.type);
      const props = Object.fromEntries(Object.entries(node.props).filter(([, d]) => d.default !== undefined && d.default !== null).map(([k, d]) => [k, d.default]));
      const a = props[name] ?? def.default, b = otherValue(def, a);
      if (b === undefined) return null;
      props[name] = keys(def, a, b);
      c.layers.sample = { type: owner.type, name: 'Sample', in: 0, out: EXAMPLE_SECONDS, transform: { position: [EXAMPLE_W / 2, EXAMPLE_H / 2] }, props } as never;
    } else {
      const fx = reg.effect(owner.type);
      const a = def.default, b = otherValue(def, a);
      if (b === undefined) return null;
      const effect = { id: 'example', type: owner.type, props: { [name]: keys(def, a, b) } };
      c.layers.sample = (fx.stage === 'finish' ? sample() : { ...sample(), effects: [effect] }) as never;
      if (fx.stage === 'finish') c.effects = [effect] as never;
    }
  } catch { return null; }
  c.order = ['sample'];
  return checked(doc, reg);
}

/** an effect's example: its first setting that can show, rising and falling */
export function effectExample(reg: Registry, type: string): TrammeDoc | null {
  let fx: EffectType;
  try { fx = reg.effect(type); } catch { return null; }
  const first = Object.entries(fx.props).find(([, d]) => !d.hidden && d.type === 'number' && shown(d)) ?? Object.entries(fx.props).find(([, d]) => !d.hidden && shown(d));
  if (!first) {
    // an effect with no setting to move: the effect on the sample, as it is
    const doc = film(), c = doc.compositions[doc.root], effect = { id: 'example', type, props: {} };
    c.layers.sample = (fx.stage === 'finish' ? sample() : { ...sample(), effects: [effect] }) as never;
    if (fx.stage === 'finish') c.effects = [effect] as never;
    c.order = ['sample'];
    return checked(doc, reg);
  }
  return propExample(reg, { kind: 'effect', type }, first[0], first[1]);
}
