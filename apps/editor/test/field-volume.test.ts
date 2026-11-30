import { describe, expect, it } from 'vitest';
import { builtinRegistry } from '@tramme/nodes';
import { Evaluator, type Layer, type TrammeDoc } from '@tramme/core';
import { distributionVolume, firstAnimated, modifierVolume, siblingsOf } from '../src/field-volume.ts';

const wave = { type: 'timeField', mode: 'angle', amount: 1, angle: 0 };
const dot = (x: number): Layer => ({ type: 'shape.ellipse', transform: { position: [x, 50], scale: { $k: [{ t: 0, v: [0, 0] }, { t: 0.5, v: [1, 1] }], $mod: [wave] } }, props: { size: [10, 10] } } as unknown as Layer);

function doc(): TrammeDoc {
  return {
    schema: 'tramme/1', meta: { title: 'Wave' }, tokens: {}, assets: {}, root: 'main',
    compositions: {
      main: { name: 'Main', width: 100, height: 100, fps: 30, duration: 2, order: ['c', 'a', 'b', 'grid'], layers: { a: dot(0), b: dot(50), c: dot(100),
        grid: { type: 'comp', props: { comp: 'card' }, distribute: { count: 4, layout: { type: 'list', gap: 10 }, time: { mode: 'rank', amount: 0.25 } } } as unknown as Layer } },
      card: { name: 'Card', width: 20, height: 20, fps: 30, duration: 1, order: ['r'], layers: { r: { type: 'shape.rect', transform: { position: [10, 10] }, props: { size: { $k: [{ t: 0, v: [0, 0] }, { t: 1, v: [20, 20] }] } } } as unknown as Layer } },
    },
  } as TrammeDoc;
}

describe('the rows of a time field\'s volume', () => {
  it('reads the property of every sibling the modifier ranks, through the evaluator, delayed along the field', () => {
    const d = doc(), ev = new Evaluator(d, builtinRegistry());
    expect(siblingsOf(d, 'main', 'a')).toEqual(['c', 'a', 'b', 'grid']);
    const v = modifierVolume(ev, d, 'main', 'a.transform.scale', wave as never, 21);
    // the comp layer carries no field: left out; the others keep their ranks among all four
    expect(v.rows).toHaveLength(3);
    expect(v.delays).toEqual([1, 0, 0.5]);
    // across the animation and the field's spread (its last key, 0.5 s, and the latest delay, 1 s), not the whole film
    expect(v.times[0]).toBe(0);
    expect(v.times.at(-1)).toBeCloseTo(1.5 * 1.15);
    // around 0.5 s: a has grown, b is halfway through its delay, c not started
    const at = v.times.findIndex((t) => t >= 0.5);
    const [c, a, b] = v.rows;
    expect(a[at]).toBeGreaterThan(b[at]);
    expect(b[at]).toBeGreaterThanOrEqual(c[at]);
  });

  it('reads a distribution\'s instances at their own time, on the component\'s first animated property', () => {
    const d = doc(), ev = new Evaluator(d, builtinRegistry());
    expect(firstAnimated(d, 'card')).toBe('r.size');
    const v = distributionVolume(ev, d, 'main', 'grid', 11)!;
    expect(v.address).toBe('r.size');
    expect(v.delays).toEqual([0, 0.25, 0.5, 0.75]);
    expect(v.rows).toHaveLength(4);
    // at the same instant, the first instance is further on than the last
    const k = 4;
    expect(v.rows[0][k]).toBeGreaterThan(v.rows[3][k]);
    expect(distributionVolume(ev, d, 'main', 'a')).toBeNull();
  });
});
