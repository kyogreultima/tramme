// Examples made from film templates (plan S7): each built in its format with a note on every scene saying how it
// is made, without its music (an example opens fast). They live in examples/<name>/ beside the hand-made ones;
// apps/editor/test/film-examples.test.ts checks they are up to date, and `node scripts/film-examples.ts` writes them.

import { DOCUMENT, MANIFEST, newProject } from '@tramme/project';
import { stringifyDoc, type Registry } from '@tramme/core';
import { buildFilm, FILMS, filmPictures, withoutMusic, type FilmFormat } from './films.ts';

/** the examples made from templates: one per great use the hand-made ones leave out */
export const FILM_EXAMPLES: { name: string; film: string; format: FilmFormat }[] = [
  { name: 'social-ad', film: 'promo', format: '1:1' },
  { name: 'app-demo', film: 'app', format: '9:16' },
  { name: 'explainer', film: 'explainer', format: '16:9' },
  { name: 'data-story', film: 'infographic', format: '16:9' },
  { name: 'podcast-clip', film: 'podcast', format: '9:16' },
  { name: 'lesson', film: 'lesson', format: '16:9' },
  { name: 'hiring', film: 'hiring', format: '1:1' },
  { name: 'countdown', film: 'countdown', format: '9:16' },
  { name: 'travel-diary', film: 'travel', format: '16:9' },
];
/** the date the examples say they were made: the same at every build, so their files change only when a template does */
const MADE = '2026-12-30T00:00:00.000Z';

/** an example's files (its manifest, its document, its logo and pictures), the thumbnail aside */
export async function filmExample(x: (typeof FILM_EXAMPLES)[number], reg: Registry): Promise<Map<string, Uint8Array>> {
  const f = FILMS.find((y) => y.id === x.film);
  if (!f) throw new Error(`no film template ${x.film}`);
  const doc = withoutMusic(await buildFilm(f, x.format, reg, { notes: true }));
  const root = doc.compositions[doc.root];
  const { manifest } = newProject({ name: f.title(), width: root.width, height: root.height, fps: root.fps, duration: root.duration });
  const text = (s: string) => new TextEncoder().encode(s);
  const files = filmPictures(f);
  files.set(MANIFEST, text(JSON.stringify({ ...manifest, id: `example-${x.name}`, created: MADE, modified: MADE, thumbnail: 'thumbnail.webp' }, null, 2) + '\n'));
  files.set(DOCUMENT, text(stringifyDoc(doc)));
  return files;
}
