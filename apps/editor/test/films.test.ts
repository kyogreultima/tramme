// The film templates (plan S1): each built in 16:9, 9:16 and 1:1 is a valid document that every check passes
// (texts readable, in the safe area, contrasted, on screen long enough…), its scenes one after the other with
// nothing spilling into the next, its music under the whole film; and the music's score (plan S1.1) is the
// same for the same seed, in its key, silent past the film's end, back home on its last bar. The pictures and
// the music's sound are drawn in Chrome (packages/cli/test/editor/films-home.test.ts).

import { describe, expect, it } from 'vitest';
import { runChecks, validate } from '@tramme/core';
import { buildFilm, FILM_FORMATS, FILMS, filmSeconds, previewFilm, type FilmFormat } from '../src/films.ts';
import { MOODS, pitchOf, score } from '../src/music.ts';
import { editorRegistry } from '../src/vocabulary.ts';
import { t } from '../src/i18n/index.ts';

describe('the film templates', () => {
  it('each has its words in both languages, a usage, and a length of a short film', () => {
    expect(new Set(FILMS.map((f) => f.id)).size).toBe(FILMS.length);
    for (const f of FILMS) {
      expect(t(`films.${f.id}.title`), f.id).not.toBe(`films.${f.id}.title`);
      expect(filmSeconds(f), f.id).toBeGreaterThanOrEqual(4);
      expect(filmSeconds(f), f.id).toBeLessThanOrEqual(60);
    }
  });

  for (const f of FILMS) for (const format of Object.keys(FILM_FORMATS) as FilmFormat[]) {
    it(`${f.id} in ${format}: valid, every check passes, scenes in turn, the music under it`, async () => {
      const reg = editorRegistry();
      const doc = await buildFilm(f, format, reg);
      expect(validate(doc, reg)).toEqual([]);
      // the silent preview of the home screen too: no music, nothing that names it
      expect(validate(await previewFilm(f, format, reg), reg), `${f.id} preview`).toEqual([]);
      const c = doc.compositions[doc.root];
      expect([c.width, c.height]).toEqual(FILM_FORMATS[format]);
      expect(c.duration).toBeCloseTo(filmSeconds(f), 3);
      // every check of the engine, at its own sampling: nothing to say. The one hint let through is the advice to make a component of
      // a series by design: a list's items, credits, an end screen's links, the columns of a before and after or a price table, a split
      // screen's panels, a slideshow's pictures. Each is a line or a picture of its own the person replaces, never two alike
      const series = /^(list-[a-z]+-(text|item\d*)|end-(title|link\d*)|(compare|price)-[a-z]+-(text|head|price|body|column)\d*|split-panel-\d+|picture-[a-z0-9]+-shot|credits-[a-z]+-(text|subtitle|item\d*|name\d*|role\d*))$/;
      // a chart, a timeline, a journey on a map or a line of words that enter one by one is drawn as a whole: its bars, values and labels, its dots and their words,
      // the words of the line, rise together and alike by design (the hints that would part them, to make a component of them or to stagger
      // them, are advice its recipe answers once for every film)
      const chart = /^(bar-(\d+|value-\d+|unit-\d+|label-\d+)|chart-(axis|title)|timeline-[a-z]+(-\d+)?|journey-[a-z]+(-\d+)?|word-\d+)$/;
      // the templates still enter most layers the same way, and the travel one holds three accents: the taste notes of R10 stay on them until they are varied (the handoff of the plan)
      const hint = (i: { check: string; severity: string; layers?: string[] }) => i.severity === 'info'
        && (i.check === 'same-entrance' || i.check === 'palette-sprawl' || (i.check === 'repeated' && !!i.layers?.every((id) => series.test(id) || chart.test(id))) || (['crowd', 'twin-motion'].includes(i.check) && !!i.layers?.every((id) => chart.test(id))));
      const issues = await runChecks(doc, reg, doc.root);
      expect(issues.filter((i) => !hint(i)).map((i) => `${i.check}: ${i.message}`)).toEqual([]);
      // each layer within the film, the music from start to end
      for (const [id, l] of Object.entries(c.layers)) expect((l.out ?? c.duration) <= c.duration + 1e-6, id).toBe(true);
      expect(c.layers.music).toMatchObject({ type: 'audio', in: 0, out: c.duration, props: { audio: 'music' } });
      expect(doc.assets.music.src).toBe(`assets/music/${f.mood}.wav`);
    }, 60_000);
  }
});

describe('the music of a template', () => {
  it('gives the same score for the same seed, in its key, nothing past the end, home at the last bar', () => {
    for (const mood of MOODS) {
      const a = score(mood, 12, 3), b = score(mood, 12, 3), c = score(mood, 12, 4);
      expect(a).toEqual(b);
      expect(a.notes).not.toEqual(c.notes);
      // every pitched note in the key's scale
      const inKey = new Set(a.scale.map((s) => (a.root + s) % 12));
      for (const n of a.notes) if (!['kick', 'snare', 'hat'].includes(n.voice)) expect(inKey.has(n.midi % 12), `${mood} ${n.voice} ${n.midi}`).toBe(true);
      expect(a.notes.every((n) => n.t >= 0 && n.t + n.dur <= 12 + 1e-9)).toBe(true);
      // the last bar: the home chord under the home note
      const bar = (60 / a.bpm) * 4, lastBar = Math.floor((12 - 1e-6) / bar) * bar;
      const lastPad = a.notes.filter((n) => n.voice === 'pad' && n.t >= lastBar - 1e-6).map((n) => n.midi % 12);
      expect(lastPad).toContain(a.root % 12);
      expect(a.notes.filter((n) => n.voice === 'lead' && n.t >= lastBar - 1e-6).map((n) => n.midi)).toEqual([pitchOf(a, 7)]);
    }
    // a calm piece has no drums, a driving one has them
    expect(score('calm', 8).notes.some((n) => n.voice === 'kick')).toBe(false);
    expect(score('drive', 8).notes.filter((n) => n.voice === 'kick').length).toBeGreaterThan(4);
  });
});
