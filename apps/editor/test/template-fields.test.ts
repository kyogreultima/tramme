// The fields of a template (plan S2.1): declared by the 40 templates, in the order of the film; a film that declares none
// shows its own (texts, pictures, logo, music, brand colours, length); a text past its advised length is flagged.

import { describe, expect, it } from 'vitest';
import { applyOps, validate } from '@tramme/core';
import { buildFilm, FILMS } from '../src/films.ts';
import { advisedLength, derivedFields, fieldsOf, fitOf, fitOps, lengthBounds, lengthOps, swapAssetOps } from '../src/template-fields.ts';
import { editorRegistry } from '../src/vocabulary.ts';

describe('the fields of a template', () => {
  it('are declared by every template, aim at what it has, and come in the order of the film', async () => {
    const reg = editorRegistry();
    for (const f of FILMS) {
      const doc = await buildFilm(f, '16:9', reg);
      expect(validate(doc, reg), f.id).toEqual([]);
      const fields = doc.meta.fields!;
      expect(fields.filter((x) => x.kind === 'text').length, f.id).toBeGreaterThanOrEqual(1);
      expect(fields.some((x) => x.kind === 'music'), f.id).toBe(true);
      expect(fields.some((x) => x.kind === 'duration'), f.id).toBe(true);
      expect(fields.some((x) => x.kind === 'color' && x.token === 'accent'), f.id).toBe(true);
      expect(fields.filter((x) => x.kind === 'image').length, f.id).toBe(f.pictures?.length ?? 0);
      expect(fields.some((x) => x.kind === 'logo'), f.id).toBe(!!f.logo);
      // in the order of the film: each moment after the one before, the music, colours and length last
      const resolved = fieldsOf(doc, reg), times = resolved.map((x) => x.at);
      expect(times, f.id).toEqual([...times].sort((a, b) => a - b));
      expect(resolved.at(-1)!.field.kind).toBe('duration');
      expect(resolved.every((x) => !x.long), f.id).toBe(true);
    }
  }, 120_000);

  it('flag a text past its advised length, and are found in a film that declares none', async () => {
    const reg = editorRegistry();
    const doc = await buildFilm(FILMS.find((f) => f.id === 'quote')!, '16:9', reg);
    const first = fieldsOf(doc, reg).find((x) => x.field.kind === 'text')!;
    expect(first.field.kind === 'text' && first.field.max).toBe(advisedLength(first.text!));
    const longer = applyOps(doc, [{ op: 'replace', path: first.path!, value: `${first.text} ${'and more words '.repeat(12)}` }]).doc;
    expect(fieldsOf(longer, reg).find((x) => x.path === first.path)!.long).toBe(true);
    // no declaration: the same fields, worked out from the film
    const bare = structuredClone(doc);
    delete bare.meta.fields;
    expect(derivedFields(bare, reg)).toEqual(doc.meta.fields);
    expect(fieldsOf(bare, reg).map((x) => x.field)).toEqual(fieldsOf(doc, reg).map((x) => x.field));
  });

  it('fill in: a picture swapped everywhere it shows, framed, the film held longer or shorter (plan S2.2)', async () => {
    const reg = editorRegistry();
    const doc = await buildFilm(FILMS.find((f) => f.id === 'property')!, '9:16', reg);
    const mine = structuredClone(doc);
    mine.assets.mine = { type: 'image', src: 'assets/mine.png', name: 'Mine' };
    const swapped = applyOps(mine, swapAssetOps(mine, 'picture-house', 'mine')).doc;
    expect(validate(swapped, reg)).toEqual([]);
    expect(JSON.stringify(swapped.compositions).includes('"picture-house"')).toBe(false);
    expect(swapped.meta.fields!.some((f) => f.kind === 'image' && f.asset === 'mine')).toBe(true);
    expect(fitOf(swapped, 'mine')).toBe('cover');
    const framed = applyOps(swapped, fitOps(swapped, 'mine', 'contain')).doc;
    expect(fitOf(framed, 'mine')).toBe('contain');
    expect(framed.meta.fields!.find((f) => f.kind === 'image' && f.asset === 'mine')).toMatchObject({ fit: 'contain' });
    // the length: the last scene and the music held to the new end, within the bounds
    const { min, max, now } = lengthBounds(doc);
    expect(min).toBeGreaterThan(2);
    expect(max).toBeCloseTo(now + 20, 3);
    const longer = applyOps(doc, lengthOps(doc, now + 6)).doc, root = longer.compositions[longer.root];
    expect(root.duration).toBeCloseTo(now + 6, 3);
    expect(root.layers.music.out).toBeCloseTo(now + 6, 3);
    expect(validate(longer, reg)).toEqual([]);
    expect(applyOps(doc, lengthOps(doc, 1)).doc.compositions[doc.root].duration).toBeCloseTo(min, 3);
    expect(lengthOps(doc, now)).toEqual([]);
    expect(lengthOps(doc, Number('2x'))).toEqual([]);
  });
});
