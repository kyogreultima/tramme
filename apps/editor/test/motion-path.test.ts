// A layer's path in the picture (plan K8.2).
import { describe, expect, it } from 'vitest';
import { applyOps, Evaluator, validate, type TrammeDoc, type Vec2 } from '@tramme/core';
import { newProject } from '@tramme/project';
import { addKeyOps, bendOps, defaultBend, draggedBend, moveKeyOps, nearestDot, pathTimes, positionKeys } from '../src/motion-path.ts';
import { editorRegistry } from '../src/vocabulary.ts';

const reg = editorRegistry();
function film(): TrammeDoc {
  const doc = newProject({ name: 'Path', width: 1280, height: 720, fps: 10, duration: 3 }).doc;
  doc.compositions.main.layers.a = { type: 'shape.rect', transform: { position: { $k: [{ t: 0, v: [100, 300] }, { t: 1, v: [400, 100] }, { t: 2, v: [700, 300] }] } }, props: { size: [40, 40] } } as never;
  doc.compositions.main.order.push('a');
  return doc;
}

describe('a path in the picture', () => {
  it('reads keyed positions only, and the frames between the ends', () => {
    const doc = film();
    expect(positionKeys(doc, 'main', 'a')).toHaveLength(3);
    doc.compositions.main.layers.b = { type: 'shape.rect', transform: { position: { $expr: '[0, 0]' } }, props: {} } as never;
    expect(positionKeys(doc, 'main', 'b')).toBeNull();
    expect(pathTimes(positionKeys(doc, 'main', 'a')!, 10)).toHaveLength(21);
  });
  it('moves a key, pulls out its tangents and takes them back, each a change undone in one', () => {
    let doc = film();
    const m = applyOps(doc, moveKeyOps('main', 'a', 1, [420.04, 80]));
    expect((m.doc.compositions.main.layers.a.transform!.position as any).$k[1].v).toEqual([420, 80]);
    expect(applyOps(m.doc, m.inverse).doc).toEqual(doc);
    const keys = positionKeys(doc, 'main', 'a')!;
    const b = defaultBend(keys, 1);
    // along the line from the first key to the third: level, a third of each side's distance
    expect(b.out![1]).toBeCloseTo(0, 6);
    expect(b.out![0]).toBeCloseTo(Math.hypot(300, 200) / 3, 6);
    expect(b.in![0]).toBeCloseTo(-Math.hypot(300, 200) / 3, 6);
    expect(defaultBend(keys, 0).in).toBeUndefined();
    doc = applyOps(doc, bendOps(doc, 'main', 'a', 1, b)).doc;
    expect(validate(doc, reg)).toEqual([]);
    // the key's place kept, the middle of the way rounded
    const ev = new Evaluator(doc, reg);
    expect(ev.layerAt('a', 1, 'main')!.transform.position).toEqual([400, 100]);
    expect(applyOps(doc, bendOps(doc, 'main', 'a', 1, null)).doc).toEqual(film());
  });
  it('keeps a smooth key smooth when one handle is dragged, unless broken', () => {
    const b = draggedBend({ in: [-60, 0], out: [60, 0] }, 'out', [0, 30]);
    expect(b.out).toEqual([0, 30]);
    expect(b.in![0]).toBeCloseTo(0, 6);
    expect(b.in![1]).toBeCloseTo(-60, 6);
    expect(draggedBend({ in: [-60, 0], out: [60, 0] }, 'out', [0, 30], true).in).toEqual([-60, 0]);
  });
  it('adds a key on the path where the layer is then', () => {
    const doc = film(), ev = new Evaluator(doc, reg);
    const dots = pathTimes(positionKeys(doc, 'main', 'a')!, 10).map((t) => ({ t, p: ev.layerAt('a', t, 'main')!.transform.position as Vec2 }));
    const hit = nearestDot(dots, [252, 202])!;
    expect(hit.t).toBeCloseTo(0.5, 6);
    const after = applyOps(doc, addKeyOps(doc, 'main', 'a', hit.t, hit.p)).doc;
    expect((after.compositions.main.layers.a.transform!.position as any).$k.map((k: any) => k.t)).toEqual([0, 0.5, 1, 2]);
    expect(new Evaluator(after, reg).layerAt('a', 0.25, 'main')!.transform.position).toEqual(ev.layerAt('a', 0.25, 'main')!.transform.position);
  });
});

describe('following a path (plan K8.3)', () => {
  it('puts the modifier on the position, or points the one there at the new path', async () => {
    const { followPathOps } = await import('../src/motion-path.ts');
    const { applyOps } = await import('@tramme/core');
    const doc = { schema: 'tramme/1', meta: { title: 'f' }, root: 'm', tokens: {}, assets: {}, compositions: { m: { name: 'M', width: 100, height: 100, fps: 10, duration: 1, order: ['r', 's', 'a'], layers: { r: { type: 'shape.path', props: {} }, s: { type: 'shape.path', props: {} }, a: { type: 'shape.rect', transform: { position: [5, 5] }, props: {} } } } } } as any;
    const once = applyOps(doc, followPathOps(doc, 'm', 'a', 'r')).doc;
    expect(once.compositions.m.layers.a.transform.position.$mod).toEqual([{ type: 'path', along: 'r' }]);
    const twice = applyOps(once, followPathOps(once, 'm', 'a', 's')).doc;
    expect(twice.compositions.m.layers.a.transform.position.$mod).toEqual([{ type: 'path', along: 's' }]);
  });
});
