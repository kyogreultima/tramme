// The curves of a segment beyond a cubic Bézier (plan L1): a spring that settles with a bounce, steps, and a curve
// given by its points (like CSS linear()); and the named presets (back, anticipate, expo, circ, bounce, elastic, each
// in, out and both). Pure: the same curve gives the same numbers in the editor, the renderer and every export.

import type { Bezier, EaseSpec } from './types.ts';
/** a segment's progress, 0 to 1, to its eased share (the same shape as math.ts's; kept here so the format's types need no drawing code) */
type EaseFn = (t: number) => number;

/** a spring from 0 to 1: `bounce` 0 settles without overshoot, towards 1 rings longer; `duration`: the share of the segment it takes to settle (default all of it) */
export interface SpringEase { spring: { bounce: number; duration?: number } }
/** n equal steps; `jump` as CSS steps(): where the jumps fall ('end' by default) */
export interface StepsEase { steps: number; jump?: 'start' | 'end' | 'both' | 'none' }
/** a curve by its points, evenly spaced from the start to the end of the segment (CSS linear() without positions) */
export interface PointsEase { points: number[] }
export type ShapedEase = SpringEase | StepsEase | PointsEase;

export const isShapedEase = (e: unknown): e is ShapedEase => !!e && typeof e === 'object' && !Array.isArray(e);

/** the ease function of a spring: its overshoot rings down within the share of the segment given, and it ends at 1 exactly */
export function springFn(bounce: number, duration = 1): EaseFn {
  const b = Math.min(0.95, Math.max(0, bounce)), T = Math.min(1, Math.max(0.05, duration));
  const zeta = 1 - b;
  // settled to a thousandth at T: the envelope e^(-ζ ω t) reaches 0.001
  const w = Math.log(1000) / (Math.max(zeta, 0.05) * T);
  const raw = (t: number): number => {
    if (zeta >= 1) return 1 - (1 + w * t) * Math.exp(-w * t);
    const wd = w * Math.sqrt(1 - zeta * zeta);
    return 1 - Math.exp(-zeta * w * t) * (Math.cos(wd * t) + ((zeta * w) / wd) * Math.sin(wd * t));
  };
  const end = raw(1);
  return (t) => (t <= 0 ? 0 : t >= 1 ? 1 : raw(t) + (1 - end) * t);
}

/** the ease function of CSS steps(n, jump) */
export function stepsFn(n: number, jump: StepsEase['jump'] = 'end'): EaseFn {
  const k = Math.max(1, Math.round(n));
  const levels = jump === 'both' ? k + 1 : jump === 'none' ? Math.max(1, k - 1) : k;
  return (t) => {
    if (t >= 1) return 1;
    if (t <= 0) return jump === 'start' || jump === 'both' ? 1 / levels : 0;
    let s = Math.floor(t * k);
    if (jump === 'start' || jump === 'both') s += 1;
    return Math.min(1, s / levels);
  };
}

/** the ease function of evenly spaced points, straight between them */
export function pointsFn(points: readonly number[]): EaseFn {
  const p = points.length >= 2 ? points : [0, 1], last = p.length - 1;
  return (t) => {
    if (t <= 0) return p[0];
    if (t >= 1) return p[last];
    const x = t * last, i = Math.floor(x);
    return p[i] + (p[i + 1] - p[i]) * (x - i);
  };
}

/** the function of a shaped ease, or null when the shape is not one this version knows */
export function shapedFn(e: ShapedEase): EaseFn | null {
  if ('spring' in e) return springFn(e.spring.bounce, e.spring.duration);
  if ('steps' in e) return stepsFn(e.steps, e.jump);
  if ('points' in e) return pointsFn(e.points);
  return null;
}

