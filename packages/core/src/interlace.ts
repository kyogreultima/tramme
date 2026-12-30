// Interlaced video (plan N12.2): a frame woven of two fields filmed a moment apart shows, where something moves,
// lines that zigzag (a comb). How much of a picture combs, measured on its brightness: a line brighter (or darker)
// than both lines around it, by more than a small step, while the lines around it agree with each other.

import type { GrayFrame } from './track.ts';

/** the share of a picture's pixels that comb, 0..1 */
export function combScore(f: GrayFrame, step = 0.04): number {
  const { width: w, height: h, data: d } = f;
  if (h < 3) return 0;
  let combs = 0, looked = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 0; x < w; x++) {
    const a = d[(y - 1) * w + x], b = d[y * w + x], c = d[(y + 1) * w + x];
    looked++;
    if ((b - a) * (b - c) > step * step && Math.abs(a - c) < Math.min(Math.abs(b - a), Math.abs(b - c))) combs++;
  }
  return looked ? combs / looked : 0;
}

/** a picture that combs enough to be taken for interlaced: more than 2 % of it */
export const INTERLACED = 0.02;

/** the black bars of a picture, as shares of its height (top, bottom) and width (left, right) */
export interface Bars { top: number; bottom: number; left: number; right: number }

/**
 * The black bars of a film (plan N16.4), read on several of its pictures: the rows at the top and the bottom, and the
 * columns at the sides, that stay darker than `dark` in every one of them. A bar under 1 % is no bar.
 */
export function blackBars(frames: GrayFrame[], dark = 0.08): Bars {
  if (!frames.length) return { top: 0, bottom: 0, left: 0, right: 0 };
  const { width: w, height: h } = frames[0];
  const rowMax = new Float32Array(h), colMax = new Float32Array(w);
  for (const f of frames) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = f.data[y * w + x];
    if (v > rowMax[y]) rowMax[y] = v;
    if (v > colMax[x]) colMax[x] = v;
  }
  const run = (m: Float32Array, from: number, step: number) => { let n = 0; for (let i = from; i >= 0 && i < m.length && m[i] < dark; i += step) n++; return n; };
  const share = (n: number, of: number) => (n / of >= 0.01 && n < of / 2 ? +(n / of).toFixed(4) : 0);
  return { top: share(run(rowMax, 0, 1), h), bottom: share(run(rowMax, h - 1, -1), h), left: share(run(colMax, 0, 1), w), right: share(run(colMax, w - 1, -1), w) };
}
