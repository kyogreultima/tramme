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
