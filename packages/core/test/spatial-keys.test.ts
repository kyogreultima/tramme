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

describe('along a path (plan K8.3)', () => {
  const doc: TrammeDoc = { schema: 'tramme/1', meta: { title: 'p' }, root: 'm', tokens: {}, assets: {}, compositions: { m: { name: 'M', width: 400, height: 400, fps: 10, duration: 2, order: ['route', 'car', 'paced'], layers: {
    route: { type: 'shape.path', transform: { position: [100, 50] }, props: { path: { v: [[0, 0], [200, 0], [200, 200]], closed: false } } },
    car: { type: 'shape.rect', transform: { orient: true, position: { $v: [0, 0], $mod: [{ type: 'path', along: 'route' }] } }, props: {} },
    paced: { type: 'shape.rect', transform: { position: { $v: [0, 0], $mod: [{ type: 'path', along: 'route', progress: { $k: [{ t: 0, v: 0 }, { t: 1, v: 0.25 }] } }] } }, props: {} },
  } } } } as unknown as TrammeDoc;
  it('follows the route evenly over the layer\'s time, its turn going with it; or at the pace of its progress', () => {
    const ev = new Evaluator(doc, reg);
    expect(validate(doc, reg)).toEqual([]);
    expect(ev.layerAt('car', 0, 'm')!.transform.position).toEqual([100, 50]);
    // half of 400 px: the corner
    expect(ev.layerAt('car', 1, 'm')!.transform.position.map((x) => Math.round(x))).toEqual([300, 50]);
    expect(ev.layerAt('car', 1.5, 'm')!.transform.position.map((x) => Math.round(x))).toEqual([300, 150]);
    expect(ev.layerAt('car', 0.5, 'm')!.transform.rotation).toBeCloseTo(0, 3);
    expect(ev.layerAt('car', 1.5, 'm')!.transform.rotation).toBeCloseTo(90, 3);
    expect(ev.layerAt('paced', 1, 'm')!.transform.position.map((x) => Math.round(x))).toEqual([200, 50]);
  });
});

describe('a slant (plan K16)', () => {
  it('leans x with y and y with x, about the anchor, after the turn', async () => {
    const { layerMatrix, applyMat } = await import('../src/math.ts');
    const base = { anchor: [0, 0] as [number, number], position: [100, 100] as [number, number], scale: [1, 1] as [number, number], rotation: 0 };
    // 45° along x: the point 10 px down goes 10 px right too
    expect(applyMat(layerMatrix({ ...base, skewX: 45 }), [0, 10]).map((v) => Math.round(v * 1000) / 1000)).toEqual([110, 110]);
    expect(applyMat(layerMatrix({ ...base, skewY: 45 }), [10, 0]).map((v) => Math.round(v * 1000) / 1000)).toEqual([110, 110]);
    // no slant: the same as before
    expect(layerMatrix({ ...base, rotation: 30 })).toEqual(layerMatrix({ ...base, rotation: 30, skewX: 0, skewY: 0 }));
  });
});
