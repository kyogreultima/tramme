// Keys in a loop (plan L6): the loop modifier's new ways (going on, before the keys), set from the timeline, its turns drawn.

import { describe, expect, it } from 'vitest';
import { applyOps, Evaluator, type TrammeDoc } from '@tramme/core';
import { editorRegistry } from '../src/vocabulary.ts';
import { loopGhosts, loopOf, setLoopOps } from '../src/loops.ts';

const doc = (mod?: Record<string, unknown>): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 'l' }, root: 'm', tokens: {}, assets: {},
  compositions: { m: { name: 'M', width: 100, height: 100, fps: 10, duration: 10, order: ['a'], layers: { a: { type: 'shape.rect', transform: { rotation: { $k: [{ t: 2, v: 0 }, { t: 4, v: 90 }], ...(mod ? { $mod: [mod] } : {}) } }, props: {} } } } },
} as unknown as TrammeDoc);
const rot = (d: TrammeDoc, t: number) => Number(new Evaluator(d, editorRegistry()).value('a.transform.rotation', t, 'm'));
const path = '/compositions/m/layers/a/transform/rotation';

describe('keys in a loop (plan L6)', () => {
  it('goes on at the speed it ends with', () => {
    expect(rot(doc({ type: 'loop', mode: 'continue' }), 6)).toBeCloseTo(180, 0);
  });
  it('loops before the keys too', () => {
    const before = doc({ type: 'loop', mode: 'cycle', where: 'before' });
    expect(rot(before, 1)).toBeCloseTo(45, 3);
    expect(rot(before, 5)).toBe(90);
    const both = doc({ type: 'loop', mode: 'offset', where: 'both' });
    expect(rot(both, 1)).toBeCloseTo(-45, 3);
    expect(rot(both, 5)).toBeCloseTo(135, 3);
    expect(rot(doc({ type: 'loop', mode: 'pingpong', where: 'before' }), 1)).toBeCloseTo(45, 3);
  });
  it('sets, changes and takes away the loop from the property, its other modifiers kept', () => {
    let d = applyOps(doc(), setLoopOps(doc(), path, { mode: 'pingpong', where: 'both' })).doc;
    expect(loopOf(d, path)).toEqual({ index: 0, mode: 'pingpong', where: 'both' });
    d = applyOps(d, setLoopOps(d, path, { mode: 'cycle', where: 'after' })).doc;
    expect((d.compositions.m.layers.a.transform!.rotation as { $mod: unknown[] }).$mod).toEqual([{ type: 'loop', mode: 'cycle' }]);
    d = applyOps(d, setLoopOps(d, path, null)).doc;
    expect(loopOf(d, path)).toBeNull();
    expect((d.compositions.m.layers.a.transform!.rotation as { $mod?: unknown }).$mod).toBeUndefined();
  });
  it('draws the turns after and before the keys, none for going on', () => {
    const keys = [{ t: 2, v: 0 }, { t: 4, v: 90 }];
    expect(loopGhosts(keys, { mode: 'cycle', where: 'after' }, 8)).toEqual([6, 8]);
    expect(loopGhosts(keys, { mode: 'cycle', where: 'both' }, 8)).toEqual([0, 6, 8]);
    expect(loopGhosts(keys, { mode: 'continue', where: 'after' }, 8)).toEqual([]);
  });
});
