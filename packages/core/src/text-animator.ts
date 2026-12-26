// The text animator (plan I5): the range selector of animation software, in plain data. An animator picks the
// pieces of a text it acts on (letters, words or lines) by a range that slides over them, and moves, scales,
// turns, fades, blurs, tints, spaces or slants each piece as much as the range covers it. A pure function of the
// time and of the pieces, so the preview, the exports and the checks see the same letters.

import { sampleKeyframes } from './props.ts';
import { cubicBezier } from './math.ts';
import type { Keyframe } from './types.ts';

export type AnimatorUnit = 'letter' | 'word' | 'line' | 'item';
export type AnimatorShape = 'square' | 'ramp' | 'triangle' | 'smooth';
export type AnimatorOrder = 'normal' | 'reverse' | 'center' | 'edges' | 'random';

/** what an animator does to a piece it covers fully (half as much when half covered) */
export interface AnimatorValues {
  /** moved by (px) */
  position?: [number, number];
  /** scaled to (1: unchanged) */
  scale?: number;
  /** turned by (deg) */
  rotation?: number;
  /** its opacity (1: unchanged) */
  opacity?: number;
  /** blurred by (px) */
  blur?: number;
  /** tinted to (a CSS colour) */
  color?: string;
  /** space after it (em) */
  tracking?: number;
  /** slanted by (deg) */
  skew?: number;
}

export interface TextAnimator {
  unit?: AnimatorUnit;
  /** the range over the pieces, 0 the first, 1 past the last; `offset` slides it (a number, or keyframes) */
  start?: number;
  end?: number;
  offset?: number | { $k: Keyframe[] };
  /** how the range covers what is in it: square (all or nothing), ramp (0 before it, 1 after, rising across), triangle, smooth (an eased ramp) */
  shape?: AnimatorShape;
  /** which pieces come first: in reading order, reversed, from the centre out, from the edges in, or shuffled by `seed` */
  order?: AnimatorOrder;
  seed?: number;
  /** how much of its values it gives at most (0 to 1) */
  amount?: number;
  /** the range swept across the whole text over a time instead of `offset`: from `at` s after the layer starts, for `duration` s */
  time?: {
    at?: number; duration: number; ease?: 'linear' | 'in' | 'out' | 'inOut';
    /** out: the sweep runs backwards and ends `at` s before the layer ends (an exit), the text at rest until it starts */
    role?: 'in' | 'out';
    /** the sweep starts again every `repeat` s (a loop): at rest between two sweeps */
    repeat?: number;
  };
  /** the text animation it came from (a preset's role and name): another of the same role replaces it */
  preset?: string;
  /** how a piece goes from covered to free once the range leaves it: evenly, easing out, or bouncing like a dropped ball */
  curve?: 'linear' | 'easeOut' | 'bounce';
  /** each piece gets its values times its own number from -1 to 1 (by `seed`), each value its own: a scatter */
  spread?: boolean;
  values: AnimatorValues;
}

/** a piece's state: what every animator did to it, added up */
export interface PieceState { dx: number; dy: number; scale: number; rotation: number; opacity: number; blur: number; color: string | null; colorAmount: number; tracking: number; skew: number }

export const AT_REST: PieceState = { dx: 0, dy: 0, scale: 1, rotation: 0, opacity: 1, blur: 0, color: null, colorAmount: 0, tracking: 0, skew: 0 };

/** a piece's state leaves it as it is */
export const atRest = (s: PieceState) => s.dx === 0 && s.dy === 0 && s.scale === 1 && s.rotation === 0 && s.opacity === 1 && s.blur === 0 && s.colorAmount === 0 && s.tracking === 0 && s.skew === 0;

const EASES = { linear: (x: number) => x, in: cubicBezier(0.42, 0, 1, 1), out: cubicBezier(0, 0, 0.58, 1), inOut: cubicBezier(0.42, 0, 0.58, 1) };

