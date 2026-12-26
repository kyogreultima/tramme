import { describe, expect, it } from 'vitest';
import { pathBounds, pathLength } from '@tramme/core';
import { arcOutline, arrowOutline, blobOutline, bracketOutline, bubbleOutline, builtinRegistry, checkOutline, crossOutline, dropOutline, gearOutline, heartOutline, pieOutline, polygonOutline, ringOutline, spiralOutline, starOutline, waveOutline } from '../src/index.ts';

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

describe('the drawn shapes (plan J1.2)', () => {
  it('puts a bubble\'s tail on its side, where it is asked', () => {
    const b = bubbleOutline([300, 200], 20, 'bottom', 0.5, 40, 50);
    // the tail's tip, below the box, in its middle
    expect(b.v.some(([x, y]) => Math.abs(x) < 0.01 && Math.abs(y - 150) < 0.01)).toBe(true);
    const r = bubbleOutline([300, 200], 20, 'right', 0, 40, 50);
    expect(Math.max(...r.v.map(([x]) => x))).toBeCloseTo(200, 3);
    expect(bubbleOutline([300, 200], 20, 'top', 0.5, 40, 0).v).toHaveLength(8);
  });
  it('fits a heart, a drop and a cross in their boxes', () => {
    for (const o of [heartOutline([200, 200]), dropOutline([200, 200]), crossOutline([200, 200], 60, 0)]) {
      const b = pathBounds(o)!;
      expect(b.w).toBeGreaterThan(180); expect(b.w).toBeLessThan(215);
      expect(b.h).toBeGreaterThan(170); expect(b.h).toBeLessThan(215);
    }
    expect(crossOutline([200, 200], 60, 0).v).toHaveLength(12);
  });
  it('draws a check, brackets and a wave as open strokes', () => {
    expect(checkOutline([200, 160]).closed).toBe(false);
    const pair = bracketOutline([300, 200], 'curly', 30, true);
    expect(pair.contours).toHaveLength(1);
    expect(pair.contours![0].v[0][0]).toBeCloseTo(-pair.v[0][0], 3);
    expect(bracketOutline([300, 200], 'square', 30, false).v).toHaveLength(4);
    const w = waveOutline(400, 30, 2, 'sine', 0);
    expect(w.v[0]).toEqual([-200, 0]);
    expect(Math.min(...w.v.map(([, y]) => y))).toBeCloseTo(-30, 0);
    // its phase moves the line, not its ends' places along x
    expect(waveOutline(400, 30, 2, 'sine', 90).v[0][1]).toBeCloseTo(-30, 3);
    expect(waveOutline(400, 30, 2, 'zigzag', 0).v.length).toBeGreaterThan(4);
    expect(waveOutline(400, 30, 2, 'square', 0).v.length).toBeGreaterThan(6);
  });
  it('winds a spiral out to its edge', () => {
    const s = spiralOutline([200, 200], 3, 0);
    const last = s.v[s.v.length - 1];
    expect(Math.hypot(...last)).toBeCloseTo(100, 0);
    expect(Math.hypot(...s.v[0])).toBeLessThan(1);
  });
  it('cuts a gear\'s teeth and its hole', () => {
    const g = gearOutline([200, 200], 8, 20, 0.3, 0);
    expect(g.v).toHaveLength(32);
    expect(g.contours).toHaveLength(1);
    expect(gearOutline([200, 200], 8, 20, 0, 0).contours).toBeUndefined();
  });
  it('draws a blob the same from the same seed, another from another', () => {
    const a = blobOutline([200, 200], 6, 0.3, 4, 0);
    expect(blobOutline([200, 200], 6, 0.3, 4, 0)).toEqual(a);
    expect(blobOutline([200, 200], 6, 0.3, 5, 0)).not.toEqual(a);
    expect(blobOutline([200, 200], 6, 0.3, 4, 90)).not.toEqual(a);
    // no wobble: a circle
    for (const [x, y] of blobOutline([200, 200], 6, 0, 4, 0).v) expect(Math.hypot(x, y)).toBeCloseTo(100, 1);
  });
  it('registers them with their handles', () => {
    const reg = builtinRegistry();
    for (const type of ['shape.bubble', 'shape.heart', 'shape.drop', 'shape.cross', 'shape.check', 'shape.bracket', 'shape.wave', 'shape.spiral', 'shape.gear', 'shape.blob']) {
      const node = reg.node(type);
      const props = Object.fromEntries(Object.entries(node.props).map(([k, d]) => [k, d.default]));
      expect(node.outline!(props as never).v.length, type).toBeGreaterThan(1);
      expect(node.bounds!(props as never, undefined as never)!.w, type).toBeGreaterThan(0);
    }
    expect(reg.node('shape.bubble').handles!({ size: [300, 200], side: 'bottom', tailLength: 50 } as never)[0].at).toEqual([0, 150]);
  });
});
