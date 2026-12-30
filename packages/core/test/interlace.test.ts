// plan N12.2: an interlaced frame told from a progressive one by its comb.
import { describe, expect, it } from 'vitest';
import { combScore, INTERLACED, type GrayFrame } from '../src/index.ts';

/** a soft square over a soft ground at x0; woven: the even lines from x0, the odd ones from x1 (the second field, later) */
function frame(x0: number, x1 = x0): GrayFrame {
  const w = 160, h = 120, data = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const at = y % 2 ? x1 : x0, inside = x >= at && x < at + 40 && y >= 40 && y < 80;
    data[y * w + x] = 0.3 + 0.1 * Math.sin(x / 9) * Math.cos(y / 11) + (inside ? 0.4 : 0);
  }
  return { width: w, height: h, data };
}

describe('an interlaced picture', () => {
  it('combs where it moves; a progressive one does not', () => {
    expect(combScore(frame(50))).toBeLessThan(0.001);
    expect(combScore(frame(50, 62))).toBeGreaterThan(INTERLACED);
  });
});
