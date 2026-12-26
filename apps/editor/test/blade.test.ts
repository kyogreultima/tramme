// The blade and the clips that follow one (plan L17.1).

import { describe, expect, it } from 'vitest';
import { applyOps, type TrammeDoc } from '@tramme/core';
import { bladeOps, closeGapsOps, followingIds, sceneMarkersOps } from '../src/blade.ts';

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

describe('the gaps closed and the scenes named (plan L17.3)', () => {
  const seq = (): TrammeDoc => ({
    schema: 'tramme/1', meta: { title: 'g' }, root: 'm', tokens: {}, assets: {},
    compositions: { m: { name: 'M', width: 100, height: 100, fps: 10, duration: 30,
      tracks: [{ id: 'v1', kind: 'video' }, { id: 'a1', kind: 'audio' }],
      order: ['a', 'b', 'c', 'sa', 'sb'], layers: {
        a: { type: 'shape.rect', track: 'v1', in: 1, out: 3, props: {} },
        b: { type: 'shape.rect', track: 'v1', link: 'k', in: 5, out: 7, props: {} },
        c: { type: 'shape.rect', track: 'v1', in: 10, out: 12, props: {} },
        sa: { type: 'shape.rect', track: 'a1', in: 2, out: 4, props: {} },
        sb: { type: 'shape.rect', track: 'a1', link: 'k', in: 5, out: 7, props: {} },
      } } },
  } as unknown as TrammeDoc);
  const at = (d: TrammeDoc) => Object.fromEntries(Object.entries(d.compositions.m.layers).map(([id, l]) => [id, [l.in, l.out]]));
  it('on one track, each clip pulled back to the one before, its linked sound following', () => {
    const d = applyOps(seq(), closeGapsOps(seq(), 'm', 'v1')).doc;
    expect(at(d)).toEqual({ a: [1, 3], b: [3, 5], c: [5, 7], sa: [2, 4], sb: [3, 5] });
  });
  it('on every track, only the times where nothing plays are taken out', () => {
    const d = applyOps(seq(), closeGapsOps(seq(), 'm')).doc;
    // 1..4 plays (a, sa), 4..5 is empty, 5..7 plays, 7..10 is empty
    expect(at(d)).toEqual({ a: [1, 3], b: [4, 6], c: [6, 8], sa: [2, 4], sb: [4, 6] });
  });
  it('a locked clip stays, and what follows closes up against it', () => {
    const d0 = seq();
    d0.compositions.m.layers.b.locked = true;
    const d = applyOps(d0, closeGapsOps(d0, 'm', 'v1')).doc;
    expect([at(d).b, at(d).c]).toEqual([[5, 7], [7, 9]]);
  });
  it('names the scenes of a clip inside the part it plays', () => {
    const d0 = seq();
    Object.assign(d0.compositions.m.layers.c, { type: 'video', props: { video: 'v', start: 4 } });
    const shots = [{ from: 0, to: 3 }, { from: 3, to: 4.5 }, { from: 4.5, to: 5.2 }, { from: 5.2, to: 9 }];
    const d = applyOps(d0, sceneMarkersOps(d0, 'm', 'c', shots, (n) => `Scene ${n}`)).doc;
    expect(d.compositions.m.layers.c.markers!.map((m) => [m.t, m.label])).toEqual([[0, 'Scene 1'], [0.5, 'Scene 2'], [1.2, 'Scene 3']]);
    // asked again: no marker twice
    expect(sceneMarkersOps(d, 'm', 'c', shots, (n) => `Scene ${n}`)).toEqual([]);
  });
});
