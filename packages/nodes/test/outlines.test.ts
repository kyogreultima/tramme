import { describe, expect, it } from 'vitest';
import { pathBounds, pathLength } from '@tramme/core';
import { arcOutline, arrowOutline, builtinRegistry, pieOutline, polygonOutline, ringOutline, starOutline } from '../src/index.ts';

const close = (a: number, b: number, e = 0.6) => expect(Math.abs(a - b)).toBeLessThan(e);

describe('shapes given as a path (plan J1.1)', () => {
  it('draws a regular polygon with its first corner at the top', () => {
    const hex = polygonOutline(6, [200, 200], 0);
    expect(hex.v).toHaveLength(6);
    expect(hex.v[0]).toEqual([0, -100]);
    expect(hex.closed).toBe(true);
    // rounded corners: two points per corner, curves between
    const round = polygonOutline(3, [200, 200], 20);
    expect(round.v).toHaveLength(6);
    expect(pathLength(round)).toBeLessThan(pathLength(polygonOutline(3, [200, 200], 0)));
  });
  it('gives a star its branches and its inner corners', () => {
    const s = starOutline(5, [200, 200], 0.5, 0);
    expect(s.v).toHaveLength(10);
    close(Math.hypot(...s.v[1]), 50);
    close(Math.hypot(...s.v[0]), 100);
  });
  it('turns arcs into curves that keep to the circle', () => {
    const a = arcOutline([200, 200], 0, 90);
    expect(a.closed).toBe(false);
    close(pathLength(a), Math.PI * 50, 0.5);
    const full = ringOutline([200, 200], 40, 0, 360, false);
    expect(full.contours).toHaveLength(1);
    const b = pathBounds(full)!;
    close(b.w, 200); close(b.h, 200);
    // a band with round ends is longer than with square ones
    expect(pathLength(ringOutline([200, 200], 40, 0, 180, true))).toBeGreaterThan(pathLength(ringOutline([200, 200], 40, 0, 180, false)));
  });
  it('slices a pie from its centre, or a ring with a hole', () => {
    const p = pieOutline([200, 200], 0, 90, 0);
    expect(p.v[0]).toEqual([0, 0]);
    expect(p.v[1]).toEqual([0, -100]);
    expect(pieOutline([200, 200], 0, 90, 0.5).v.some(([x, y]) => x === 0 && y === 0)).toBe(false);
  });
  it('puts the heads of an arrow on as more contours', () => {
    const a = arrowOutline([-100, 0], [100, 0], 'straight', 0, 'triangle', 'open', 20);
    expect(a.contours).toHaveLength(2);
    expect(a.contours![1].v[1]).toEqual([100, 0]);
    expect(arrowOutline([-100, 0], [100, 0], 'elbow', 0, 'none', 'none', 20).v).toHaveLength(4);
    const curved = arrowOutline([-100, 0], [100, 0], 'curved', 50, 'none', 'circle', 20);
    expect(pathLength(curved)).toBeGreaterThan(200);
  });
  it('registers the shapes, each drawn from its outline', () => {
    const reg = builtinRegistry();
    for (const type of ['shape.polygon', 'shape.star', 'shape.line', 'shape.arrow', 'shape.ring', 'shape.arc', 'shape.pie']) {
      const node = reg.node(type);
      const props = Object.fromEntries(Object.entries(node.props).map(([k, d]) => [k, d.default]));
      expect(node.outline!(props as never).v.length, type).toBeGreaterThan(1);
      expect(node.bounds!(props as never, undefined as never)!.w, type).toBeGreaterThan(0);
    }
  });
});
