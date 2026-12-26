// The blade and the clips that follow one (plan L17.1).

import { describe, expect, it } from 'vitest';
import { applyOps, type TrammeDoc } from '@tramme/core';
import { bladeOps, followingIds } from '../src/blade.ts';

const doc = (): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 'b' }, root: 'm', tokens: {}, assets: {},
  compositions: { m: { name: 'M', width: 100, height: 100, fps: 10, duration: 20,
    tracks: [{ id: 'v1', kind: 'video' }, { id: 'v2', kind: 'video' }, { id: 'a1', kind: 'audio', locked: true }],
    order: ['a', 'b', 'c', 's'], layers: {
      a: { type: 'shape.rect', track: 'v1', in: 0, out: 5, props: {} },
      b: { type: 'shape.rect', track: 'v1', in: 6, out: 10, props: {} },
      c: { type: 'shape.rect', track: 'v2', in: 2, out: 8, props: {} },
      s: { type: 'shape.rect', track: 'a1', in: 0, out: 9, props: {} },
    } } },
} as unknown as TrammeDoc);
const C = (d: TrammeDoc) => d.compositions.m;

describe('the blade (plan L17.1)', () => {
  it('cuts the clip clicked where it is clicked', () => {
    const r = bladeOps(doc(), 'm', 'c', 4, false);
    const d = applyOps(doc(), r.ops).doc;
    expect(C(d).layers.c.out).toBe(4);
    expect(r.ids.length).toBe(1);
    expect(C(d).layers[r.ids[0]].in).toBe(4);
    expect(C(d).layers.a.out).toBe(5);
  });
  it('with Shift, cuts every clip under that time, a locked track left alone', () => {
    const r = bladeOps(doc(), 'm', 'c', 3, true);
    const d = applyOps(doc(), r.ops).doc;
    expect([C(d).layers.a.out, C(d).layers.c.out, C(d).layers.s.out]).toEqual([3, 3, 9]);
    expect(r.ids.length).toBe(2);
  });
  it('without tracks, every layer is a clip', () => {
    const d0 = doc();
    delete (d0.compositions.m as { tracks?: unknown }).tracks;
    for (const l of Object.values(d0.compositions.m.layers)) delete (l as { track?: string }).track;
    expect(bladeOps(d0, 'm', 'a', 1, true).ids.length).toBe(2);
  });
  it('chooses a clip and everything after it, on every track or its own', () => {
    expect(followingIds(C(doc()), 'c').sort()).toEqual(['b', 'c']);
    expect(followingIds(C(doc()), 'a').sort()).toEqual(['a', 'b', 'c']);
    expect(followingIds(C(doc()), 'a', true).sort()).toEqual(['a', 'b']);
  });
});
