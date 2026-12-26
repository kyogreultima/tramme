// The curves beyond a Bézier (plan L1.1): springs, steps, points and the named presets; checked by validate, and a curve
// of a later version opens the document read-only.

import { describe, expect, it } from 'vitest';
import { EASE_PRESETS, easeFn, fromLaterVersion, pointsFn, springFn, stepsFn, validate, type EaseSpec, type TrammeDoc } from '../src/index.ts';
import { builtinRegistry } from '@tramme/nodes';

/** a document whose first layer fades with the curve given */
const doc = (ease: unknown): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 'curves' }, root: 'main', tokens: {}, assets: {},
  compositions: { main: { name: 'Main', width: 100, height: 100, fps: 30, duration: 2, order: ['a'], layers: { a: { type: 'shape.rect', transform: { opacity: { $k: [{ t: 0, v: 0, ease }, { t: 1, v: 1 }] } }, props: {} } } } },
} as unknown as TrammeDoc);

describe('springs, steps and points (plan L1.1)', () => {
  it('springs from 0 to 1: no overshoot without bounce, an overshoot with it, settled at the end', () => {
    const calm = springFn(0), ringing = springFn(0.5);
    const max = (f: (t: number) => number) => Math.max(...Array.from({ length: 101 }, (_, i) => f(i / 100)));
    expect(calm(0)).toBe(0); expect(calm(1)).toBe(1);
    expect(max(calm)).toBeLessThanOrEqual(1.0001);
    expect(max(ringing)).toBeGreaterThan(1.05);
    expect(ringing(1)).toBe(1);
    // settled sooner with a shorter duration
    expect(Math.abs(springFn(0, 0.3)(0.5) - 1)).toBeLessThan(0.01);
  });
  it('steps as CSS steps()', () => {
    const end = stepsFn(4);
    expect([0, 0.2, 0.3, 0.6, 0.99, 1].map(end)).toEqual([0, 0, 0.25, 0.5, 0.75, 1]);
    const start = stepsFn(4, 'start');
    expect([0, 0.1, 0.99].map(start)).toEqual([0.25, 0.25, 1]);
    expect(stepsFn(2, 'both')(0)).toBeCloseTo(1 / 3);
    expect(stepsFn(3, 'none')(0.5)).toBeCloseTo(0.5);
  });
  it('goes straight between evenly spaced points', () => {
    const f = pointsFn([0, 1.2, 1]);
    expect(f(0.25)).toBeCloseTo(0.6);
    expect(f(0.5)).toBeCloseTo(1.2);
    expect(f(1)).toBe(1);
  });
  it('reads them from a keyframe, like a Bézier or a token', () => {
    expect((easeFn({ steps: 2 }, {}) as (t: number) => number)(0.6)).toBe(0.5);
    expect((easeFn({ points: [0, 0.5, 1] }, {}) as (t: number) => number)(0.25)).toBeCloseTo(0.25);
  });
  it('gives every named curve its in, out and both, from 0 to 1', () => {
    for (const [family, ways] of Object.entries(EASE_PRESETS)) for (const [way, spec] of Object.entries(ways)) {
      const f = easeFn(spec as EaseSpec, {}) as (t: number) => number;
      expect(f(0), `${family} ${way}`).toBeCloseTo(0, 3);
      expect(f(1), `${family} ${way}`).toBeCloseTo(1, 3);
    }
    // a bounce out lands, rises, lands again; an elastic out overshoots; a back in steps back first
    expect((easeFn(EASE_PRESETS.elastic.out, {}) as (t: number) => number)(0.15)).toBeGreaterThan(1);
    expect((easeFn(EASE_PRESETS.back.in, {}) as (t: number) => number)(0.3)).toBeLessThan(0);
  });
});

describe('checking the curves (plan L1.1)', () => {
  const reg = builtinRegistry();
  const issues = (ease: unknown) => validate(doc(ease), reg).map((i) => i.message);
  it('accepts the new shapes', () => {
    for (const e of [{ spring: { bounce: 0.3 } }, { spring: { bounce: 0, duration: 0.5 } }, { steps: 3 }, { steps: 2, jump: 'both' }, { points: [0, 1.1, 1] }]) expect(issues(e), JSON.stringify(e)).toEqual([]);
  });
  it('refuses a wrong shape with a message that says what is expected', () => {
    expect(issues({ spring: { bounce: 2 } })[0]).toMatch(/bounce between 0 and 1/);
    expect(issues({ steps: 0 })[0]).toMatch(/whole number/);
    expect(issues({ points: [1] })[0]).toMatch(/2 to 256/);
  });
  it('opens a document read-only when a curve is of a later version, and says so', () => {
    expect(issues({ wobble: 3 })[0]).toMatch(/later version of Tramme/);
    expect(fromLaterVersion(doc({ wobble: 3 }))).toEqual(['/compositions/main/layers/a/transform/opacity/$k/0/ease']);
    expect(fromLaterVersion(doc({ spring: { bounce: 0.2 } }))).toEqual([]);
  });
});
