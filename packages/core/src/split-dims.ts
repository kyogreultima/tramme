// A point's two axes split apart, or joined again (plan L13), the motion unchanged: keys that share their times and
// curves move over as they are; a stretch whose two axes cannot be one curve (a curved path through space, axes with
// different curves) is written frame by frame.

import { asKeyframed, modsOf, propKind, sampleKeyframes, staticValue, type Tokens } from './props.ts';
import type { EaseSpec, Keyframe, Prop, SplitProp, Vec2 } from './types.ts';

const r6 = (x: number) => Math.round(x * 1e6) / 1e6;
const sameEase = (a: EaseSpec | undefined, b: EaseSpec | undefined) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** frames of a stretch [a, b) that is written frame by frame */
function frames(a: number, b: number, fps: number): number[] {
  const out: number[] = [];
  for (let f = Math.ceil(a * fps - 1e-6); f / fps < b - 1e-9; f++) if (f / fps > a + 1e-9) out.push(r6(f / fps));
  return out;
}

/** a point property split into two number properties, the motion unchanged; null for an expression or a link */
export function splitProp(p: Prop, fps: number, tokens: Tokens = {}): SplitProp | null {
  const mods = modsOf(p), keep = mods ? { $mod: mods } : {};
  const kind = propKind(p);
  if (kind === 'split') return p as SplitProp;
  if (kind === 'static') {
    const v = staticValue(p) as Vec2;
    return Array.isArray(v) ? { $xy: [v[0], v[1]], ...keep } : null;
  }
  if (kind !== 'keyframes' || asKeyframed(p).$expr !== undefined) return null;
  const keys = asKeyframed(p).$k, xs: Keyframe<number>[] = [], ys: Keyframe<number>[] = [];
  const put = (t: number, v: Vec2, ease?: EaseSpec) => { xs.push({ t, v: v[0], ...(ease !== undefined ? { ease } : {}) }); ys.push({ t, v: v[1], ...(ease !== undefined ? { ease } : {}) }); };
  keys.forEach((k, i) => {
    const next = keys[i + 1], v = sampleKeyframes('vec2', keys, k.t, tokens) as Vec2;
    // a curve through space cannot be two curves in time: frame by frame
    const curved = next && (k.bend?.out || next.bend?.in) && k.ease !== 'hold';
    put(k.t, v, curved ? 'linear' : k.ease);
    if (curved) for (const t of frames(k.t, next.t, fps)) put(t, sampleKeyframes('vec2', keys, t, tokens) as Vec2, 'linear');
  });
  return { $xy: [{ $k: xs }, { $k: ys }], ...keep };
}

/** two axes joined into one point property again, the motion unchanged; null when an axis is an expression or a link */
export function joinProp(p: Prop, fps: number, tokens: Tokens = {}): Prop | null {
  if (propKind(p) !== 'split') return p;
  const sp = p as SplitProp, mods = modsOf(p), keep = mods ? { $mod: mods } : {};
  const kinds = sp.$xy.map((a) => propKind(a));
  if (kinds.some((k, i) => (k !== 'static' && k !== 'keyframes') || (k === 'keyframes' && asKeyframed(sp.$xy[i]).$expr !== undefined))) return null;
  const axes = sp.$xy.map((a) => (propKind(a) === 'keyframes' ? asKeyframed(a).$k : null));
  const at = (i: number, t: number) => (axes[i] ? Number(sampleKeyframes('number', axes[i]!, t, tokens)) : Number(staticValue(sp.$xy[i])));
  if (!axes[0] && !axes[1]) return mods ? { $v: [at(0, 0), at(1, 0)], ...keep } as Prop : [at(0, 0), at(1, 0)];
  const times = [...new Set([...(axes[0] ?? []), ...(axes[1] ?? [])].map((k) => r6(k.t)))].sort((a, b) => a - b);
  // the curve of an axis over [a, b]: its key's when that axis has keys at both ends, linear when it does not move
  const curveOf = (i: number, a: number, b: number): EaseSpec | undefined | false => {
    const ks = axes[i];
    if (!ks) return undefined;
    const ka = ks.find((k) => Math.abs(k.t - a) < 1e-6), kb = ks.find((k) => Math.abs(k.t - b) < 1e-6);
    if (ka && kb && ks.indexOf(kb) === ks.indexOf(ka) + 1) return ka.ease;
    const before = ks.filter((k) => k.t <= a + 1e-6), after = ks.filter((k) => k.t >= b - 1e-6);
    // outside its keys, or between two of them with no key at either end: it holds, or it is cut in the middle of a curve
    if (!before.length || !after.length) return undefined;
    return false;
  };
  const out: Keyframe<Vec2>[] = [];
  times.forEach((t, i) => {
    const next = times[i + 1], cx = next === undefined ? undefined : curveOf(0, t, next), cy = next === undefined ? undefined : curveOf(1, t, next);
    const one = next !== undefined && cx !== false && cy !== false && (cx === undefined || cy === undefined || sameEase(cx, cy));
    const ease = next === undefined ? undefined : one ? (cx ?? cy) : 'linear';
    out.push({ t, v: [at(0, t), at(1, t)], ...(ease !== undefined ? { ease } : {}) });
    if (next !== undefined && !one) for (const f of frames(t, next, fps)) out.push({ t: f, v: [at(0, f), at(1, f)], ease: 'linear' });
  });
  return { $k: out, ...keep };
}
