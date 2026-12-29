import { describe, expect, it } from 'vitest';
import { cutPath, inflatePath, offsetPath, roughenPath, simplifyPath, twistPath, zigzagPath, flattenPath, Evaluator, type PathValue } from '../src/index.ts';
import { builtinRegistry as defaultRegistry } from '../../nodes/src/index.ts';

const square: PathValue = { v: [[-50, -50], [50, -50], [50, 50], [-50, 50]], closed: true };
const box = (pv: PathValue) => { const p = flattenPath(pv, 8); const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
const area = (pv: PathValue) => { const p = flattenPath(pv, 8); return Math.abs(p.reduce((a, [x, y], k) => { const [x2, y2] = p[(k + 1) % p.length]; return a + x * y2 - x2 * y; }, 0) / 2); };

describe('path modifiers (plan J6)', () => {
  it('offsets out and in, whichever way the contour winds', () => {
    expect(box(offsetPath(square, 10))).toEqual([-60, -60, 60, 60]);
    expect(box(offsetPath(square, -10))).toEqual([-40, -40, 40, 40]);
    const reversed: PathValue = { v: [...square.v].reverse(), closed: true };
    expect(box(offsetPath(reversed, 10))).toEqual([-60, -60, 60, 60]);
  });
  it('zigzags and waves out and in by their size', () => {
    const z = box(zigzagPath(square, 5, 4, false));
    expect(z[0]).toBeLessThan(-53); expect(z[0]).toBeGreaterThanOrEqual(-55.01);
    const w = zigzagPath(square, 5, 4, true);
    expect(Math.abs(area(w) - area(square))).toBeLessThan(area(square) * 0.05);
  });
  it('twists the corners round the middle, the middle kept', () => {
    const t = twistPath(square, 90);
    const far = flattenPath(t, 8).reduce((m, p) => Math.max(m, Math.hypot(p[0], p[1])), 0);
    expect(far).toBeCloseTo(Math.hypot(50, 50), 0);
    expect(area(t)).toBeLessThan(area(square));
  });
  it('bloats out and puckers in, corners where they were', () => {
    expect(area(inflatePath(square, 0.3))).toBeGreaterThan(area(square));
    expect(area(inflatePath(square, -0.3))).toBeLessThan(area(square));
    expect(flattenPath(inflatePath(square, 0.3), 8)[0]).toEqual([-50, -50]);
  });
  it('simplifies a dense outline to its corners, smoothed', () => {
    const dense: PathValue = { v: Array.from({ length: 40 }, (_, k) => { const s = Math.floor(k / 10), u = (k % 10) / 10; return ([[-50 + 100 * u, -50], [50, -50 + 100 * u], [50 - 100 * u, 50], [-50, 50 - 100 * u]] as [number, number][])[s]; }), closed: true };
    const s = simplifyPath(dense, 1);
    expect(s.v).toHaveLength(4);
    expect(s.o?.[0]).not.toEqual([0, 0]);
  });
  it('roughens within its size, the same for a seed, moving smoothly between seeds', () => {
    const a = roughenPath(square, 4, 10, 3), b = roughenPath(square, 4, 10, 3), c = roughenPath(square, 4, 10, 4);
    expect(a).toEqual(b); expect(a).not.toEqual(c);
    const z = box(a); expect(z[0]).toBeGreaterThanOrEqual(-54.01); expect(z[2]).toBeLessThanOrEqual(54.01);
    const mid = roughenPath(square, 4, 10, 3.5);
    expect(mid.v[3][1]).toBeCloseTo((a.v[3][1] + c.v[3][1]) / 2, 1);
  });
  it('cuts by a line, the normal side kept', () => {
    expect(box(cutPath(square, 0, 10))).toEqual([10, -50, 50, 50]);
    expect(box(cutPath(square, 90, -20))).toEqual([-50, -20, 50, 50]);
    expect(cutPath(square, 0, 80).v).toHaveLength(0);
  });
  it('applies a shape\'s modifiers in order, animated, and draws the shape as its outline', () => {
    const reg = defaultRegistry();
    const doc = { version: '1', assets: {}, compositions: { main: { width: 400, height: 400, fps: 30, duration: 2, order: ['s'], layers: { s: {
      type: 'shape.rect', props: { size: [100, 100], fill: '#fff' },
      effects: [
        { id: 'a', type: 'path.offset', props: { amount: { $k: [{ t: 0, v: 0 }, { t: 1, v: 20 }] } } },
        { id: 'b', type: 'path.cut', props: { angle: 0, position: 0 } },
      ],
    } } } }, root: 'main' } as never;
    const ev = new Evaluator(doc, reg);
    const at = (t: number) => ev.layerAt('s', t, 'main');
    expect(box(at(0).props.$outline as PathValue)).toEqual([0, -50, 50, 50]);
    expect(box(at(1).props.$outline as PathValue)).toEqual([0, -70, 70, 70]);
    // in the other order the cut is offset
    const swapped = { ...doc as any }; swapped.compositions.main.layers.s.effects.reverse();
    expect(box(new Evaluator(swapped, reg).layerAt('s', 1, 'main').props.$outline as PathValue)).toEqual([-20, -70, 70, 70]);
  });
});
