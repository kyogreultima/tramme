// What the curve editor shows and how keys snap (plan L2).

import { describe, expect, it } from 'vitest';
import { boxedKeys, carriedCurve, frameTimes, handlesOf, keysBox, simplifyKeys, smoothEases, snapTime, speedSeries, valueRange, withHandle, SMOOTH } from '../src/curve-view.ts';
import { sampleKeyframes, type Keyframe } from '@tramme/core';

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

describe('the box around chosen keys (plan L2.3)', () => {
  const keys = [{ t: 1, v: 0 }, { t: 2, v: 10 }, { t: 3, v: 5 }];
  it('frames the keys', () => {
    expect(keysBox(keys)).toEqual({ t0: 1, t1: 3, v0: 0, v1: 10 });
  });
  it('moves, stretches and amplifies them', () => {
    expect(boxedKeys(keys, { dt: 0.5, dv: 1 })).toEqual([{ t: 1.5, v: 1 }, { t: 2.5, v: 11 }, { t: 3.5, v: 6 }]);
    expect(boxedKeys(keys, { stretch: 2, tAt: 1 }).map((k) => k.t)).toEqual([1, 3, 5]);
    expect(boxedKeys(keys, { amplify: 2, vAt: 0 }).map((k) => k.v)).toEqual([0, 20, 10]);
    expect(boxedKeys(keys, { amplify: 0.5, vAt: 5 }).map((k) => k.v)).toEqual([2.5, 7.5, 5]);
    // never before the start
    expect(boxedKeys(keys, { dt: -5 })[0].t).toBe(0);
  });
});

describe('smoothing, simplifying, a curve carried (plan L2.4)', () => {
  it('smooths keys in a row: flat at the ends and where the motion turns, the same speed on both sides of a key', () => {
    const e = smoothEases([0, 1, 2], [0, 10, 20]);
    expect(e[0][1]).toBe(0);
    expect(e[1][3]).toBe(1);
    // at the middle key the speed is 10 a second: the first segment arrives with it, the second leaves with it
    const arrive = (1 - e[0][3]) / (1 - e[0][2]) * 10, leave = e[1][1] / e[1][0] * 10;
    expect(arrive).toBeCloseTo(leave, 3);
    expect(smoothEases([0, 1, 2], [0, 10, 0])[0][3]).toBe(1);
    expect(smoothEases([0, 1], [5, 5])).toEqual([SMOOTH]);
  });
  it('removes the keys a curve can do without, keeps the ones that shape it', () => {
    const keys: Keyframe<number>[] = [{ t: 0, v: 0 }, { t: 1, v: 10 }, { t: 2, v: 20 }, { t: 3, v: 0 }];
    const at = (ks: Keyframe<number>[], t: number) => sampleKeyframes('number', ks, t, {}) as number;
    const kept = simplifyKeys(keys, (trial, t) => Math.abs(at(trial, t) - at(keys, t)), 0.01);
    expect(kept.map((k) => k.t)).toEqual([0, 2, 3]);
  });
  it('carries a curve to another property: from the playhead, into the other range', () => {
    const src: Keyframe<number>[] = [{ t: 1, v: 0 }, { t: 2, v: 100 }];
    expect(carriedCurve(src, 3, [[0], [100]], [[1], [2]])).toEqual([{ t: 3, v: 1 }, { t: 4, v: 2 }]);
    expect(carriedCurve(src, 0, [[0], [100]], null).map((k) => k.v)).toEqual([0, 100]);
    expect(valueRange([[0, 5], [10, 1]])).toEqual([[0, 1], [10, 5]]);
  });
});
