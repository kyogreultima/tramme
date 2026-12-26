// What the curve editor shows and how keys snap (plan L2): a property's speed over time, a time snapped to the markers
// or the frames, the span the view frames, a handle as a length and an angle, and the keys moved, stretched and scaled
// by the box around them.

import type { Bezier, Keyframe } from '@tramme/core';

/** the speed of a property at evenly spaced times, units a second: a point's speed along its path for a position */
export function speedSeries(value: (t: number) => number | number[], ta: number, tb: number, n: number): { t: number; v: number }[] {
  const h = Math.max(1e-4, (tb - ta) / (n * 4));
  const dist = (a: number | number[], b: number | number[]) => (Array.isArray(a) && Array.isArray(b) ? Math.hypot(...a.map((x, i) => x - (b[i] ?? 0))) : Math.abs(Number(a) - Number(b)));
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = ta + ((tb - ta) * i) / n;
    return { t, v: dist(value(t + h), value(t - h)) / (2 * h) };
  });
}

/** a time dragged: on a marker when it is within `px` of one, else on the nearest frame */
export function snapTime(t: number, fps: number, markers: readonly number[], pxPerSecond: number, px = 6): number {
  let best: number | null = null;
  for (const m of markers) if (Math.abs(m - t) * pxPerSecond <= px && (best === null || Math.abs(m - t) < Math.abs(best - t))) best = m;
  return best ?? Math.round(t * fps) / fps;
}

/** the span that frames some times, with a margin; a single time gets a second around it */
export function frameTimes(times: readonly number[], duration: number): [number, number] | null {
  if (!times.length) return null;
  let a = Math.min(...times), b = Math.max(...times);
  if (b - a < 0.2) { a -= 0.5; b += 0.5; }
  const pad = (b - a) * 0.1;
  return [Math.max(0, a - pad), Math.min(duration, b + pad)];
}

// ── a handle as a length and an angle (L2.2) ────────────────
/**
 * A segment's handles as a length (its influence: the share of the segment's time it reaches, in %) and an angle
 * (degrees, measured on the curve drawn in a unit square, up is positive), the first from its key, the second back from
 * the next key.
 */
export function handlesOf(bz: Bezier): { length: number; angle: number }[] {
  const h = (dx: number, dy: number) => ({ length: Math.round(Math.abs(dx) * 1000) / 10, angle: Math.round((Math.atan2(dy, Math.abs(dx) || 1e-9) * 180) / Math.PI * 10) / 10 });
  return [h(bz[0], bz[1]), h(1 - bz[2], 1 - bz[3])];
}

/** a handle set by its length (%) and angle (degrees): the segment's curve with that handle changed */
export function withHandle(bz: Bezier, which: 0 | 1, length: number, angle: number): Bezier {
  const x = Math.min(1, Math.max(0, length / 100)), y = x * Math.tan((Math.max(-89, Math.min(89, angle)) * Math.PI) / 180);
  const r = (q: number) => Math.round(q * 1000) / 1000;
  return which === 0 ? [r(x), r(y), bz[2], bz[3]] : [bz[0], bz[1], r(1 - x), r(1 - y)];
}

// ── the box around chosen keys (L2.3) ───────────────────────
export interface KeyAt { t: number; v: number }
/** the box the chosen keys make: their times and values */
export const keysBox = (keys: readonly KeyAt[]) => ({ t0: Math.min(...keys.map((k) => k.t)), t1: Math.max(...keys.map((k) => k.t)), v0: Math.min(...keys.map((k) => k.v)), v1: Math.max(...keys.map((k) => k.v)) });

/** keys moved by the box: shifted by dt and dv, their times stretched by `stretch` about `tAt`, their values scaled by `amplify` about `vAt` */
export function boxedKeys(keys: readonly KeyAt[], o: { dt?: number; dv?: number; stretch?: number; tAt?: number; amplify?: number; vAt?: number }): KeyAt[] {
  const s = o.stretch ?? 1, a = o.amplify ?? 1, tAt = o.tAt ?? 0, vAt = o.vAt ?? 0;
  return keys.map((k) => ({ t: Math.max(0, tAt + (k.t - tAt) * s + (o.dt ?? 0)), v: vAt + (k.v - vAt) * a + (o.dv ?? 0) }));
}

