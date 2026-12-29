import { describe, expect, it } from 'vitest';
import { flattenPath, interpolate, matchPaths, withPoints, type PathValue } from '../src/index.ts';

const area = (pv: PathValue) => { const p = flattenPath({ ...pv, contours: undefined }, 12); return Math.abs(p.reduce((a, [x, y], k) => { const [x2, y2] = p[(k + 1) % p.length]; return a + x * y2 - x2 * y; }, 0) / 2); };
const tri: PathValue = { v: [[0, -100], [100, 80], [-100, 80]], closed: true };
const sq: PathValue = { v: [[100, 100], [-100, 100], [-100, -100], [100, -100]], closed: true };

describe('one shape into another (plan J8)', () => {
  it('adds points without changing the shape', () => {
    const t6 = withPoints(tri, 6);
    expect(t6.v).toHaveLength(6);
    expect(area(t6)).toBeCloseTo(area(tri), 0);
  });
  it('matches two outlines of different points, the start and the way round aligned', () => {
    const [a, b] = matchPaths(tri, sq);
    expect(a.v).toHaveLength(4);
    expect(b.v).toHaveLength(4);
    expect(area(b)).toBeCloseTo(area(sq), 0);
    // each point goes to the nearest: the triangle's top to the square's top side
    expect(b.v[0][1]).toBe(-100);
    // the same pair, the same answer (kept)
    expect(matchPaths(tri, sq)).toBe(matchPaths(tri, sq));
  });
  it('interpolates between them, each end its own shape', () => {
    const at0 = interpolate('path', tri, sq, 0) as PathValue, at1 = interpolate('path', tri, sq, 1) as PathValue, half = interpolate('path', tri, sq, 0.5) as PathValue;
    expect(area(at0)).toBeCloseTo(area(tri), 0);
    expect(area(at1)).toBeCloseTo(area(sq), 0);
    expect(half.v).toHaveLength(4);
    expect(area(half)).toBeGreaterThan(area(tri));
  });
  it('leaves paths of as many points as they are', () => {
    const sq2: PathValue = { v: [[50, 50], [-50, 50], [-50, -50], [50, -50]], closed: true };
    expect(matchPaths(sq, sq2)).toEqual([sq, sq2]);
  });
  it('pairs contours by nearness, one without a pair growing from the middle of its nearest', () => {
    const two: PathValue = { ...sq, contours: [{ v: [[300, 0], [400, 0], [350, 80]], closed: true }] };
    const [a, b] = matchPaths(tri, two);
    expect(a.contours).toHaveLength(1);
    expect(b.contours).toHaveLength(1);
    // the triangle went to the square, near it; the far part grows from the triangle's middle
    expect(new Set(a.contours![0].v.map((p) => p.join()))).toHaveProperty('size', 1);
    expect(b.contours![0].v[0]).toEqual([300, 0]);
  });
});
