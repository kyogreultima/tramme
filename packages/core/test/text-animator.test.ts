import { describe, expect, it } from 'vitest';
import { animatorAmounts, animatorOffset, animatorStates, animatorsIssue, atRest, coverage, orderOf } from '../src/index.ts';

describe('the text animator (plan I5)', () => {
  it('covers pieces by its shape', () => {
    expect([0.1, 0.5, 0.9].map((x) => coverage(x, 0.3, 0.7, 'square'))).toEqual([0, 1, 0]);
    expect([0.1, 0.5, 0.9].map((x) => +coverage(x, 0.3, 0.7, 'ramp').toFixed(9))).toEqual([0, 0.5, 1]);
    expect(coverage(0.5, 0.3, 0.7, 'triangle')).toBeCloseTo(1);
    expect(coverage(0.35, 0.3, 0.7, 'triangle')).toBeCloseTo(0.25);
    expect(coverage(0.4, 0.3, 0.7, 'smooth')).toBeCloseTo(0.15625);
  });

  it('orders pieces as asked', () => {
    expect(orderOf(4)).toEqual([0.125, 0.375, 0.625, 0.875]);
    expect(orderOf(4, 'reverse')).toEqual([0.875, 0.625, 0.375, 0.125]);
    const c = orderOf(5, 'center');
    expect(c[2]).toBeLessThan(c[0]);
    const e = orderOf(5, 'edges');
    expect(e[0]).toBeLessThan(e[2]);
    const r = orderOf(6, 'random', 3);
    expect([...r].sort()).toEqual([...orderOf(6)].sort());
    expect(orderOf(6, 'random', 3)).toEqual(r);
    expect(orderOf(6, 'random', 4)).not.toEqual(r);
  });

  it('sweeps across the text over its time, from all covered to none', () => {
    const a = { start: 0, end: 0.3, shape: 'ramp' as const, time: { at: 0, duration: 1, ease: 'linear' as const }, values: { opacity: 0 } };
    expect(animatorAmounts(a, 4, 0)).toEqual([1, 1, 1, 1]);
    expect(animatorAmounts(a, 4, 1)).toEqual([0, 0, 0, 0]);
    const mid = animatorAmounts(a, 4, 0.5);
    // the first letters already out of the range, the last still covered
    expect(mid[0]).toBeLessThan(mid[3]);
    expect(animatorOffset({ offset: { $k: [{ t: 0, v: 0 }, { t: 2, v: 1 }] }, values: {} }, 1)).toBeCloseTo(0.5);
    // the layer's start moves the sweep
    expect(animatorAmounts(a, 4, 1, 1)).toEqual([1, 1, 1, 1]);
  });

  it('adds what each animator does, by letter, word or line', () => {
    const of = (i: number) => ({ word: i < 3 ? 0 : 1, line: 0 });
    const s = animatorStates([
      { unit: 'word', start: 0, end: 0.5, shape: 'square', values: { position: [0, 20], opacity: 0 } },
      { start: 0, end: 1, shape: 'square', values: { rotation: 10 } },
    ], { letter: 5, word: 2, line: 1 }, of, 0);
    expect(s[0].dy).toBe(20); expect(s[2].opacity).toBe(0); expect(s[3].dy).toBe(0);
    expect(s.every((x) => x.rotation === 10)).toBe(true);
    expect(atRest(animatorStates([], { letter: 1, word: 1, line: 1 }, of, 0)[0])).toBe(true);
  });

  it('says what is wrong with a list of animators', () => {
    expect(animatorsIssue([{ values: { opacity: 0 } }])).toBeNull();
    expect(animatorsIssue([{ unit: 'syllable', values: {} }])).toMatch(/unit/);
    expect(animatorsIssue([{ values: { glow: 1 } }])).toMatch(/unknown value/);
    expect(animatorsIssue([{ time: { duration: 0 }, values: {} }])).toMatch(/duration/);
  });
});

describe('curves and scatter (plan I5.2)', () => {
  it('frees a piece along its curve, and scatters each piece its own way', () => {
    const base = { start: 0, end: 1, shape: 'ramp' as const, offset: 0, values: { position: [10, 0] as [number, number] } };
    const [lin] = animatorAmounts(base, 1, 0);
    const [eased] = animatorAmounts({ ...base, curve: 'easeOut' }, 1, 0);
    expect(lin).toBeCloseTo(0.5);
    expect(eased).toBeCloseTo(0.125);
    const of = (i: number) => ({ word: i, line: 0 });
    const s = animatorStates([{ start: 0, end: 1, shape: 'square', spread: true, seed: 2, values: { position: [100, 100], rotation: 50 } }], { letter: 6, word: 6, line: 1 }, of, 0);
    expect(new Set(s.map((x) => Math.sign(x.dx))).size).toBe(2);
    expect(s.every((x) => Math.abs(x.dx) <= 100 && Math.abs(x.rotation) <= 50)).toBe(true);
  });
});