/** a number from 0 to 1 for an integer and a seed, the same on every machine */
function hash(n: number, seed: number): number {
  let x = Math.imul((n | 0) ^ Math.imul(seed | 0, 0x27d4eb2d) ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

/** where each of `n` pieces stands in the animator's order, from 0 to 1 (its middle) */
export function orderOf(n: number, order: AnimatorOrder = 'normal', seed = 1): number[] {
  if (n <= 0) return [];
  const at = (i: number) => (i + 0.5) / n;
  switch (order) {
    case 'reverse': return Array.from({ length: n }, (_, i) => at(n - 1 - i));
    case 'center': return Array.from({ length: n }, (_, i) => Math.abs(at(i) - 0.5) * 2 * (1 - 0.5 / n) + 0.5 / n);
    case 'edges': return Array.from({ length: n }, (_, i) => (1 - Math.abs(at(i) - 0.5) * 2) * (1 - 0.5 / n) + 0.5 / n);
    case 'random': {
      const rank = Array.from({ length: n }, (_, i) => i).sort((a, b) => hash(a, seed) - hash(b, seed) || a - b), out = new Array<number>(n);
      rank.forEach((piece, r) => { out[piece] = at(r); });
      return out;
    }
    default: return Array.from({ length: n }, (_, i) => at(i));
  }
}

/** the animator's offset at a time: its keyframes, its number, or the sweep of its `time` across the text */
export function animatorOffset(a: TextAnimator, t: number, layerIn = 0, layerOut = Infinity): number {
  if (a.time && a.time.duration > 0) {
    const start = a.start ?? 0, end = a.end ?? 1, d = a.time.duration, out = a.time.role === 'out';
    // an exit counts from the layer's end (a layer with no end: never leaves); a loop starts again every `repeat`
    let local = out ? t - (layerOut - (a.time.at ?? 0) - d) : t - layerIn - (a.time.at ?? 0);
    const every = a.time.repeat;
    if (every && every >= d && local > 0) local %= every;
    let q = Math.max(0, Math.min(1, local / d));
    if (out) q = Number.isFinite(layerOut) ? 1 - q : 1;
    const e = EASES[a.time.ease ?? 'inOut'](q);
    // from the range wholly before the first piece to wholly past the last
    return -end + e * (1 - start + end);
  }
  const o = a.offset;
  if (typeof o === 'number') return o;
  if (o && typeof o === 'object' && Array.isArray(o.$k) && o.$k.length) return Number(sampleKeyframes('number', o.$k, t, {})) || 0;
  return 0;
}

/** how much a range covers a piece standing at x (0 to 1) */
export function coverage(x: number, from: number, to: number, shape: AnimatorShape = 'ramp'): number {
  const lo = Math.min(from, to), hi = Math.max(from, to), w = hi - lo;
  switch (shape) {
    case 'square': return x >= lo && x <= hi ? 1 : 0;
    case 'triangle': return w <= 0 || x < lo || x > hi ? 0 : 1 - Math.abs((x - lo) / w - 0.5) * 2;
    case 'smooth': { const q = w <= 0 ? (x >= hi ? 1 : 0) : Math.max(0, Math.min(1, (x - lo) / w)); return q * q * (3 - 2 * q); }
    default: return w <= 0 ? (x >= hi ? 1 : 0) : Math.max(0, Math.min(1, (x - lo) / w));
  }
}

/** a ball dropped and settling: 0 to 1 with three bounces */
export function bounceOut(q: number): number {
  const n = 7.5625, d = 2.75;
  if (q < 1 / d) return n * q * q;
  if (q < 2 / d) return n * (q -= 1.5 / d) * q + 0.75;
  if (q < 2.5 / d) return n * (q -= 2.25 / d) * q + 0.9375;
  return n * (q -= 2.625 / d) * q + 0.984375;
}

const CURVES = { linear: (q: number) => q, easeOut: (q: number) => 1 - Math.pow(1 - q, 3), bounce: bounceOut };

/** how much an animator acts on each of `n` pieces at a time */
export function animatorAmounts(a: TextAnimator, n: number, t: number, layerIn = 0, layerOut = Infinity): number[] {
  const offset = animatorOffset(a, t, layerIn, layerOut), amount = Math.max(0, Math.min(1, a.amount ?? 1));
  const from = (a.start ?? 0) + offset, to = (a.end ?? 1) + offset, curve = CURVES[a.curve ?? 'linear'] ?? CURVES.linear;
  // the curve shapes how a piece is freed: covered 1 is not started, covered 0 is done
  return orderOf(n, a.order, a.seed ?? 1).map((x) => (1 - curve(1 - coverage(x, from, to, a.shape))) * amount);
}

/**
 * Each piece's state at a time: `pieces` counts the pieces of each unit (letters, words, lines) and maps each
 * letter-level piece to its word and line, so an animator by word moves the whole word. Pieces no animator
 * reaches stay AT_REST.
 */
export function animatorStates(animators: TextAnimator[], count: { letter: number; word: number; line: number; item?: number }, of: (i: number) => { word: number; line: number; item?: number }, t: number, layerIn = 0, layerOut = Infinity): PieceState[] {
  const states = Array.from({ length: count.letter }, () => ({ ...AT_REST }));
  for (const a of animators) {
    if (!a || !a.values) continue;
    // an item (a list's paragraph, plan I14) is a line where nothing counts items
    const unit = a.unit === 'item' && count.item === undefined ? 'line' : a.unit ?? 'letter', amounts = animatorAmounts(a, count[unit] ?? 0, t, layerIn, layerOut), v = a.values, seed = a.seed ?? 1;
    for (let i = 0; i < count.letter; i++) {
      const at = unit === 'letter' ? i : of(i)[unit] ?? of(i).line, k = amounts[at] ?? 0;
      if (!(k > 0)) continue;
      const s = states[i];
      // a scatter: each piece's own share of each value, from -1 to 1
      const r = (channel: number) => (a.spread ? hash(at * 7 + channel, seed) * 2 - 1 : 1);
      if (v.position) { s.dx += v.position[0] * k * r(1); s.dy += v.position[1] * k * r(2); }
      if (typeof v.scale === 'number') s.scale *= 1 + (v.scale - 1) * k;
      if (typeof v.rotation === 'number') s.rotation += v.rotation * k * r(3);
      if (typeof v.opacity === 'number') s.opacity *= 1 + (v.opacity - 1) * k;
      if (typeof v.blur === 'number') s.blur += v.blur * k;
      if (typeof v.tracking === 'number') s.tracking += v.tracking * k;
      if (typeof v.skew === 'number') s.skew += v.skew * k;
      if (typeof v.color === 'string') { s.color = v.color; s.colorAmount = Math.max(s.colorAmount, k); }
    }
  }
  return states;
}

/** what is wrong with a list of animators: null when it is one */
export function animatorsIssue(v: unknown): string | null {
  if (v == null) return null;
  if (!Array.isArray(v)) return 'a list of animators expected';
  for (let i = 0; i < v.length; i++) {
    const a = v[i];
    if (!a || typeof a !== 'object') return `animator ${i}: an object expected`;
    if (!a.values || typeof a.values !== 'object') return `animator ${i}: its values are missing`;
    if (a.unit !== undefined && !['letter', 'word', 'line', 'item'].includes(a.unit)) return `animator ${i}: unit is letter, word, line or item`;
    if (a.shape !== undefined && !['square', 'ramp', 'triangle', 'smooth'].includes(a.shape)) return `animator ${i}: shape is square, ramp, triangle or smooth`;
    if (a.order !== undefined && !['normal', 'reverse', 'center', 'edges', 'random'].includes(a.order)) return `animator ${i}: order is normal, reverse, center, edges or random`;
    if (a.curve !== undefined && !['linear', 'easeOut', 'bounce'].includes(a.curve)) return `animator ${i}: curve is linear, easeOut or bounce`;
    if (a.time !== undefined && !(a.time && typeof a.time.duration === 'number' && a.time.duration > 0)) return `animator ${i}: time needs a duration above 0`;
    if (a.time?.role !== undefined && a.time.role !== 'in' && a.time.role !== 'out') return `animator ${i}: time.role is in or out`;
    if (a.time?.repeat !== undefined && !(typeof a.time.repeat === 'number' && a.time.repeat >= a.time.duration)) return `animator ${i}: time.repeat is at least its duration`;
    for (const k of ['start', 'end', 'amount', 'seed'] as const) if (a[k] !== undefined && typeof a[k] !== 'number') return `animator ${i}: ${k} is not a number`;
    for (const [k, x] of Object.entries(a.values as Record<string, unknown>)) {
      if (!['position', 'scale', 'rotation', 'opacity', 'blur', 'color', 'tracking', 'skew'].includes(k)) return `animator ${i}: unknown value "${k}"`;
      if (k === 'position' ? !(Array.isArray(x) && x.length === 2 && x.every((n) => typeof n === 'number')) : k === 'color' ? typeof x !== 'string' : typeof x !== 'number') return `animator ${i}: ${k} has the wrong kind of value`;
    }
  }
  return null;
}
