import { describe, expect, it } from 'vitest';
import { outlines, traceColours } from '../src/vectorize.ts';

/** a picture of w × h whose pixel colour `at` gives, as RGBA bytes */
const picture = (w: number, h: number, at: (x: number, y: number) => number[]) => {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set([...at(x, y), 255].slice(0, 4), (y * w + x) * 4);
  return px;
};
const area = (v: number[][]) => v.reduce((s, q, k) => { const n = v[(k + 1) % v.length]; return s + q[0] * n[1] - n[0] * q[1]; }, 0) / 2;

describe('an image into shapes (plan J13)', () => {
  it('follows a set of pixels round, clockwise, its holes the other way', () => {
    const ring = (x: number, y: number) => x >= 2 && x < 8 && y >= 2 && y < 8 && !(x >= 4 && x < 6 && y >= 4 && y < 6);
    const loops = outlines(ring, 10, 10);
    expect(loops).toHaveLength(2);
    const [a, b] = loops.map(area).sort((p, q) => Math.abs(q) - Math.abs(p));
    expect(a).toBeGreaterThan(0); // clockwise on screen, y down
    expect(b).toBeLessThan(0);
    expect(Math.abs(a)).toBeCloseTo(35.5, 5); // the outer square, each corner cut by an eighth of a pixel (the edges' middles)
  });
  it('keeps pixels that touch by a corner apart', () => {
    expect(outlines((x, y) => (x === 0 && y === 0) || (x === 1 && y === 1), 2, 2)).toHaveLength(2);
  });
  it('traces a flat logo by its colours, the largest first, with its holes', () => {
    // white, a red square with a white hole, a blue disc
    const px = picture(80, 60, (x, y) => (Math.hypot(x - 60, y - 30) < 12 ? [0, 0, 255] : x >= 8 && x < 40 && y >= 14 && y < 46 && !(x >= 18 && x < 30 && y >= 24 && y < 36) ? [255, 0, 0] : [255, 255, 255]));
    const t = traceColours(px, 80, 60, { colours: 3, detail: 0.7 });
    expect(t.map((c) => c.color)).toEqual(['#FFFFFF', '#FF0000', '#0000FF']);
    const red = t[1];
    expect(red.path.contours).toHaveLength(1);
    expect(Math.sign(area(red.path.v))).toBe(-Math.sign(area(red.path.contours![0].v)));
    // the red square's box where it is: it grows only under the blue drawn over it
    const xs = red.path.v.map((q) => q[0]), ys = red.path.v.map((q) => q[1]);
    expect(Math.min(...xs)).toBeCloseTo(8, 0);
    expect(Math.max(...xs)).toBeCloseTo(40, 0);
    expect(Math.min(...ys)).toBeCloseTo(14, 0);
    expect(Math.max(...ys)).toBeCloseTo(46, 0);
    expect(t[0].share + t[1].share + t[2].share).toBeCloseTo(1, 5);
  });
  it('leaves specks out at low detail, keeps them at high detail', () => {
    const px = picture(100, 100, (x, y) => (x >= 50 && x < 53 && y >= 50 && y < 53 ? [0, 0, 0] : [255, 255, 255])); // a speck of 3 × 3
    expect(traceColours(px, 100, 100, { colours: 2, detail: 0 })).toHaveLength(1);
    expect(traceColours(px, 100, 100, { colours: 2, detail: 1 })).toHaveLength(2);
  });
});
