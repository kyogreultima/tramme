// A point's two axes moving on their own (plan L13): the format, the evaluation, the keys listed by axis, and split and
// join keeping the motion.

import { describe, expect, it } from 'vitest';
import { builtinRegistry } from '@tramme/nodes';
import { animatedProps, Evaluator, joinProp, propPath, shiftLayerValues, splitProp, validate, type Prop, type TrammeDoc, type Vec2 } from '../src/index.ts';

const doc = (position: unknown): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 's' }, root: 'm', tokens: {}, assets: {},
  compositions: { m: { name: 'M', width: 100, height: 100, fps: 10, duration: 4, order: ['a'], layers: { a: { type: 'shape.rect', transform: { position }, props: {} } } } },
} as unknown as TrammeDoc);
const at = (d: TrammeDoc, t: number) => new Evaluator(d, builtinRegistry()).layerAt('a', t, 'm')!.transform.position as Vec2;
const motion = (d: TrammeDoc) => Array.from({ length: 41 }, (_, f) => at(d, f / 10).map((x) => +x.toFixed(4)));

describe('split axes (plan L13)', () => {
  const split = { $xy: [{ $k: [{ t: 0, v: 0 }, { t: 2, v: 100, ease: [0, 0, 0.58, 1] }] }, { $k: [{ t: 1, v: 10 }, { t: 3, v: 90, ease: 'linear' }] }] };
  it('evaluates each axis on its own curve, and validates', () => {
    expect(validate(doc(split), builtinRegistry())).toEqual([]);
    expect(at(doc(split), 0)).toEqual([0, 10]);
    expect(at(doc(split), 2)[0]).toBe(100);
    expect(at(doc(split), 2)[1]).toBe(50);
    expect(at(doc({ $xy: [5, { $expr: 'time * 10' }] }), 1.5)).toEqual([5, 15]);
    expect(validate(doc({ $xy: [1] }), builtinRegistry()).length).toBeGreaterThan(0);
  });
  it('lists the keys of each axis, addressed by :x and :y', () => {
    const layer = doc(split).compositions.m.layers.a;
    expect(animatedProps(layer).map(([n, ks]) => [n, ks.length])).toEqual([['transform.position:x', 2], ['transform.position:y', 2]]);
    expect(propPath('m', 'a', 'transform.position:y')).toBe('/compositions/m/layers/a/transform/position/$xy/1');
    expect((shiftLayerValues(layer, 1).transform!.position as { $xy: { $k: { t: number }[] }[] }).$xy[1].$k.map((k) => k.t)).toEqual([2, 4]);
  });
  it('splits and joins without changing the motion', () => {
    const pair: Prop = { $k: [{ t: 0, v: [0, 0], ease: [0.42, 0, 0.58, 1] }, { t: 2, v: [100, 50], ease: 'linear' }, { t: 3, v: [100, 80] }] };
    const s = splitProp(pair, 10)!;
    expect(motion(doc(s))).toEqual(motion(doc(pair)));
    expect((s.$xy[0] as { $k: unknown[] }).$k.length).toBe(3);
    // joined again: the same keys
    expect(joinProp(s, 10)).toEqual(pair);
    // axes with their own times and curves: joined frame by frame where they differ, the motion the same
    const j = joinProp(split as Prop, 10)!;
    expect(motion(doc(j))).toEqual(motion(doc(split)));
    // a path curved through space is split frame by frame
    const curved: Prop = { $k: [{ t: 0, v: [0, 0], bend: { out: [40, -40] } }, { t: 1, v: [100, 0], bend: { in: [-40, -40] } }] };
    expect(motion(doc(splitProp(curved, 10)))).toEqual(motion(doc(curved)));
    expect(splitProp({ $expr: '[1, 2]' }, 10)).toBeNull();
    expect(splitProp([3, 4], 10)).toEqual({ $xy: [3, 4] });
    expect(joinProp({ $xy: [3, 4] }, 10)).toEqual([3, 4]);
  });
});
