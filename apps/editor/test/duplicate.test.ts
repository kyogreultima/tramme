// Duplicating copies the whole selection (plan C12): every top layer with what it holds, each copy
// above its layer, in order, the links between the copies following them, in one step.

import { describe, expect, it } from 'vitest';
import { applyOps, type TrammeDoc } from '@tramme/core';
import { builtinRegistry } from '@tramme/nodes';
import { newProject } from '@tramme/project';
import { duplicateOps } from '../src/model.ts';

const reg = builtinRegistry();
const project = () => {
  const doc = newProject({ name: 'D', width: 1920, height: 1080, fps: 30, duration: 6 }).doc as TrammeDoc;
  const c = doc.compositions[doc.root];
  c.layers = {
    shape: { type: 'shape.rect', props: { size: [100, 100] } },
    word: { type: 'text', clip: 'shape', props: { text: 'Hi' }, effects: [{ id: 'm', type: 'fx.matte', props: { source: 'shape' } }] },
    group: { type: 'group', children: ['inner'] },
    inner: { type: 'shape.ellipse', props: { size: [50, 50] } },
    clipV: { type: 'shape.rect', link: 'L1', props: { size: [10, 10] } },
    clipA: { type: 'audio', link: 'L1' },
    alone: { type: 'shape.rect', link: 'L2', props: { size: [10, 10] } },
    partner: { type: 'audio', link: 'L2' },
  } as never;
  c.order = ['shape', 'word', 'group', 'clipV', 'clipA', 'alone', 'partner'];
  return doc;
};

describe('duplicating a selection', () => {
  it('copies every top layer, each above its own, in order, in one step', () => {
    const doc = project();
    const { ops, copies } = duplicateOps(doc, doc.root, ['shape', 'word', 'group', 'inner'], reg, (n) => `${n} copy`);
    const next = applyOps(doc, ops).doc, c = next.compositions[next.root];
    expect(copies).toHaveLength(3);
    expect(c.order.slice(0, 6)).toEqual(['shape', copies[0], 'word', copies[1], 'group', copies[2]]);
    // the group's copy holds a copy of what it holds
    expect(c.layers[copies[2]].children).toHaveLength(1);
    expect(c.layers[copies[2]].children![0]).not.toBe('inner');
  });

  it('points the copies at each other: a clip, a matte; a link only when both of its layers are copied', () => {
    const doc = project();
    const { ops, copies } = duplicateOps(doc, doc.root, ['shape', 'word', 'clipV', 'clipA', 'alone'], reg, (n) => `${n} copy`);
    const c = applyOps(doc, ops).doc.compositions[doc.root];
    const [shape2, word2, v2, a2, alone2] = copies;
    expect(c.layers[word2].clip).toBe(shape2);
    const matte = c.layers[word2].effects!.find((e) => e.type === 'fx.matte')!;
    expect(matte.props!.source).toBe(shape2);
    expect(c.layers[v2].link).toBeTruthy();
    expect(c.layers[v2].link).toBe(c.layers[a2].link);
    expect(c.layers[v2].link).not.toBe('L1');
    expect(c.layers[alone2].link).toBeUndefined();
    // the originals keep theirs
    expect(c.layers.word.clip).toBe('shape');
  });

  it('keeps a link to a layer that was not copied', () => {
    const doc = project();
    const { ops, copies } = duplicateOps(doc, doc.root, ['word'], reg, (n) => `${n} copy`);
    const c = applyOps(doc, ops).doc.compositions[doc.root];
    expect(c.layers[copies[0]].clip).toBe('shape');
    expect(c.layers[copies[0]].name).toBe('word copy');
  });
});
