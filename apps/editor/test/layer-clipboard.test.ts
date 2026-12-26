// Copying and pasting layers (plan K13.1): a group copied with what it holds, its links followed, pasted at the same
// place at the playhead, at its own times, or about a point; into its own group when it came from it.

import { describe, expect, it } from 'vitest';
import { applyOps, type TrammeDoc } from '@tramme/core';
import { editorRegistry } from '../src/vocabulary.ts';
import { fragmentOf, pasteFragmentOps } from '../src/layer-clipboard.ts';
import { editPlan } from '../src/ui/timeline/shortcuts.ts';

const reg = editorRegistry();
const doc = (): TrammeDoc => ({ schema: 'tramme/1', meta: { title: 'k' }, root: 'm', tokens: {}, assets: {}, compositions: { m: { name: 'M', width: 400, height: 300, fps: 10, duration: 4, order: ['g', 'solo', 'box'], layers: {
  g: { type: 'group', in: 1, out: 3, transform: { position: [100, 100] }, children: ['a', 'b'] },
  a: { type: 'shape.rect', in: 1, out: 3, transform: { position: { $k: [{ t: 1, v: [0, 0] }, { t: 2, v: [50, 0] }] } }, props: {} },
  b: { type: 'shape.rect', in: 1, out: 3, clip: 'a', link: 'pair', props: {} },
  solo: { type: 'shape.rect', link: 'pair', transform: { position: [300, 200] }, props: {} },
  box: { type: 'group', children: ['inner'] }, inner: { type: 'shape.rect', transform: { position: [10, 10] }, props: {} },
} } } } as unknown as TrammeDoc);

describe('copying and pasting layers (plan K13.1)', () => {
  it('keeps a group with what it holds, its links to layers left behind dropped', () => {
    const f = fragmentOf(doc(), 'm', ['g', 'a'], { x: 50, y: 50, w: 100, h: 100 })!;
    expect(f.tops).toEqual(['g']);
    expect(Object.keys(f.layers).sort()).toEqual(['a', 'b', 'g']);
    expect(f.layers.b.link).toBeUndefined();
    expect(f.parents).toEqual({ g: null });
  });
  it('pastes it under fresh ids, its children and clip followed, at the playhead', () => {
    const d0 = doc(), f = fragmentOf(d0, 'm', ['g'])!;
    const r = pasteFragmentOps(d0, 'm', f, reg, { time: 2 });
    const d = applyOps(d0, r.ops).doc, c = d.compositions.m, g2 = c.layers[r.copies[0]];
    expect(c.order[c.order.length - 1]).toBe(r.copies[0]);
    expect(g2.children!.every((k) => !['a', 'b'].includes(k) && c.layers[k])).toBe(true);
    const [a2, b2] = g2.children!.map((k) => c.layers[k]);
    expect(b2.clip).toBe(g2.children![0]);
    // a second later: times and keys moved, the composition long enough
    expect([g2.in, g2.out]).toEqual([2, 4]);
    expect((a2.transform!.position as { $k: { t: number }[] }).$k.map((k) => k.t)).toEqual([2, 3]);
    expect(c.duration).toBe(4);
    // the originals untouched
    expect(c.layers.g.children).toEqual(['a', 'b']);
  });
  it('pastes at its own times in place, or with its box centred on a point', () => {
    const d0 = doc(), f = fragmentOf(d0, 'm', ['g', 'solo'], { x: 50, y: 50, w: 300, h: 200 })!;
    const same = applyOps(d0, pasteFragmentOps(d0, 'm', f, reg).ops).doc.compositions.m;
    const top = same.order.slice(-2).map((id) => same.layers[id]);
    expect(top[0].in).toBe(1);
    expect(top[1].transform!.position).toEqual([300, 200]);
    // the box's middle (200, 150) to (100, 100): 100 left and 50 up
    const here = applyOps(d0, pasteFragmentOps(d0, 'm', f, reg, { at: [100, 100] }).ops).doc.compositions.m;
    const moved = here.order.slice(-2).map((id) => here.layers[id].transform!.position);
    expect(moved).toEqual([[0, 50], [200, 150]]);
    // the two copies keep their link to each other, under a link of their own
    const linked = here.order.slice(-2).map((id) => here.layers[id]);
    expect(linked[1].link).toBeTruthy();
  });
  it('pastes a layer back into its own group', () => {
    const d0 = doc(), f = fragmentOf(d0, 'm', ['inner'])!;
    const d = applyOps(d0, pasteFragmentOps(d0, 'm', f, reg, { at: [0, 0] }).ops).doc.compositions.m;
    expect(d.layers.box.children!.length).toBe(2);
    // inside its group it is not moved about the point
    expect(d.layers[d.layers.box.children![1]].transform!.position).toEqual([10, 10]);
  });
  it('copies a group from the editing keys, and pastes it where there are no tracks', () => {
    const d0 = doc(), env = { doc: d0, compId: 'm', selection: ['g'], time: 0, clipboard: null, reg };
    const copied = editPlan('copy', env)!.copied!;
    expect(copied.fragment!.tops).toEqual(['g']);
    const plan = editPlan('paste', { ...env, clipboard: copied })!;
    const c = applyOps(d0, plan.ops).doc.compositions.m;
    expect(c.layers[plan.select![0]].children!.length).toBe(2);
    expect(editPlan('pasteInPlace', { ...env, clipboard: copied })!.label).toBe('Paste in place');
  });
});

describe('a group with no place of its own (plan K13.1)', () => {
  it('is moved from the origin when pasted about a point', async () => {
    const { fragmentOf: frag, pasteFragmentOps: paste } = await import('../src/layer-clipboard.ts');
    const d0 = { schema: 'tramme/1', meta: { title: 'k' }, root: 'm', tokens: {}, assets: {}, compositions: { m: { name: 'M', width: 400, height: 300, fps: 10, duration: 4, order: ['g'], layers: { g: { type: 'group', children: ['a'] }, a: { type: 'shape.rect', transform: { position: [100, 100] }, props: {} } } } } } as unknown as TrammeDoc;
    const f = frag(d0, 'm', ['g'], { x: 50, y: 50, w: 100, h: 100 })!;
    const c = applyOps(d0, paste(d0, 'm', f, reg, { at: [300, 200] }).ops).doc.compositions.m;
    expect(c.layers[c.order[1]].transform!.position).toEqual([200, 100]);
  });
});
