// The examples of the home screen (plan S7): twelve, one per great use, each short, light enough to open fast, a
// valid project with notes in its timeline saying how it is made. Those made from film templates are as their
// template builds them today: TRAMME_WRITE_EXAMPLES=1 (node scripts/film-examples.ts) writes them instead.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkProject, DOCUMENT, MANIFEST, packProject } from '@tramme/project';
import { FILMS, type FilmScene } from '../src/films.ts';
import { FILM_EXAMPLES, filmExample } from '../src/film-examples.ts';
import { locale } from '../src/i18n/index.ts';
import { editorRegistry } from '../src/vocabulary.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const EXAMPLES = path.join(ROOT, 'examples');
const WRITE = process.env.TRAMME_WRITE_EXAMPLES === '1';
/** at most, the length of an example and the size of its archive (what the home screen downloads before opening it) */
const SECONDS = 45, BYTES = 10e6, FROM_TEMPLATE_BYTES = 300e3;

function readFolder(dir: string): Map<string, Uint8Array> {
  const files = new Map<string, Uint8Array>();
  const walk = (rel: string) => {
    for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const p = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(p);
      else files.set(p, new Uint8Array(fs.readFileSync(path.join(dir, p))));
    }
  };
  walk('');
  return files;
}
const examples = () => fs.readdirSync(EXAMPLES).filter((name) => fs.existsSync(path.join(EXAMPLES, name, MANIFEST))).sort();

describe('the examples made from film templates', () => {
  for (const x of FILM_EXAMPLES) {
    it(`${x.name}: as the ${x.film} template builds it, a note on each scene`, async () => {
      // the examples are in English, like the hand-made ones (the home screen translates their title and description)
      expect(locale).toBe('en');
      const files = await filmExample(x, editorRegistry()), dir = path.join(EXAMPLES, x.name);
      if (WRITE) {
        for (const [name, data] of files) {
          fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
          fs.writeFileSync(path.join(dir, name), data);
        }
      }
      const kept = readFolder(dir);
      kept.delete('thumbnail.webp');
      expect([...kept.keys()].sort()).toEqual([...files.keys()].sort());
      for (const [name, data] of files) expect(new TextDecoder().decode(kept.get(name)), `${x.name}/${name} is out of date: node scripts/film-examples.ts`).toBe(new TextDecoder().decode(data));
      const doc = JSON.parse(new TextDecoder().decode(files.get(DOCUMENT)));
      const markers = doc.compositions[doc.root].markers as { kind?: string; note?: string; label?: string }[];
      // a marker per scene, per part of a scene made of parts
      const count = (scenes: FilmScene[]): number => scenes.reduce((n, y) => n + (y.parts ? count(y.parts) : 1), 0);
      expect(markers.length).toBe(count(FILMS.find((f) => f.id === x.film)!.scenes()));
      for (const m of markers) expect(m.note && m.label, JSON.stringify(m)).toBeTruthy();
      expect(packProject(files).length).toBeLessThan(FROM_TEMPLATE_BYTES);
    }, 60_000);
  }
});

describe('the examples', () => {
  it('twelve, each short, light, valid, its timeline commented', () => {
    const names = examples();
    expect(names.length).toBe(12);
    for (const name of names) {
      const files = readFolder(path.join(EXAMPLES, name));
      const { issues, manifest, doc } = checkProject(files);
      expect(issues, name).toEqual([]);
      expect(manifest!.id).toBe(`example-${name}`);
      expect(manifest!.thumbnail && files.has(manifest!.thumbnail), `${name} has no thumbnail: node scripts/example-thumbnails.ts`).toBeTruthy();
      const root = doc!.compositions[doc!.root];
      expect(root.duration, name).toBeLessThanOrEqual(SECONDS);
      expect(packProject(files).length, name).toBeLessThan(BYTES);
      // the notes say how it is made: at least three, in the main timeline, on its markers
      expect((root.markers ?? []).filter((m) => m.note?.trim()).length, name).toBeGreaterThanOrEqual(3);
    }
  });
});
