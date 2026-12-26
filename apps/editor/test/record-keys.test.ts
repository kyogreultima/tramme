// The record button (plan L5): while on, a change to a layer's property sets a key at the time, animated or not; off,
// a property without keys changes everywhere.

import { afterEach, describe, expect, it } from 'vitest';
import { applyOps, type TrammeDoc } from '@tramme/core';
import { autoKey, editAtOps } from '../src/model.ts';

const doc = (): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 'r' }, root: 'm', tokens: {}, assets: {},
  compositions: { m: { name: 'M', width: 100, height: 100, fps: 10, duration: 4, order: ['a'], layers: { a: { type: 'shape.rect', transform: { rotation: 0, opacity: { $expr: '0.5' } }, props: {} } } } },
} as unknown as TrammeDoc);
const rot = '/compositions/m/layers/a/transform/rotation';

describe('the record button (plan L5)', () => {
  afterEach(() => { autoKey.on = false; });
  it('changes a property without keys everywhere when it is off', () => {
    expect(applyOps(doc(), editAtOps(doc(), rot, 45, 1, 10)).doc.compositions.m.layers.a.transform!.rotation).toBe(45);
  });
  it('sets a key at the time when it is on, then another at another time', () => {
    autoKey.on = true;
    let d = applyOps(doc(), editAtOps(doc(), rot, 45, 1, 10)).doc;
    expect(d.compositions.m.layers.a.transform!.rotation).toEqual({ $k: [{ t: 1, v: 45 }] });
    d = applyOps(d, editAtOps(d, rot, 90, 2, 10)).doc;
    expect((d.compositions.m.layers.a.transform!.rotation as { $k: unknown[] }).$k).toEqual([{ t: 1, v: 45 }, { t: 2, v: 90 }]);
  });
  it('leaves an expression or a composition setting as they are edited without it', () => {
    autoKey.on = true;
    const op = '/compositions/m/layers/a/transform/opacity';
    expect(applyOps(doc(), editAtOps(doc(), op, 1, 1, 10)).doc.compositions.m.layers.a.transform!.opacity).toBe(1);
    expect(editAtOps(doc(), '/compositions/m/background', '#000000', 1, 10)).toEqual([{ op: 'add', path: '/compositions/m/background', value: '#000000' }]);
  });
});
