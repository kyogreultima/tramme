// The library of curves (plan L1.3): each curve a valid one, CSS written and read back, a curve kept under a free name.

import { describe, expect, it } from 'vitest';
import { easeFn, type TrammeDoc } from '@tramme/core';
import { CURVE_LIBRARY, cssOfEase, easeOfCss, freshCurveName, keepCurveOps } from '../src/curve-library.ts';

describe('the library of curves (plan L1.3)', () => {
  it('holds every family in, out and both, springs and steps, each going from 0 to 1', () => {
    const families = new Set(CURVE_LIBRARY.map((c) => c.family));
    expect(families.size).toBe(8);
    expect(new Set(CURVE_LIBRARY.map((c) => c.id)).size).toBe(CURVE_LIBRARY.length);
    for (const c of CURVE_LIBRARY) {
      const f = easeFn(c.spec, {}) as (t: number) => number;
      expect(f(1), c.id).toBeCloseTo(1, 3);
    }
  });
  it('writes a curve as CSS and reads it back', () => {
    for (const spec of [[0.2, 0, 0, 1], { steps: 4 }, { steps: 3, jump: 'start' }, { points: [0, 1.2, 1] }] as const) {
      const css = cssOfEase(spec as never)!;
      expect(easeOfCss(css), css).toEqual(spec);
    }
    expect(cssOfEase([0.2, 0, 0, 1])).toBe('cubic-bezier(0.2, 0, 0, 1)');
    expect(cssOfEase({ spring: { bounce: 0.3 } })).toBeNull();
    expect(easeOfCss('ease-out')).toEqual([0, 0, 0.58, 1]);
    expect(easeOfCss('steps(5, jump-both)')).toEqual({ steps: 5, jump: 'both' });
    expect(easeOfCss('linear(0, 0.25 40%, 1)')).toEqual({ points: [0, 0.25, 1] });
    expect(easeOfCss('cubic-bezier(2, 0, 0, 1)')).toBeNull();
    expect(easeOfCss('nonsense')).toBeNull();
  });
  it('keeps a curve in the project under a free name', () => {
    const doc = { tokens: { curve: { type: 'ease', value: 'linear' } } } as unknown as TrammeDoc;
    expect(freshCurveName(doc, 'curve')).toBe('curve-2');
    expect(freshCurveName(doc, 'Ma courbe !')).toBe('Ma-courbe');
    expect(keepCurveOps(doc, 'bouncy', { spring: { bounce: 0.4 } })).toEqual([{ op: 'add', path: '/tokens/bouncy', value: { type: 'ease', value: { spring: { bounce: 0.4 } } } }]);
  });
});
