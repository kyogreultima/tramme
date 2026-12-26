import { describe, expect, it } from 'vitest';
import { cornerRadii, cornersAsked, pathBounds, pathLength, rectCornersOutline, roundCorners } from '../src/index.ts';

const box = { size: [200, 100] as [number, number], radius: 20 };

describe('corners (plan J2)', () => {
  it('asks for nothing new from a plain rectangle', () => {
    expect(cornersAsked({})).toBe(false);
    expect(cornersAsked({ cornerStyle: 'round', radiusUnit: 'px', radiusTopLeft: null })).toBe(false);
    expect(cornersAsked({ radiusTopLeft: 0 })).toBe(true);
    expect(cornersAsked({ cornerStyle: 'smooth' })).toBe(true);
  });
  it('gives each corner its radius, a share of the half shorter side in %', () => {
    expect(cornerRadii({ ...box, radiusTopRight: 0, radiusBottomLeft: 90 })).toEqual([20, 0, 20, 50]);
    expect(cornerRadii({ ...box, radius: 100, radiusUnit: '%' })).toEqual([50, 50, 50, 50]);
    expect(cornerRadii({ ...box, radius: 50, radiusUnit: '%', radiusTopLeft: 0 })).toEqual([0, 25, 25, 25]);
  });
  it('starts where Lottie does and keeps to the box, whatever the style', () => {
    for (const style of ['round', 'smooth', 'inverted', 'bevel', 'notch'] as const) {
      const o = rectCornersOutline({ ...box, cornerStyle: style });
      expect(o.v[0][0], style).toBe(100);
      if (style !== 'smooth') expect(o.v[0][1], style).toBe(-30);
      const b = pathBounds(o)!;
      expect(b.w, style).toBeCloseTo(200, 1); expect(b.h, style).toBeCloseTo(100, 1);
    }
    // a corner of no radius is one point
    expect(rectCornersOutline({ ...box, radius: 0 }).v).toHaveLength(4);
    expect(rectCornersOutline({ ...box, cornerStyle: 'notch' }).v).toHaveLength(12);
  });
  it('measures each style as it should', () => {
    const len = (cornerStyle: any) => pathLength(rectCornersOutline({ ...box, cornerStyle }));
    // round: the straight sides plus a circle
    expect(len('round')).toBeCloseTo(2 * 160 + 2 * 60 + 2 * Math.PI * 20, 0);
    // a notch goes round two sides of each cut square: as long as no rounding at all
    expect(len('notch')).toBeCloseTo(600, 3);
    expect(len('bevel')).toBeLessThan(len('round'));
    // turned in: a quarter circle in place of two half sides
    expect(len('inverted')).toBeCloseTo(440 + 4 * Math.PI * 10, 0);
  });
  it('rounds a path\'s sharp points, not its curved ones or its open ends', () => {
    const tri = { v: [[0, -100], [100, 100], [-100, 100]] as [number, number][], closed: true };
    const r = roundCorners(tri, 20);
    expect(r.v).toHaveLength(6);
    expect(pathLength(r)).toBeLessThan(pathLength(tri));
    const open = { v: [[0, 0], [100, 0], [100, 100]] as [number, number][], closed: false };
    expect(roundCorners(open, 20).v).toHaveLength(4);
    const curved = { v: [[0, 0], [100, 0], [100, 100]] as [number, number][], i: [[0, 0], [-20, 0], [0, 0]] as [number, number][], o: [[0, 0], [0, 20], [0, 0]] as [number, number][], closed: false };
    expect(roundCorners(curved, 20).v).toHaveLength(3);
  });
});
