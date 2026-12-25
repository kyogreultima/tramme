// @vitest-environment happy-dom
// The animate tool and the Library's animations (plan F2.2): the tool lists, gives, staggers several
// layers and a group's children, follows the music for a beat and takes away; the Library offers each
// entrance, each exit and each loop, needs a chosen layer, and writes what the tool writes.

import { describe, expect, it } from 'vitest';
import { TEXT_ANIMATIONS } from '@tramme/core';
import { applyOps, motionOf, MOTION_ENTRANCES, MOTION_LOOPS, validate, type ToolContext, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import { editorRegistry } from '../src/vocabulary.ts';
import { animateOps, STAGGER } from '../src/motion-tool.ts';
import { searchShelf, shelfEntries, shelfOps } from '../src/shelf.ts';

const reg = editorRegistry();

function film(): TrammeDoc {
  const doc = newProject({ name: 'Motion', width: 1280, height: 720, fps: 30, duration: 4 }).doc;
  const c = doc.compositions[doc.root];
  c.layers.title = { type: 'text', name: 'Title', transform: { position: [640, 300] }, props: { text: 'Bonjour', size: 80 } };
  c.layers.one = { type: 'shape.rect', name: 'One', props: { size: [100, 100] } };
  c.layers.two = { type: 'shape.rect', name: 'Two', props: { size: [100, 100] } };
  c.layers.list = { type: 'group', name: 'List', children: ['one', 'two'] };
  c.layers.music = { type: 'audio', name: 'Music', props: {} } as never;
  c.order = ['music', 'list', 'title'];
  return doc;
}
const run = async (doc: TrammeDoc, input: Record<string, unknown>, selection: string[] = []) =>
  reg.tool('animate').tool.run(input, { doc, compId: doc.root, time: 0, selection, registry: reg } as unknown as ToolContext) as Promise<{ ops?: []; text: string }>;
const layer = (doc: TrammeDoc, id: string) => doc.compositions[doc.root].layers[id];

describe('the animate tool', () => {
  it('lists the animations when no kind is given', async () => {
    const r = await run(film(), {});
    for (const k of [...MOTION_ENTRANCES, ...MOTION_LOOPS]) expect(r.text).toContain(`- ${k} (`);
  });

  it('gives an entrance to the chosen layer, an exit and a loop beside it, and takes one away', async () => {
    let doc = film();
    doc = applyOps(doc, (await run(doc, { kind: 'rise', duration: 0.6 }, ['title'])).ops!).doc;
    doc = applyOps(doc, (await run(doc, { kind: 'fade', role: 'out' }, ['title'])).ops!).doc;
    doc = applyOps(doc, (await run(doc, { kind: 'pulse' }, ['title'])).ops!).doc;
    expect(validate(doc, reg)).toEqual([]);
    const m = motionOf(layer(doc, 'title'));
    expect([m.in?.kind, m.in?.settings.duration, m.out?.kind, m.loop?.kind]).toEqual(['rise', 0.6, 'fade', 'pulse']);
    doc = applyOps(doc, (await run(doc, { remove: true, role: 'out' }, ['title'])).ops!).doc;
    expect(motionOf(layer(doc, 'title')).out).toBeUndefined();
    await expect(run(doc, { kind: 'float', role: 'in' }, ['title'])).resolves.toBeTruthy();
    await expect(run(doc, { kind: 'nope' }, ['title'])).rejects.toThrow(/no such animation/);
    await expect(run(doc, { kind: 'fade' }, [])).rejects.toThrow(/choose a layer/);
  });

  it('animates a group\'s children one after another, and several layers apart', async () => {
    let doc = film();
    doc = applyOps(doc, (await run(doc, { kind: 'zoomIn', delay: 0.1 }, ['list'])).ops!).doc;
    expect(motionOf(layer(doc, 'list')).in).toBeUndefined();
    const delays = ['two', 'one'].map((id) => motionOf(layer(doc, id)).in?.settings.delay);
    expect(delays[0]).toBeCloseTo(0.1, 9);
    expect(delays[1]).toBeCloseTo(0.1 + STAGGER, 9);
    doc = applyOps(doc, (await run(doc, { kind: 'rise', stagger: 0.2, from: 'last' }, ['title', 'one'])).ops!).doc;
    expect(motionOf(layer(doc, 'one')).in?.settings.delay).toBe(0);
    expect(motionOf(layer(doc, 'title')).in?.settings.delay).toBeCloseTo(0.2, 9);
  });

  it('follows the composition\'s music for a beat', () => {
    const doc = film();
    const ops = animateOps(doc, doc.root, ['title'], { role: 'loop', kind: 'beat' }, reg);
    expect(motionOf(layer(applyOps(doc, ops).doc, 'title')).loop?.source).toBe('music');
  });
});

describe('the Library\'s animations', () => {
  const entries = shelfEntries(reg).filter((e) => e.category === 'animations');
  it('offers each entrance, each exit and each loop, found in French', () => {
    // the tab also holds the camera moves (plan F14.1), in their own folder
    expect(entries.filter((e) => e.action.kind === 'motion').length).toBe(MOTION_ENTRANCES.length * 2 + MOTION_LOOPS.length);
    // and the text animations (plan I5.3), each once, and the music presets (plan H14.2)
    expect(entries.filter((e) => e.action.kind === 'textAnimation').length).toBe(TEXT_ANIMATIONS.length);
    expect(entries.filter((e) => e.action.kind !== 'motion' && e.action.kind !== 'textAnimation').map((e) => e.id).filter((id) => !id.startsWith('camera:') && !id.startsWith('preset:music-'))).toEqual([]);
    // a typewriter for a layer and one for a text's letters, both at the top
    expect(searchShelf(entries, 'machine à écrire').slice(0, 2).map((e) => e.action)).toContainEqual(expect.objectContaining({ kind: 'motion', motion: 'typewriter' }));
    expect(searchShelf(entries, 'rebond').some((e) => e.id === 'motion:in:bounce')).toBe(true);
  });
  it('needs a chosen layer, then writes what the tool writes', async () => {
    const doc = film(), e = entries.find((x) => x.id === 'motion:out:slide')!;
    expect(await shelfOps(e, { doc, compId: doc.root, selection: [], time: 0, reg })).toEqual({ needs: 'selection' });
    const r = await shelfOps(e, { doc, compId: doc.root, selection: ['title'], time: 0, reg });
    expect('ops' in r && r.ops).toEqual(animateOps(doc, doc.root, ['title'], { role: 'out', kind: 'slide' }, reg));
  });
});
