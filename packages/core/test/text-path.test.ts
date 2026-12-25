import { describe, expect, it } from 'vitest';
import { arcPath, circlePath, pathLength, pathPointAt, placeOnPath, reversePath, textPathOf } from '../src/index.ts';

describe('text on a path (plan I6)', () => {
  it('draws a circle and an arc, their middle at the top', () => {
    const c = circlePath(100);
    expect(pathLength(c, 64)).toBeCloseTo(2 * Math.PI * 100, -0.5);
    const top = pathPointAt(c, pathLength(c) / 2);
    expect(top.p[0]).toBeCloseTo(0, 0); expect(top.p[1]).toBeCloseTo(-100, 0);
    // running left to right at the top
    expect(Math.abs(top.angle)).toBeLessThan(0.05);
    const a = arcPath(100, 90);
    expect(pathLength(a)).toBeCloseTo((Math.PI / 2) * 100, 0);
    const mid = pathPointAt(a, pathLength(a) / 2);
    expect(mid.p[1]).toBeCloseTo(-100, 0);
    expect(a.v[0][0]).toBeLessThan(0);
    // reversed: the top runs right to left
    expect(Math.abs(Math.abs(pathPointAt(reversePath(c), pathLength(c) / 2).angle) - Math.PI)).toBeLessThan(0.05);
  });
  it('places each piece by its middle, centred where the offset says, or spread over the path', () => {
    const c = circlePath(100), L = pathLength(c);
    const pieces = [{ at: 0, w: 20 }, { at: 20, w: 20 }, { at: 40, w: 20 }];
    const centred = placeOnPath(pieces, 60, c, { offset: 0.5, align: 'center', orient: 'along', fit: false });
    expect(centred[1].x).toBeCloseTo(0, 0);
    expect(centred[1].y).toBeCloseTo(-100, 0);
    expect(centred[0].x).toBeLessThan(0);
    const upright = placeOnPath(pieces, 60, c, { offset: 0.5, align: 'center', orient: 'upright', fit: false });
    expect(upright.every((x) => x.angle === 0)).toBe(true);
    // spread round a circle: three pieces a third of the way apart
    const spread = placeOnPath(pieces, 60, c, { offset: 0, align: 'left', orient: 'along', fit: true });
    const d = (i: number, j: number) => Math.hypot(spread[i].x - spread[j].x, spread[i].y - spread[j].y);
    expect(d(0, 1)).toBeCloseTo(d(1, 2), 0);
    expect(d(0, 1)).toBeCloseTo(Math.sqrt(3) * 100, -1);
    // past the end of a circle: round again
    const later = placeOnPath(pieces, 60, c, { offset: 1.5, align: 'center', orient: 'along', fit: false });
    expect(later[1].y).toBeCloseTo(-100, 0);
    expect(L).toBeGreaterThan(0);
  });
  it('takes a path layer where it sits, and turns it over inside', () => {
    const host = { layerId: 't', layer: (id: string) => id === 'p'
      ? { props: { path: { v: [[0, 0], [200, 0]] } }, transform: { anchor: [0, 0], position: [100, 50], scale: [1, 1], rotation: 0, opacity: 1 }, in: 0, out: 1 }
      : { props: {}, transform: { anchor: [0, 0], position: [0, 0], scale: [1, 1], rotation: 0, opacity: 1 }, in: 0, out: 1 } } as any;
    const pv = textPathOf({ onPath: 'path', pathLayer: 'p', pathRadius: 1, pathArc: 1 }, host)!;
    expect(pv.v).toEqual([[100, 50], [300, 50]]);
    expect(textPathOf({ onPath: 'path', pathLayer: 'p', pathRadius: 1, pathArc: 1, pathSide: 'inside' }, host)!.v[0]).toEqual([300, 50]);
    expect(textPathOf({ onPath: 'none', pathRadius: 1, pathArc: 1 }, host)).toBeNull();
  });
});

describe('inside a circle or an arc (plan I6)', () => {
  it('reads at the bottom, left to right', () => {
    for (const pv of [textPathOf({ onPath: 'circle', pathRadius: 100, pathArc: 0, pathSide: 'inside' })!, textPathOf({ onPath: 'arc', pathRadius: 100, pathArc: 120, pathSide: 'inside' })!]) {
      const mid = pathPointAt(pv, pathLength(pv) / 2);
      expect(mid.p[1]).toBeCloseTo(100, 0);
      expect(Math.abs(mid.angle)).toBeLessThan(0.05);
    }
  });
});
