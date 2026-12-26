// @vitest-environment happy-dom
// The library's catalogue (plan F1.1): everything is in it, named in both languages, found by search
// in either (with synonyms), and each entry does what it says on a real document.

import { describe, expect, it } from 'vitest';
import { applyOps, validate, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import { editorRegistry } from '../src/vocabulary.ts';
import { inEveryLanguage } from '../src/i18n/index.ts';
import { markUsed, searchShelf, shapeOf, shelfEntries, shelfMarks, shelfOps, shelfShown, soundEntries, sampleInput, toggleFavourite, type ShelfEntry } from '../src/shelf.ts';
import { SURFACES } from '../src/surfaces.ts';
import { sampleFilm } from '../src/shelf-thumbs.ts';
import { lonePlan, TRANSITION_KINDS } from '../src/transitions.ts';
import { SOUND_PRESETS } from '../src/sound-presets.ts';

const reg = editorRegistry();
const entries = [...shelfEntries(reg), ...soundEntries(SOUND_PRESETS)];
const ids = new Set(entries.map((e) => e.id));

/** a film with a picture, a text layer chosen, and two clips cut at 2 s (a transition's place) */
function film(): { doc: TrammeDoc; selection: string[] } {
  const doc = newProject({ name: 'Shelf', width: 1280, height: 720, fps: 30, duration: 4 }).doc;
  const c = doc.compositions[doc.root];
  c.layers.a = { type: 'shape.rect', name: 'A', in: 0, out: 2, props: { size: [1280, 720], fill: '#2EC4B6' } };
  c.layers.b = { type: 'shape.rect', name: 'B', in: 2, out: 4, props: { size: [1280, 720], fill: '#FF4F79' } };
  c.layers.words = { type: 'text', name: 'Words', props: { text: 'Bonjour', size: 80 } };
  c.order = ['a', 'b', 'words'];
  return { doc, selection: ['words'] };
}

describe('the library\'s catalogue', () => {
  it('holds everything that can be added or applied', () => {
    for (const n of reg.listNodes()) if (!(n as { hidden?: boolean }).hidden) expect(ids.has(`node:${n.type}`), n.type).toBe(true);
    for (const { preset } of reg.listPresets()) if (preset.layer ? reg.hasNode(preset.layer.type) : preset.effects?.length) expect(ids.has(`preset:${preset.name}`), preset.name).toBe(true);
    // a transition (the engine's or a plugin's) is among the transitions
    for (const fx of reg.listEffects()) if (fx.type !== 'fx.transition' && fx.type !== 'fx.reveal') expect(ids.has(fx.transition ? `transition:${fx.type}` : `effect:${fx.type}`), fx.type).toBe(true);
    for (const k of Object.keys(SURFACES)) expect(ids.has(`surface:${k}`), k).toBe(true);
    for (const { kit } of reg.listKits()) expect(ids.has(`kit:${kit.name}`), kit.name).toBe(true);
    for (const k of TRANSITION_KINDS) expect(ids.has(`transition:${k}`), k).toBe(true);
    // by family (plan G3): the engine's own under one heading
    for (const k of TRANSITION_KINDS) expect(entries.find((e) => e.id === `transition:${k}`)?.group).toBe('shelf.groupEssentialTransitions');
    for (const s of SOUND_PRESETS) expect(ids.has(`sound:${s.id}`), s.id).toBe(true);
    for (const name of ['title', 'keyword', 'lower-third', 'end-card', 'progress']) expect(ids.has(`tool:${name}`), name).toBe(true);
    // every tab has something but mine (F3)
    for (const c of ['layers', 'titles', 'animations', 'transitions', 'effects', 'colours', 'backgrounds', 'sounds', 'models']) expect(entries.some((e) => e.category === c), c).toBe(true);
  });

  it('names each category, background and transition in both languages', () => {
    for (const e of entries.filter((x) => x.id.startsWith('surface:') || x.id.startsWith('transition:'))) {
      const [en, fr] = [inEveryLanguage(e.title)[0], inEveryLanguage(e.title).at(-1)];
      expect(en, e.id).not.toMatch(/^shelf\./);
      expect(fr, e.id).not.toMatch(/^shelf\./);
    }
  });

  it('finds in either language, with synonyms, without accents', () => {
    const titles = (q: string) => searchShelf(entries, q).map((e) => e.id);
    expect(titles('flou')).toContain('effect:fx.blur');
    expect(titles('blur')).toContain('effect:fx.blur');
    expect(titles('ombre')).toEqual(expect.arrayContaining([expect.stringMatching(/shadow/)]));
    expect(titles('fond').some((id) => id.startsWith('surface:'))).toBe(true);
    expect(titles('degrade')).toContain('surface:gradient');
    expect(titles('titre')).toContain('tool:title');
    expect(titles('compte a rebours')).toContain('node:text.counter');
    expect(titles('rebond').length).toBe(titles('bounce').length);
    expect(titles('zzzz')).toEqual([]);
    // the title's own words come first
    expect(searchShelf(entries, 'title')[0].title.toLowerCase()).toMatch(/title/);
  });

  it('keeps favourites and the recent uses on this device', () => {
    shelfMarks.value = { favourites: [], recent: [] };
    toggleFavourite('effect:fx.blur'); toggleFavourite('tool:title'); toggleFavourite('effect:fx.blur');
    for (let i = 0; i < 15; i++) markUsed(entries[i].id);
    markUsed(entries[3].id);
    expect(shelfShown(entries, { category: 'favourites' }).map((e) => e.id)).toEqual(['tool:title']);
    const recent = shelfShown(entries, { category: 'recent' });
    expect(recent.length).toBe(12);
    expect(recent[0].id).toBe(entries[3].id);
    expect(JSON.parse(localStorage.getItem('tramme.shelf')!).favourites).toEqual(['tool:title']);
  });

  it('keeps what suits the composition\'s shape', () => {
    const tall = { ...entries[0], id: 'x:tall', shapes: ['tall'] } as ShelfEntry;
    expect(shapeOf({ width: 1080, height: 1920 })).toBe('tall');
    expect(shelfShown([entries[0], tall], { shape: 'wide' }).map((e) => e.id)).toEqual([entries[0].id]);
    expect(shelfShown([entries[0], tall], { shape: 'tall' }).length).toBe(2);
  });

  it('each entry does what it says, on a real film: a valid document, or what it still needs', async () => {
    const bad: string[] = [];
    for (const e of entries) {
      const { doc, selection } = film();
      // a transition goes on the second clip; the rest on the text layer
      const sel = e.action.kind === 'transition' ? ['b'] : selection;
      let r;
      try { r = await shelfOps(e, { doc, compId: doc.root, selection: sel, time: 1, reg }, sampleInput(e)); } catch (err) { bad.push(`${e.id}: ${(err as Error).message}`); continue; }
      // what needs the project's own media (a transcript, a logo, two clips) says so in words; a sound needs the page's audio
      const MEDIA = ['captions', 'caption-style', 'logo-reveal', 'split-screen', 'sfx', 'camera-move'];
      // the morph goes between two scenes, which this film has not: it says so
      const scenes = e.id === 'transition:fx.morph';
      if ('needs' in r) { if (!(((e.action.kind === 'tool' && MEDIA.includes(e.action.tool)) || scenes) && r.said)) bad.push(`${e.id}: needs ${r.needs}${r.said ? ` (${r.said})` : ''}`); continue; }
      if (!r.ops.length) { bad.push(`${e.id}: nothing done`); continue; }
      const after = applyOps(doc, r.ops).doc;
      for (const i of validate(after, reg)) bad.push(`${e.id}: ${i.path} ${i.message}`);
      if (r.select) for (const id of r.select) if (!after.compositions[doc.root].layers[id]) bad.push(`${e.id}: selects ${id}, which is not there`);
    }
    expect(bad).toEqual([]);
  }, 120_000);
});

it('a transition taken for a layer with no cut is its entrance alone (plan G6)', async () => {
  const { doc } = film(), e = shelfEntries(reg).find((x) => x.id === 'transition:push')!;
  const r = await shelfOps(e, { doc, compId: doc.root, selection: ['words'], time: 1, reg });
  if ('needs' in r) throw new Error(r.needs);
  const fx = applyOps(doc, r.ops).doc.compositions[doc.root].layers.words.effects![0];
  expect(fx.props).toMatchObject({ kind: 'push', edge: 'start' });
});

it('the morph goes on a cut between two scenes, and only there (plan G9)', async () => {
  const e = shelfEntries(reg).find((x) => x.id === 'transition:fx.morph')!;
  const { doc, selection } = sampleFilm('scenes');
  const r = await shelfOps(e, { doc, compId: doc.root, selection, time: 1.5, reg });
  if ('needs' in r) throw new Error(r.needs);
  const after = applyOps(doc, r.ops).doc;
  expect(validate(after, reg)).toEqual([]);
  expect(after.compositions.main.layers.b.effects![0]).toMatchObject({ type: 'fx.morph', props: { from: 'a' } });
  // nor alone: as an entrance it is refused
  expect(lonePlan(doc, doc.root, 'b', { effect: 'fx.morph' }, 'in', 0.5, reg)).toEqual([]);
});

describe('text animations in the library (plan I5.3)', () => {
  it('lists the thirty under Animations, and lays each on the chosen text, in place of one of the same role', async () => {
    const texts = entries.filter((e) => e.action.kind === 'textAnimation');
    expect(texts).toHaveLength(30);
    expect(texts.every((e) => e.category === 'animations')).toBe(true);
    expect(searchShelf(entries, 'vague').some((e) => e.id === 'text-animation:wave')).toBe(true);
    let { doc, selection } = film();
    for (const id of ['text-animation:rise-letters', 'text-animation:wave', 'text-animation:pop-letters']) {
      const r = await shelfOps(entries.find((e) => e.id === id)!, { doc, compId: doc.root, selection, time: 0, reg });
      if ('needs' in r) throw new Error(id);
      doc = applyOps(doc, r.ops).doc;
    }
    const animators = doc.compositions[doc.root].layers.words.props!.animators as { preset: string; values: { position?: number[] } }[];
    expect(animators.map((a) => a.preset)).toEqual(['loop:wave', 'in:pop-letters']);
    expect(validate(doc, reg)).toEqual([]);
    // a picture chosen: nothing to animate, and it says so
    const none = await shelfOps(texts[0], { doc, compId: doc.root, selection: ['a'], time: 0, reg });
    expect('needs' in none && none.needs).toBe('nothing');
  });
});

it('lays each caption style on the sample sentence of its thumbnail (plan F8)', async () => {
  const styles = entries.filter((e) => e.action.kind === 'tool' && e.action.tool === 'caption-style');
  expect(styles).toHaveLength(20);
  for (const e of styles) {
    const { doc, selection } = sampleFilm('captions');
    const r = await shelfOps(e, { doc, compId: doc.root, selection, time: 0, reg });
    if ('needs' in r) throw new Error(`${e.id}: ${r.needs}`);
    const after = applyOps(doc, r.ops).doc;
    expect(validate(after, reg), e.id).toEqual([]);
    expect(after.compositions.main.layers.captions.props).toMatchObject({ transcript: 'words', size: 30 });
  }
});
