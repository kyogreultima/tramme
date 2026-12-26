// Locking, hiding and drawing alone (plan K9): what is locked and why, everything unlocked, layers hidden or shown,
// and the document the preview draws with only some layers.

import { describe, expect, it } from 'vitest';
import { applyOps, type TrammeDoc } from '@tramme/core';
import { hideOps, isolatedDoc, layerLocked, lockReason, unlockAllOps } from '../src/layer-ops.ts';

const doc = (): TrammeDoc => ({ schema: 'tramme/1', meta: { title: 'k' }, root: 'm', tokens: {}, assets: {}, compositions: { m: { name: 'M', width: 100, height: 100, fps: 10, duration: 2, order: ['g', 'c', 'v'], tracks: [{ id: 'tv', kind: 'video', locked: true }], layers: {
  g: { type: 'group', locked: true, children: ['a', 'b'] }, a: { type: 'shape.rect', props: {} }, b: { type: 'shape.rect', props: {} },
  c: { type: 'shape.rect', props: {} }, v: { type: 'shape.rect', track: 'tv', props: {} },
} } } } as unknown as TrammeDoc);

describe('locked, hidden and alone (plan K9)', () => {
  it('says which layer holds a lock, a group\'s included, and when a track does', () => {
    const c = doc().compositions.m;
    expect(layerLocked(c, 'a')).toBe('g');
    expect(layerLocked(c, 'c')).toBeNull();
    expect(lockReason(c, ['c', 'a'])).toEqual({ kind: 'layer', id: 'g' });
    expect(lockReason(c, ['v'])).toEqual({ kind: 'track' });
    expect(lockReason(c, ['c'])).toBeNull();
  });
  it('unlocks every layer at once, the tracks left as they are', () => {
    const d = applyOps(doc(), unlockAllOps(doc(), 'm')).doc;
    expect(Object.values(d.compositions.m.layers).some((l) => l.locked)).toBe(false);
    expect(d.compositions.m.tracks![0].locked).toBe(true);
  });
  it('hides the chosen layers, or shows them again when all are hidden', () => {
    const once = applyOps(doc(), hideOps(doc(), 'm', ['a', 'c'])).doc;
    expect([once.compositions.m.layers.a.visible, once.compositions.m.layers.c.visible]).toEqual([false, false]);
    const twice = applyOps(once, hideOps(once, 'm', ['a', 'c'])).doc;
    expect([twice.compositions.m.layers.a.visible, twice.compositions.m.layers.c.visible]).toEqual([undefined, undefined]);
  });
  it('draws a layer alone with its group around it, the document itself untouched', () => {
    const d = doc(), alone = isolatedDoc(d, 'm', ['a']), L = alone.compositions.m.layers;
    expect([L.g.visible, L.a.visible, L.b.visible, L.c.visible, L.v.visible]).toEqual([undefined, undefined, false, false, false]);
    expect(d.compositions.m.layers.b.visible).toBeUndefined();
    // a group alone keeps what is inside it
    const g = isolatedDoc(d, 'm', ['g']).compositions.m.layers;
    expect([g.a.visible, g.b.visible, g.c.visible]).toEqual([undefined, undefined, false]);
    expect(isolatedDoc(d, 'm', ['gone'])).toBe(d);
  });
});
