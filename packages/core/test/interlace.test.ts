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

describe('black bars', () => {
  // a picture of a film in 2.39:1 inside 16:9, with bars on its sides too (a 4:3 window)
  const film = (seed: number): GrayFrame => {
    const w = 160, h = 90, data = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const inside = y >= 11 && y < 79 && x >= 20 && x < 140;
      data[y * w + x] = inside ? 0.2 + 0.6 * Math.abs(Math.sin(x * 0.3 + y * 0.2 + seed)) : 0.02;
    }
    return { width: w, height: h, data };
  };

  it('finds the bars dark in every picture, and none in a picture that has none', async () => {
    const { blackBars } = await import('../src/index.ts');
    const b = blackBars([film(0), film(1), film(2)]);
    expect(b.top).toBeCloseTo(11 / 90, 3); expect(b.bottom).toBeCloseTo(11 / 90, 3);
    expect(b.left).toBeCloseTo(20 / 160, 3); expect(b.right).toBeCloseTo(20 / 160, 3);
    const full = { width: 160, height: 90, data: new Float32Array(160 * 90).fill(0.5) };
    expect(blackBars([full])).toEqual({ top: 0, bottom: 0, left: 0, right: 0 });
  });
});
