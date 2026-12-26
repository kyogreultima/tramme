// A point's way through space (plan K8): keys with tangents follow a curve at an even speed, a layer turns with its
// path when asked.
import { describe, expect, it } from 'vitest';
import { Evaluator, sampleKeyframes, spatialPoint, validate, type TrammeDoc } from '../src/index.ts';
import { builtinRegistry } from '../../nodes/src/index.ts';

const reg = builtinRegistry();
describe('keys with tangents', () => {
  const keys = [{ t: 0, v: [0, 0], bend: { out: [0, -100] } }, { t: 1, v: [200, 0], bend: { in: [0, -100] } }];
  it('follows the curve: up through the middle, straight without tangents', () => {
    const mid = sampleKeyframes('vec2', keys as never, 0.5, {}) as number[];
    expect(mid[0]).toBeCloseTo(100, 0);
    expect(mid[1]).toBeCloseTo(-75, 0);
    expect(sampleKeyframes('vec2', [{ t: 0, v: [0, 0] }, { t: 1, v: [200, 0] }], 0.5, {})).toEqual([100, 0]);
    expect(sampleKeyframes('vec2', keys as never, 1, {})).toEqual([200, 0]);
  });
  it('moves at an even speed along the bend', () => {
    const pts = Array.from({ length: 11 }, (_, i) => spatialPoint([0, 0], [200, 0], [0, -100], [0, -100], i / 10));
    const steps = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
    const mean = steps.reduce((a, b) => a + b) / steps.length;
    for (const s of steps) expect(Math.abs(s - mean) / mean).toBeLessThan(0.03);
  });
  it('checks its tangents: on a point only, two numbers each', () => {
    const doc = (k: unknown, prop = 'position'): TrammeDoc => ({ schema: 'tramme/1', meta: { title: 'x' }, root: 'm', tokens: {}, assets: {}, compositions: { m: { name: 'M', width: 100, height: 100, fps: 30, duration: 1, order: ['a'], layers: { a: { type: 'shape.rect', transform: { [prop]: { $k: k } }, props: {} } } } } } as unknown as TrammeDoc);
    expect(validate(doc(keys), reg)).toEqual([]);
    expect(validate(doc([{ t: 0, v: [0, 0], bend: { out: [1] } }, { t: 1, v: [1, 1] }]), reg).length).toBe(1);
    expect(validate(doc([{ t: 0, v: 0, bend: { out: [1, 1] } }, { t: 1, v: 1 }], 'rotation'), reg).length).toBe(1);
  });
});

describe('a layer oriented along its path', () => {
  const doc: TrammeDoc = { schema: 'tramme/1', meta: { title: 'o' }, root: 'm', tokens: {}, assets: {}, compositions: { m: { name: 'M', width: 400, height: 400, fps: 30, duration: 2, order: ['a', 'still'], layers: {
    a: { type: 'shape.rect', transform: { orient: true, rotation: 10, position: { $k: [{ t: 0, v: [0, 0] }, { t: 1, v: [100, 100] }, { t: 2, v: [100, 200] }] } }, props: {} },
    still: { type: 'shape.rect', transform: { orient: true, rotation: 5, position: [50, 50] }, props: {} },
  } } } } as unknown as TrammeDoc;
  it('turns with the way it goes, its own rotation added; a layer that never moves keeps its own', () => {
    const ev = new Evaluator(doc, reg);
    expect(ev.layerAt('a', 0.5, 'm')!.transform.rotation).toBeCloseTo(55, 3);
    expect(ev.layerAt('a', 1.5, 'm')!.transform.rotation).toBeCloseTo(100, 3);
    // at the very start it reads the direction a little further on
    expect(ev.layerAt('a', 0, 'm')!.transform.rotation).toBeCloseTo(55, 3);
    expect(ev.layerAt('still', 1, 'm')!.transform.rotation).toBe(5);
    expect(validate(doc, reg)).toEqual([]);
  });
});