// ── smoothing and simplifying (L2.4) ────────────────────────
/** the smooth curve every chosen key gets: an ease that leaves and arrives flat, so the segments meet without a corner */
export const SMOOTH: Bezier = [0.33, 0, 0.67, 1];

/**
 * Smooth curves for keys in a row (a Catmull-Rom's speeds): each key's speed the mean of the segments around it, flat at
 * the first and last key and where the motion turns back, each segment's Bézier made to leave and arrive at those
 * speeds. `values`: a number's values, or a point's distances along its path (each segment then going forward).
 */
export function smoothEases(times: readonly number[], values: readonly number[]): Bezier[] {
  const n = times.length, d = (i: number) => values[i + 1] - values[i], dur = (i: number) => times[i + 1] - times[i];
  const speedAt = (k: number) => {
    if (k === 0 || k === n - 1) return 0;
    const a = d(k - 1) / dur(k - 1), b = d(k) / dur(k);
    return a * b <= 0 ? 0 : (a + b) / 2;
  };
  const r = (q: number) => Math.round(q * 1000) / 1000;
  return Array.from({ length: Math.max(0, n - 1) }, (_, i) => {
    if (Math.abs(d(i)) < 1e-9) return SMOOTH;
    const k = dur(i) / d(i);
    return [1 / 3, speedAt(i) * k / 3, 2 / 3, 1 - (speedAt(i + 1) * k) / 3].map(r) as Bezier;
  });
}

/**
 * The keys a curve can do without: each inner key the curve without it gives back within `tolerance` (`gap` measures
 * how far the trial keys are from the original at a time), removed one at a time so the curve stays within it everywhere.
 */
export function simplifyKeys<T>(keys: Keyframe<T>[], gap: (trial: Keyframe<T>[], t: number) => number, tolerance: number): Keyframe<T>[] {
  let out = [...keys];
  let changed = true;
  while (changed && out.length > 2) {
    changed = false;
    for (let i = 1; i < out.length - 1; i++) {
      const trial = out.filter((_, j) => j !== i), a = out[i - 1].t, b = out[i + 1].t;
      let ok = true;
      for (let s = 0; s <= 16 && ok; s++) if (gap(trial, a + ((b - a) * s) / 16) > tolerance) ok = false;
      if (ok) { out = trial; changed = true; break; }
    }
  }
  return out;
}

/** a curve copied from one property, laid on another: its times from `at`, its values carried from its own range to the target's (kept as they are where either has none) */
export function carriedCurve<T>(keys: Keyframe<T>[], at: number, from: [number[], number[]], to: [number[], number[]] | null): Keyframe<T>[] {
  const t0 = keys[0]?.t ?? 0;
  const map = (v: unknown): unknown => {
    if (!to) return v;
    const one = (x: number, i: number) => { const a = from[0][i], b = from[1][i], c = to[0][i], e = to[1][i]; return b - a > 1e-9 && e - c > 1e-9 ? +(c + ((x - a) / (b - a)) * (e - c)).toFixed(4) : x; };
    return Array.isArray(v) ? v.map((x, i) => one(Number(x), i)) : one(Number(v), 0);
  };
  return keys.map((k) => ({ ...k, t: +(at + k.t - t0).toFixed(5), v: map(k.v) as T }));
}

/** the least and greatest of some keys' values, per component */
export function valueRange(values: readonly unknown[]): [number[], number[]] {
  const rows = values.map((v) => (Array.isArray(v) ? v.map(Number) : [Number(v)]));
  const dims = rows[0]?.length ?? 1;
  return [Array.from({ length: dims }, (_, i) => Math.min(...rows.map((r) => r[i]))), Array.from({ length: dims }, (_, i) => Math.max(...rows.map((r) => r[i])))];
}
