// What the curve editor shows and how keys snap (plan L2).

import { describe, expect, it } from 'vitest';
import { frameTimes, handlesOf, snapTime, speedSeries, withHandle } from '../src/curve-view.ts';

describe('the speed view and the snapping (plan L2.1)', () => {
  it('measures a number\'s speed, and a point\'s along its path', () => {
    const s = speedSeries((t) => 100 * t, 0, 1, 4);
    expect(s.map((x) => Math.round(x.v))).toEqual([100, 100, 100, 100, 100]);
    const p = speedSeries((t) => [30 * t, 40 * t], 0, 1, 2);
    expect(Math.round(p[1].v)).toBe(50);
    // an ease out: fast first, slow at the end
    const e = speedSeries((t) => 1 - (1 - t) ** 2, 0, 1, 10);
    expect(e[1].v).toBeGreaterThan(e[9].v);
  });
  it('snaps a time to a marker near it, else to a frame', () => {
    expect(snapTime(1.02, 30, [1], 100)).toBe(1);
    expect(snapTime(1.2, 30, [1], 100)).toBeCloseTo(36 / 30);
    expect(snapTime(0.51, 25, [], 100)).toBeCloseTo(0.52);
  });
  it('frames the chosen keys with a margin, a single key with a second around it', () => {
    expect(frameTimes([1, 3], 10)).toEqual([0.8, 3.2]);
    const one = frameTimes([2], 10)!;
    expect(one[0]).toBeCloseTo(1.4); expect(one[1]).toBeCloseTo(2.6);
    expect(frameTimes([], 10)).toBeNull();
  });
});

describe('handles as numbers (plan L2.2)', () => {
  it('reads a Bézier\'s handles as a length and an angle', () => {
    expect(handlesOf([0.5, 0, 0.5, 1])).toEqual([{ length: 50, angle: 0 }, { length: 50, angle: 0 }]);
    expect(handlesOf([0.25, 0.25, 0.75, 0.75])).toEqual([{ length: 25, angle: 45 }, { length: 25, angle: 45 }]);
    expect(handlesOf([0.34, 1.56, 0.64, 1])[0].angle).toBeGreaterThan(70);
  });
  it('writes a handle back from its length and angle, the other kept', () => {
    expect(withHandle([0.42, 0, 0.58, 1], 0, 25, 45)).toEqual([0.25, 0.25, 0.58, 1]);
    expect(withHandle([0.42, 0, 0.58, 1], 1, 50, 0)).toEqual([0.42, 0, 0.5, 1]);
    const back = withHandle([0, 0, 1, 1], 0, ...Object.values(handlesOf([0.3, 0.6, 1, 1])[0]) as [number, number]);
    expect(back[0]).toBeCloseTo(0.3); expect(back[1]).toBeCloseTo(0.6, 2);
  });
});
