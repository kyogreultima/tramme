// plan F9.3: a colour look on a layer, named after itself: its amount read and changed, put on again in place, taken off, put on every shot
import { describe, expect, it } from 'vitest';
import { applyOps, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import { appliedLooks, colourLooks, lookAmountOps, lookEverywhereOps, putLookOps, withoutLookOps } from '../src/look-stack.ts';
import { shelfEntries, shelfOps } from '../src/shelf.ts';
import { editorRegistry } from '../src/vocabulary.ts';

const reg = editorRegistry(), looks = colourLooks(reg);
const warm = looks.get('look-warm-film')!, noir = looks.get('look-noir')!;

function film(): TrammeDoc {
  const doc = newProject({ name: 'Looks', width: 1920, height: 1080, fps: 30, duration: 6 }).doc;
  doc.assets.clip = { type: 'video', src: 'assets/clip.mp4' } as never;
  doc.assets.pic = { type: 'image', src: 'assets/pic.png' } as never;
  const c = doc.compositions[doc.root];
  c.layers.a = { type: 'video', props: { video: 'clip' }, effects: [{ id: 'mine', type: 'fx.grade', props: { tint: 0.1 } }] } as never;
  c.layers.b = { type: 'image', props: { image: 'pic' } } as never;
  c.layers.t = { type: 'text', props: { text: 'Hi' } } as never;
  c.order.push('a', 'b', 't');
  doc.compositions.inner = { name: 'Inner', width: 640, height: 360, fps: 30, duration: 2, layers: { c: { type: 'image', props: { image: 'pic' } } as never }, order: ['c'] } as never;
  return doc;
}
const layer = (doc: TrammeDoc, id: string, comp = doc.root) => doc.compositions[comp].layers[id];

describe('a colour look on a layer', () => {
  it('is put on named after itself, after the layer\'s own effects, and read back in full', () => {
    const doc = applyOps(film(), putLookOps(film(), film().root, ['a'], warm, 1, reg)).doc;
    expect(layer(doc, 'a').effects!.map((e) => e.id)).toEqual(['mine', 'look-warm-film-grade', 'look-warm-film-film']);
    expect(appliedLooks(layer(doc, 'a'), looks)).toEqual([{ name: 'look-warm-film', at: [1, 2], amount: 1 }]);
  });

  it('changes its amount in place: the grade mixed, the film texture scaled, read back the same', () => {
    let doc = film();
    doc = applyOps(doc, putLookOps(doc, doc.root, ['a'], warm, 1, reg)).doc;
    doc = applyOps(doc, lookAmountOps(doc, doc.root, 'a', 'look-warm-film', 0.5, reg)).doc;
    const [, grade, grain] = layer(doc, 'a').effects!;
    expect(grade.props).toMatchObject({ strength: 0.5, temperature: 0.25 });
    expect(grain.props).toMatchObject({ halation: 0.2, bloom: 0.05, grain: 0.15 });
    expect(appliedLooks(layer(doc, 'a'), looks)[0].amount).toBe(0.5);
  });

  it('put on again replaces itself where it was, beside another look', () => {
    let doc = film();
    doc = applyOps(doc, putLookOps(doc, doc.root, ['a'], warm, 1, reg)).doc;
    doc = applyOps(doc, putLookOps(doc, doc.root, ['a'], noir, 1, reg)).doc;
    doc = applyOps(doc, putLookOps(doc, doc.root, ['a'], warm, 0.3, reg)).doc;
    expect(layer(doc, 'a').effects!.map((e) => e.id)).toEqual(['mine', 'look-warm-film-grade', 'look-warm-film-film', 'look-noir-grade', 'look-noir-vignette']);
    expect(appliedLooks(layer(doc, 'a'), looks).map((x) => [x.name, x.amount])).toEqual([['look-warm-film', 0.3], ['look-noir', 1]]);
  });

  it('is taken off alone, the layer\'s own effects kept', () => {
    let doc = film();
    doc = applyOps(doc, putLookOps(doc, doc.root, ['a'], warm, 1, reg)).doc;
    doc = applyOps(doc, putLookOps(doc, doc.root, ['a'], noir, 1, reg)).doc;
    doc = applyOps(doc, withoutLookOps(doc, doc.root, 'a', 'look-warm-film', looks)).doc;
    expect(layer(doc, 'a').effects!.map((e) => e.id)).toEqual(['mine', 'look-noir-grade', 'look-noir-vignette']);
  });

  it('goes on every video and image layer of the film, in every composition, as one change undone at once', () => {
    const start = film();
    const { doc, inverse } = applyOps(start, lookEverywhereOps(start, noir, 0.6, reg));
    for (const [id, comp] of [['a', doc.root], ['b', doc.root], ['c', 'inner']]) expect(appliedLooks(layer(doc, id, comp), looks), id).toEqual([expect.objectContaining({ name: 'look-noir', amount: 0.6 })]);
    expect(layer(doc, 't').effects).toBeUndefined();
    expect(applyOps(doc, inverse).doc).toEqual(start);
  });

  it('is what the library puts on the chosen layers', async () => {
    const start = film(), e = shelfEntries(reg).find((x) => x.id === 'preset:look-noir')!;
    const r = await shelfOps(e, { doc: start, compId: start.root, selection: ['b'], time: 0, reg });
    expect('ops' in r).toBe(true);
    const doc = applyOps(start, (r as unknown as { ops: never[] }).ops).doc;
    expect(appliedLooks(layer(doc, 'b'), looks)).toEqual([{ name: 'look-noir', at: [0, 1], amount: 1 }]);
    expect(await shelfOps(e, { doc: start, compId: start.root, selection: [], time: 0, reg })).toEqual({ needs: 'selection' });
  });
});
