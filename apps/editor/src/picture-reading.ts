// What the checks read of the pictures on screen, made for every picture
// whatever its origin (generated, imported, found): its own pixel size (a
// picture shown larger than it is), the lines of text drawn in it (words that
// cannot be translated), and, for a picture the free-space tool never read,
// its grid of busy and bright cells (text over detail, low contrast). Read
// once per file and kept for the session; nothing is written to the project.

import { ALL_FORMATS, Input, UrlSource } from 'mediabunny';
import { pictureReadingId, type PictureReading, type ToolContext, type TrammeDoc } from '@tramme/core';
import { analyses, loadImage, spaceOf } from './perception.ts';
import { wordsReader } from './picture-words.ts';

/** the readings of this session, by the file they were made from */
const READ = new Map<string, Promise<{ picture: PictureReading; space?: ReturnType<typeof spaceOf> } | null>>();

/** the image and video assets the compositions show (an asset kept in the project but shown nowhere is not read) */
export function shownMedia(doc: TrammeDoc): string[] {
  const used = new Set<string>();
  const visit = (v: unknown) => {
    if (typeof v === 'string') { if (doc.assets[v]) used.add(v); return; }
    if (Array.isArray(v)) { for (const x of v) visit(x); return; }
    if (v && typeof v === 'object') for (const x of Object.values(v)) visit(x);
  };
  for (const comp of Object.values(doc.compositions)) for (const layer of Object.values(comp.layers)) visit(layer.props);
  return [...used].filter((id) => doc.assets[id].type === 'image' || doc.assets[id].type === 'video');
}

async function readOne(ctx: ToolContext, id: string, words: boolean) {
  const a = ctx.doc.assets[id], url = ctx.assetUrl(id);
  if (a.type === 'image') {
    const img = await loadImage(url), width = img.naturalWidth, height = img.naturalHeight;
    if (!width || !height) return null;
    let lines: PictureReading['words'];
    // the detector is a small model downloaded once: a picture it cannot read is left without words, never refused
    if (words) try { lines = await (await wordsReader())(img, width, height); } catch { lines = undefined; }
    return { picture: { kind: 'picture' as const, width, height, ...(lines ? { words: lines } : {}) }, space: spaceOf(img, width, height, id) };
  }
  // a video: its size from its header, nothing decoded
  const input = new Input({ source: new UrlSource(url), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    return track ? { picture: { kind: 'picture' as const, width: track.displayWidth, height: track.displayHeight } } : null;
  } finally { input.dispose(); }
}

/** the readings of the pictures on screen, served under their data ids (a free space the tool saved wins over the one made here) */
export async function pictureReadings(ctx: ToolContext, { words = true } = {}): Promise<Map<string, unknown>> {
  const out = new Map<string, unknown>();
  await Promise.all(shownMedia(ctx.doc).map(async (id) => {
    const a = ctx.doc.assets[id], key = `${a.src}#${a.hash ?? ''}#${words}`;
    if (!READ.has(key)) READ.set(key, readOne(ctx, id, words).catch(() => null));
    const r = await READ.get(key);
    if (!r) { READ.delete(key); return; }
    out.set(pictureReadingId(id), r.picture);
    if (r.space && !ctx.doc.assets[`space-${id}`.slice(0, 64)]) out.set(`space-${id}`.slice(0, 64), r.space);
  }));
  return out;
}

/** what the checks read: the project's analyses, and the readings of the pictures on screen */
export async function checkData(ctx: ToolContext): Promise<(id: string) => unknown> {
  const [saved, read] = await Promise.all([analyses(ctx), pictureReadings(ctx)]);
  return (id) => saved(id) ?? read.get(id);
}
