// The exact box of a path (plan B11): its curves' extrema, then its stroke (half width, square caps,
// mitred tips). Checked against 200 paths drawn with a seed, each sampled finely.

import { describe, expect, it } from 'vitest';
import { pathBounds, type PathValue, type Vec2 } from '../src/index.ts';

/** a small deterministic generator */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}
function randomPath(r: () => number): PathValue {
  const n = 2 + Math.floor(r() * 5), at = (): Vec2 => [(r() - 0.5) * 400, (r() - 0.5) * 400], tan = (): Vec2 => (r() < 0.3 ? [0, 0] : [(r() - 0.5) * 300, (r() - 0.5) * 300]);
  const v = Array.from({ length: n }, at), i = Array.from({ length: n }, tan), o = Array.from({ length: n }, tan);
  return { v, i, o, closed: r() < 0.5 };
}
/** points along the path, finely, with the direction it runs */
function samples(pv: PathValue, steps = 400): { p: Vec2; d: Vec2 }[] {
  const n = pv.v.length, out: { p: Vec2; d: Vec2 }[] = [];
  const count = pv.closed ? n : n - 1;
  for (let s = 0; s < count; s++) {
    const b = (s + 1) % n, A = pv.v[s], B = pv.v[b], o = pv.o?.[s] ?? [0, 0], i = pv.i?.[b] ?? [0, 0];
    const P = [A, [A[0] + o[0], A[1] + o[1]], [B[0] + i[0], B[1] + i[1]], B];
    for (let k = 0; k <= steps; k++) {
      const u = k / steps, w = 1 - u;
      const p = [0, 1].map((c) => w * w * w * P[0][c] + 3 * w * w * u * P[1][c] + 3 * w * u * u * P[2][c] + u * u * u * P[3][c]) as Vec2;
      const d = [0, 1].map((c) => 3 * w * w * (P[1][c] - P[0][c]) + 6 * w * u * (P[2][c] - P[1][c]) + 3 * u * u * (P[3][c] - P[2][c])) as Vec2;
      out.push({ p, d });
    }
  }
  return out;
}
const within = (b: { x: number; y: number; w: number; h: number }, [x, y]: Vec2, eps = 1e-6) => x >= b.x - eps && y >= b.y - eps && x <= b.x + b.w + eps && y <= b.y + b.h + eps;

describe('pathBounds', () => {
  it('holds every point of 200 curves, and no more than the points reach', () => {
    const r = rng(7);
    for (let k = 0; k < 200; k++) {
      const pv = randomPath(r), b = pathBounds(pv)!, pts = samples(pv);
      for (const { p } of pts) expect(within(b, p), `path ${k}`).toBe(true);
      // tight: each side touched by a sample (to the sampling's fineness)
      const xs = pts.map((s) => s.p[0]), ys = pts.map((s) => s.p[1]);
      expect(Math.min(...xs) - b.x).toBeLessThan(0.5);
      expect(b.x + b.w - Math.max(...xs)).toBeLessThan(0.5);
      expect(Math.min(...ys) - b.y).toBeLessThan(0.5);
      expect(b.y + b.h - Math.max(...ys)).toBeLessThan(0.5);
    }
  });

  it('keeps the top of an arc, which its points miss', () => {
    const arc: PathValue = { v: [[-100, 0], [100, 0]], o: [[0, -133], [0, 0]], i: [[0, 0], [0, -133]], closed: false };
    expect(pathBounds(arc)!.y).toBeCloseTo(-99.75, 1);
  });

  it('holds the stroke of 200 curves: its edges, its square caps, its mitred tips', () => {
    const r = rng(11);
    for (let k = 0; k < 200; k++) {
      const pv = randomPath(r), width = 2 + r() * 30, b = pathBounds(pv, { width, join: 'miter', cap: 'square' })!;
      for (const { p, d } of samples(pv)) {
        const l = Math.hypot(d[0], d[1]);
        if (l < 1e-9) continue;
        const nx = -d[1] / l, ny = d[0] / l;
        expect(within(b, [p[0] + nx * width / 2, p[1] + ny * width / 2], 1e-3), `path ${k}`).toBe(true);
        expect(within(b, [p[0] - nx * width / 2, p[1] - ny * width / 2], 1e-3), `path ${k}`).toBe(true);
      }
    }
    // a sharp corner: its tip reaches well past half the width
    const v: PathValue = { v: [[-100, 50], [0, -50], [100, 50]], closed: false };
    const tip = pathBounds(v, { width: 20, join: 'miter' })!;
    expect(tip.y).toBeLessThan(-50 - 10 - 3);
    expect(pathBounds(v, { width: 20, join: 'round' })!.y).toBeCloseTo(-60, 5);
  });
});
