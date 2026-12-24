// The layer menu's operations (plan C23): group and ungroup, lock, the stacking order, aligning,
// resetting the transform, replacing the media, and a layer kept as a preset that fits any film.
import { describe, expect, it } from 'vitest';
import { applyOps, presetLayerOf, presetOfLayer, type TrammeDoc } from '@tramme/core';
import { builtinRegistry } from '@tramme/nodes';
import { newProject } from '@tramme/project';
import { arrangeOps, groupOps, lockOps, replaceMediaOps, resetTransformOps, ungroupOps } from '../src/layer-ops.ts';
import { alignMoves } from '../src/move-many.ts';

const reg = builtinRegistry();
const film = () => {
  const doc = newProject({ name: 'L', width: 1920, height: 1080, fps: 30, duration: 4 }).doc as TrammeDoc;
  const c = doc.compositions[doc.root];
  c.layers = {
    a: { type: 'shape.rect', props: { size: [10, 10] } }, b: { type: 'shape.rect', props: { size: [10, 10] } },
    c: { type: 'shape.rect', props: { size: [10, 10] } }, d: { type: 'shape.rect', props: { size: [10, 10] } },
    pic: { type: 'image', transform: { position: [100, 100], scale: [2, 2], rotation: 30, opacity: 0.5 }, props: { image: 'one', size: [100, 100] } },
  } as never;
  c.order = ['a', 'b', 'c', 'd', 'pic'];
  doc.assets.one = { type: 'image', src: 'assets/one.png' };
  doc.assets.two = { type: 'image', src: 'assets/two.png' };
  doc.assets.song = { type: 'audio', src: 'assets/song.wav' };
  return doc;
};
const run = (doc: TrammeDoc, ops: unknown[]) => applyOps(doc, ops as never).doc;
const order = (doc: TrammeDoc) => doc.compositions[doc.root].order;

describe('the layer menu', () => {
  it('groups layers where the highest was, and ungroups them back in place', () => {
    const doc = film(), g = groupOps(doc, doc.root, ['b', 'd'], 'Group')!;
    const grouped = run(doc, g.ops);
    expect(order(grouped)).toEqual(['a', 'c', g.group, 'pic']);
    expect(grouped.compositions[doc.root].layers[g.group].children).toEqual(['b', 'd']);
    const u = ungroupOps(grouped, doc.root, g.group)!;
    expect(order(run(grouped, u.ops))).toEqual(['a', 'c', 'b', 'd', 'pic']);
    const moved = run(grouped, [{ op: 'add', path: `/compositions/${doc.root}/layers/${g.group}/transform`, value: { position: [10, 0] } }]);
    expect(ungroupOps(moved, doc.root, g.group)).toBeNull();
  });

  it('moves layers in their stack: one step, or to the top or the bottom, their order kept', () => {
    const doc = film();
    expect(order(run(doc, arrangeOps(doc, doc.root, ['a'], 'forward')))).toEqual(['b', 'a', 'c', 'd', 'pic']);
    expect(order(run(doc, arrangeOps(doc, doc.root, ['b', 'c'], 'front')))).toEqual(['a', 'd', 'pic', 'b', 'c']);
    expect(order(run(doc, arrangeOps(doc, doc.root, ['c', 'pic'], 'back')))).toEqual(['c', 'pic', 'a', 'b', 'd']);
    expect(order(run(doc, arrangeOps(doc, doc.root, ['b', 'c'], 'backward')))).toEqual(['b', 'c', 'a', 'd', 'pic']);
    expect(arrangeOps(doc, doc.root, ['pic'], 'forward')).toEqual([]);
  });

  it('locks, and unlocks when all are locked', () => {
    const doc = film(), locked = run(doc, lockOps(doc, doc.root, ['a', 'b']));
    expect(['a', 'b'].map((id) => locked.compositions[doc.root].layers[id].locked)).toEqual([true, true]);
    const open = run(locked, lockOps(locked, doc.root, ['a', 'b']));
    expect(open.compositions[doc.root].layers.a.locked).toBeUndefined();
  });

  it('resets the transform but keeps the place, and replaces a medium by one of its kind', () => {
    const doc = film(), reset = run(doc, resetTransformOps(doc, doc.root, ['pic']));
    expect(reset.compositions[doc.root].layers.pic.transform).toEqual({ position: [100, 100] });
    expect(run(doc, replaceMediaOps(doc, doc.root, 'pic', 'two')).compositions[doc.root].layers.pic.props!.image).toBe('two');
    expect(replaceMediaOps(doc, doc.root, 'pic', 'song')).toEqual([]);
  });

  it('aligns one layer to the frame, several to the box around them', () => {
    expect(alignMoves([{ x: 100, y: 50, w: 200, h: 100 }], 'right', { width: 1920, height: 1080 })).toEqual([[1620, 0]]);
    expect(alignMoves([{ x: 100, y: 50, w: 200, h: 100 }, { x: 500, y: 300, w: 100, h: 100 }], 'top', { width: 1920, height: 1080 })).toEqual([[0, 0], [0, -250]]);
    expect(alignMoves([{ x: 0, y: 0, w: 100, h: 100 }], 'hcenter', { width: 1920, height: 1080 })).toEqual([[910, 0]]);
  });

  it('keeps a layer as a preset that lands at the same share of another film', () => {
    const layer = { type: 'shape.ellipse', transform: { position: [480, 270] }, props: { size: [540, 540], fill: '#fff' }, effects: [{ id: 'g', type: 'fx.glow', props: { radius: 27 } }] } as never;
    const p = presetOfLayer(layer, { width: 1920, height: 1080 }, reg, 'my-dot', 'Dot');
    expect(p.relative).toBe(true);
    expect(p.layer!.transform!.position).toEqual([0.25, 0.25]);
    const portrait = presetLayerOf(p, { width: 1080, height: 1920 }, reg);
    expect([portrait.transform!.position, portrait.props!.size, portrait.effects![0].props!.radius]).toEqual([[270, 480], [540, 540], 27]);
  });
});
