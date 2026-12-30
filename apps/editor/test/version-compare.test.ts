// Two versions compared (plan S8.2): the layers of an older version that the film lacks or holds otherwise, and one of
// them taken back with its media, its nested composition and a group's layers, in its place, a clip the film lacks let go.

import { describe, expect, it } from 'vitest';
import { applyOps, validate, type TrammeDoc } from '@tramme/core';
import { builtinRegistry } from '@tramme/nodes';
import { newProject } from '@tramme/project';
import { changedLayers, takeLayer } from '../src/version-compare.ts';

function film(): TrammeDoc {
  const { doc } = newProject({ name: 'Film', width: 640, height: 360, fps: 30, duration: 4 });
  const c = doc.compositions[doc.root];
  doc.assets.photo = { type: 'image', src: 'assets/photo.png' };
  doc.compositions.inner = { name: 'Inner', width: 640, height: 360, fps: 30, duration: 4, layers: { pic: { type: 'image', name: 'Picture', props: { image: 'photo', size: [640, 360] } } }, order: ['pic'] } as never;
  c.layers = {
    bg: { type: 'shape.rect', name: 'Background', props: { size: [640, 360], fill: '#101010' } },
    box: { type: 'shape.rect', name: 'Box', clip: 'holder', props: { size: [100, 100], fill: '#2EC4B6' } },
    holder: { type: 'shape.ellipse', name: 'Holder', props: { size: [120, 120], fill: '#FFFFFF' } },
    pair: { type: 'group', name: 'Pair', children: ['p1', 'p2'], props: {} },
    p1: { type: 'shape.rect', name: 'One', props: { size: [20, 20], fill: '#FF9F1C' } },
    p2: { type: 'shape.rect', name: 'Two', props: { size: [20, 20], fill: '#FF9F1C' } },
    nested: { type: 'comp', name: 'Nested', props: { comp: 'inner' } },
    title: { type: 'text', name: 'Title', props: { text: 'Hello', size: 48 } },
  } as never;
  c.order = ['bg', 'holder', 'box', 'nested', 'pair', 'title'];
  return doc;
}

describe('comparing with an older version', () => {
  const old = film();
  // now: the box changed, the nested picture, its composition and its media gone, the holder and the pair gone
  const now = structuredClone(old);
  const c = now.compositions[now.root];
  const box = () => c.layers.box as unknown as { clip?: string; props: { fill: string } };
  box().props.fill = '#E71D36';
  delete box().clip;
  for (const id of ['nested', 'holder', 'pair', 'p1', 'p2']) delete c.layers[id];
  delete now.compositions.inner; delete now.assets.photo;
  c.order = ['bg', 'box', 'title'];
  const reg = builtinRegistry();

  it('lists what the film lacks and what it holds otherwise, in the older order', () => {
    expect(changedLayers(now, old)).toEqual([
      { id: 'holder', name: 'Holder', state: 'gone' },
      { id: 'box', name: 'Box', state: 'changed' },
      { id: 'nested', name: 'Nested', state: 'gone' },
      { id: 'pair', name: 'Pair', state: 'gone' },
    ]);
  });

  it('takes a changed layer back in place, letting go of a clip the film lacks', () => {
    const doc = applyOps(now, takeLayer(now, old, old.root, 'box')).doc;
    const back = doc.compositions[doc.root].layers.box as unknown as { clip?: string; props: { fill: string } };
    expect(back.props.fill).toBe('#2EC4B6');
    expect(back.clip).toBeUndefined();
    expect(doc.compositions[doc.root].order).toEqual(['bg', 'box', 'title']);
    expect(validate(doc, reg)).toEqual([]);
  });

  it('takes a gone layer back where it stood, with its composition and its media', () => {
    const doc = applyOps(now, takeLayer(now, old, old.root, 'nested')).doc;
    expect(doc.compositions[doc.root].order).toEqual(['bg', 'box', 'nested', 'title']);
    expect(doc.compositions.inner).toEqual(old.compositions.inner);
    expect(doc.assets.photo).toEqual(old.assets.photo);
    expect(validate(doc, reg)).toEqual([]);
    // nothing else of the older version comes with it
    expect(doc.compositions[doc.root].layers.holder).toBeUndefined();
    expect(changedLayers(doc, old).map((x) => x.id)).toEqual(['holder', 'box', 'pair']);
  });

  it("takes a group back with its layers", () => {
    const doc = applyOps(now, takeLayer(now, old, old.root, 'pair')).doc;
    const layers = doc.compositions[doc.root].layers;
    expect(layers.pair.children).toEqual(['p1', 'p2']);
    expect(layers.p1).toEqual(old.compositions[old.root].layers.p1);
    expect(doc.compositions[doc.root].order).toEqual(['bg', 'box', 'pair', 'title']);
    expect(validate(doc, reg)).toEqual([]);
  });
});
