// A point's axes on their own curves in the editor (plan L13.2): split and joined from a property's path, a value
// changed at the playhead written axis by axis.

import { describe, expect, it } from 'vitest';
import { applyOps, type TrammeDoc } from '@tramme/core';
import { editAtOps, joinOps, pointName, separateOps } from '../src/model.ts';

const doc = (position: unknown): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 'a' }, root: 'm', tokens: {}, assets: {},
  compositions: { m: { name: 'M', width: 100, height: 100, fps: 10, duration: 4, order: ['a'], layers: { a: { type: 'shape.rect', transform: { position }, props: {} } } } },
} as unknown as TrammeDoc);
const path = '/compositions/m/layers/a/transform/position';
const pos = (d: TrammeDoc) => d.compositions.m.layers.a.transform!.position;

describe('axes in the editor (plan L13.2)', () => {
  it('separates and joins a point from its path', () => {
    const d0 = doc({ $k: [{ t: 0, v: [0, 0] }, { t: 2, v: [100, 50] }] });
    const d1 = applyOps(d0, separateOps(d0, path, 10)).doc;
    expect(pos(d1)).toEqual({ $xy: [{ $k: [{ t: 0, v: 0 }, { t: 2, v: 100 }] }, { $k: [{ t: 0, v: 0 }, { t: 2, v: 50 }] }] });
    expect(separateOps(d1, path, 10)).toEqual([]);
    const d2 = applyOps(d1, joinOps(d1, path, 10)).doc;
    expect(pos(d2)).toEqual(pos(d0));
    expect(pointName('transform.position:y')).toBe('transform.position');
  });
  it('writes a value changed at the playhead axis by axis', () => {
    const d0 = doc({ $xy: [{ $k: [{ t: 0, v: 0 }, { t: 2, v: 100 }] }, 30] });
    const d1 = applyOps(d0, editAtOps(d0, path, [40, 70], 1, 10)).doc;
    expect(pos(d1)).toEqual({ $xy: [{ $k: [{ t: 0, v: 0 }, { t: 1, v: 40 }, { t: 2, v: 100 }] }, 70] });
  });
});