/** what is wrong with a shaped ease; null when it is one; `later` when it is a shape of a later version */
export function shapedIssue(e: Record<string, unknown>): { message: string; later?: boolean } | null {
  const keys = Object.keys(e);
  const num = (x: unknown) => typeof x === 'number' && Number.isFinite(x);
  if ('spring' in e) {
    const s = e.spring as Record<string, unknown> | undefined;
    if (keys.length !== 1 || !s || typeof s !== 'object' || !num(s.bounce) || (s.duration !== undefined && !num(s.duration)) || Object.keys(s).some((k) => k !== 'bounce' && k !== 'duration')) return { message: 'spring: { bounce: 0..1, duration?: 0..1 } expected' };
    return (s.bounce as number) < 0 || (s.bounce as number) > 1 || (s.duration !== undefined && ((s.duration as number) <= 0 || (s.duration as number) > 1)) ? { message: 'spring: bounce between 0 and 1, duration above 0 and at most 1' } : null;
  }
  if ('steps' in e) {
    if (keys.some((k) => k !== 'steps' && k !== 'jump') || !Number.isInteger(e.steps) || (e.steps as number) < 1) return { message: 'steps: { steps: a whole number from 1, jump? } expected' };
    return e.jump === undefined || ['start', 'end', 'both', 'none'].includes(e.jump as string) ? null : { message: "steps: jump is 'start', 'end', 'both' or 'none'" };
  }
  if ('points' in e) {
    return keys.length === 1 && Array.isArray(e.points) && e.points.length >= 2 && e.points.length <= 256 && e.points.every(num) ? null : { message: 'points: 2 to 256 numbers expected' };
  }
  return { message: `a curve of a later version of Tramme (${keys.join(', ') || 'empty'}): update Tramme to read it`, later: true };
}

// ── named presets ────────────────────────────────────────────
const sample = (f: (t: number) => number, n = 48) => Array.from({ length: n + 1 }, (_, i) => Math.round(f(i / n) * 10000) / 10000);
const outOf = (f: (t: number) => number) => (t: number) => 1 - f(1 - t);
const bothOf = (f: (t: number) => number) => (t: number) => (t < 0.5 ? f(2 * t) / 2 : 1 - f(2 - 2 * t) / 2);

/** a ball dropped (easings.net's bounce out) */
function bounceOut(t: number): number {
  const n = 7.5625, d = 2.75;
  if (t < 1 / d) return n * t * t;
  if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
  if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
  return n * (t -= 2.625 / d) * t + 0.984375;
}
/** a spring let go (easings.net's elastic out) */
const elasticOut = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1);
/** a step back before going (Android's anticipate, tension 2) */
const anticipateIn = (t: number) => t * t * (3 * t - 2);

export type EaseFamily = 'back' | 'anticipate' | 'expo' | 'circ' | 'bounce' | 'elastic';
export type EaseWay = 'in' | 'out' | 'inOut';

/** the named curves, by family and way: Béziers where one draws them, points where none can */
export const EASE_PRESETS: Record<EaseFamily, Record<EaseWay, EaseSpec>> = {
  back: { in: [0.36, 0, 0.66, -0.56] as Bezier, out: [0.34, 1.56, 0.64, 1] as Bezier, inOut: [0.68, -0.6, 0.32, 1.6] as Bezier },
  expo: { in: [0.7, 0, 0.84, 0] as Bezier, out: [0.16, 1, 0.3, 1] as Bezier, inOut: [0.87, 0, 0.13, 1] as Bezier },
  circ: { in: [0.55, 0, 1, 0.45] as Bezier, out: [0, 0.55, 0.45, 1] as Bezier, inOut: [0.85, 0, 0.15, 1] as Bezier },
  anticipate: { in: { points: sample(anticipateIn) }, out: { points: sample(outOf(anticipateIn)) }, inOut: { points: sample(bothOf(anticipateIn)) } },
  bounce: { in: { points: sample(outOf(bounceOut), 96) }, out: { points: sample(bounceOut, 96) }, inOut: { points: sample(bothOf(outOf(bounceOut)), 96) } },
  elastic: { in: { points: sample(outOf(elasticOut), 96) }, out: { points: sample(elasticOut, 96) }, inOut: { points: sample(bothOf(outOf(elasticOut)), 96) } },
};

/** a curve's values at n + 1 evenly spaced points from 0 to 1 (what an export without such curves writes, and what the editor draws) */
export function easeSamples(f: EaseFn | 'hold', n = 32): number[] {
  return Array.from({ length: n + 1 }, (_, i) => (f === 'hold' ? (i === n ? 1 : 0) : f(i / n)));
}
