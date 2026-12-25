// The Library's Media tab (plan F17): photos and clips from the free libraries the stock tool already reaches,
// the icons of the icons pack, the emoji of the emoji pack, each a tile with its thumbnail, its licence and the
// tool that keeps it (the stock tool keeps a photo with its record of source and licence; the packs' tools copy
// what they use into the project). Searched in French or in English: the libraries and the packs speak English,
// so a French word is put in English first. Filtered by kind, orientation, colour, length and licence.

import { searchIcons } from '../../../plugins/icons.js';
import { searchEmoji } from '../../../plugins/emoji.js';
import WORDS from '../data/media-words.json' with { type: 'json' };
import { keyOf, type StockHit } from './stock.ts';
import { fold, type ShelfEntry } from './shelf.ts';

export type MediaKind = 'photo' | 'clip' | 'icon' | 'emoji';
export const MEDIA_KINDS: MediaKind[] = ['photo', 'clip', 'icon', 'emoji'];

export interface MediaItem {
  id: string;
  kind: MediaKind;
  title: string;
  /** a picture the tile shows */
  thumb: string;
  /** a clip's file, played on the tile while the pointer rests on it */
  preview?: string;
  size?: [number, number];
  seconds?: number;
  licence: string;
  author?: string;
  /** its own words (a picture's title, an icon's tags, an emoji's keywords): what "similar" searches */
  words: string[];
  /** its main colour, once read from its thumbnail */
  colour?: string;
  /** the tool that keeps and places it, and with what */
  tool: string;
  input: Record<string, unknown>;
}

// ── the two languages ────────────────────────────────────────
const FR = new Map(Object.entries(WORDS as Record<string, string>).map(([fr, en]) => [fold(fr), en]));
const PHRASES = [...FR.keys()].filter((k) => k.includes(' ')).sort((a, b) => b.length - a.length);

/** a query in the libraries' language: each French word (or phrase) put in English, any other word kept */
export function englishQuery(query: string): string {
  let q = ` ${fold(query).replace(/[^\p{L}\p{N}' -]+/gu, ' ').replace(/\s+/g, ' ').trim()} `;
  for (const p of PHRASES) q = q.split(` ${p} `).join(` ${FR.get(p)} `);
  return q.trim().split(' ').filter(Boolean).map((w) => FR.get(w) ?? w).join(' ');
}

// ── the pictures of the packs ────────────────────────────────
interface PathData { v: [number, number][]; i?: [number, number][]; o?: [number, number][]; closed?: boolean }
const r2 = (n: number) => Math.round(n * 100) / 100;

/** one contour of an icon (points and their tangents, as Tramme's paths hold them) as SVG path data */
export function svgPath(p: PathData): string {
  const { v } = p, i = p.i ?? [], o = p.o ?? [];
  if (!v.length) return '';
  let d = `M${r2(v[0][0])} ${r2(v[0][1])}`;
  const seg = (a: number, b: number) => {
    const oa = o[a] ?? [0, 0], ib = i[b] ?? [0, 0];
    d += oa[0] || oa[1] || ib[0] || ib[1]
      ? `C${r2(v[a][0] + oa[0])} ${r2(v[a][1] + oa[1])} ${r2(v[b][0] + ib[0])} ${r2(v[b][1] + ib[1])} ${r2(v[b][0])} ${r2(v[b][1])}`
      : `L${r2(v[b][0])} ${r2(v[b][1])}`;
  };
  for (let k = 1; k < v.length; k++) seg(k - 1, k);
  if (p.closed) { seg(v.length - 1, 0); d += 'Z'; }
  return d;
}

/** an icon drawn as the pack draws it (its strokes on the 24-unit grid), as a picture the tile shows */
export function iconPicture(contours: PathData[], colour = '#E8EAED'): string {
  const paths = contours.map((c) => `<path d="${svgPath(c)}"/>`).join('');
  return `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 28 28" width="96" height="96" fill="none" stroke="${colour}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`)}`;
}

export interface IconData { licence?: string; icons: Record<string, { tags?: string[]; d: PathData[] }> }
export interface EmojiData { licence?: string; emoji: { name: string; file: string; keywords?: string[] }[] }

/** the icons a query finds (the pack's own search), or the first ones with none */
export function iconItems(data: IconData, query: string, count = 60): MediaItem[] {
  const q = englishQuery(query);
  const names: string[] = q ? (searchIcons(data, q, count) as { name: string }[]).map((x) => x.name) : Object.keys(data.icons).slice(0, count);
  return names.map((name) => ({
    id: `icon:${name}`, kind: 'icon', title: name.replace(/-/g, ' '), thumb: iconPicture(data.icons[name].d), size: [1, 1], licence: `Lucide, ${data.licence ?? 'ISC'}`,
    words: [name.replace(/-/g, ' '), ...(data.icons[name].tags ?? [])], tool: 'icon', input: { icons: name, count: 1 },
  }));
}

/** the emoji a query finds (the pack's own search), or the first ones with none */
export function emojiItems(data: EmojiData, query: string, base = '/plugins/emoji/', count = 60): MediaItem[] {
  const q = englishQuery(query);
  const byName = new Map(data.emoji.map((e) => [e.name, e]));
  const names: string[] = q ? searchEmoji(data, q, count) as string[] : data.emoji.slice(0, count).map((e) => e.name);
  return names.flatMap((name) => {
    const e = byName.get(name);
    return e ? [{ id: `emoji:${name}`, kind: 'emoji' as const, title: name, thumb: `${base}${e.file}`, size: [1, 1] as [number, number], licence: `Fluent Emoji, ${data.licence ?? 'MIT'}`, words: [name, ...(e.keywords ?? [])], tool: 'emoji', input: { emoji: name } }] : [];
  });
}

/** the photos and clips of the libraries, as tiles that keep them through the stock tool */
export function stockItems(hits: readonly StockHit[]): MediaItem[] {
  return hits.flatMap((h): MediaItem[] => (h.kind !== 'photo' && h.kind !== 'clip' ? [] : [{
    id: `stock:${keyOf(h)}`, kind: h.kind, title: h.title, thumb: h.thumb, ...(h.kind === 'clip' && h.files[0] ? { preview: h.files[0].url } : {}),
    ...(h.size ? { size: h.size } : {}), ...(h.seconds !== undefined ? { seconds: h.seconds } : {}), licence: String(h.license), author: h.author,
    words: h.title.split(/[\s,.;:–-]+/).filter((w) => w.length > 2 && !/^\d+$/.test(w)), tool: 'stock', input: { kind: h.kind, use: keyOf(h) },
  }]));
}

// ── the filters ──────────────────────────────────────────────
export type Orientation = 'wide' | 'tall' | 'square';
export type Length = 'short' | 'medium' | 'long';
export type Colour = 'red' | 'orange' | 'yellow' | 'green' | 'blue' | 'purple' | 'pink' | 'brown' | 'black' | 'white' | 'grey';
export const COLOURS: Colour[] = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'brown', 'black', 'white', 'grey'];
/** free: nothing to write in the credits (public domain, CC0, the Pexels licence); credit: the author or the set named (CC BY, MIT, ISC) */
export type Credit = 'free' | 'credit';

export interface MediaFilters { kind?: MediaKind; orientation?: Orientation; colour?: Colour; length?: Length; credit?: Credit }

export const orientationOf = (size: [number, number] | undefined): Orientation | null =>
  !size ? null : size[0] > size[1] * 1.1 ? 'wide' : size[1] > size[0] * 1.1 ? 'tall' : 'square';
/** a clip's length: under 10 s, 10 to 30 s, longer */
export const lengthOf = (seconds: number | undefined): Length | null => (seconds === undefined ? null : seconds < 10 ? 'short' : seconds <= 30 ? 'medium' : 'long');
export const creditOf = (licence: string): Credit => (/^(cc0|pdm|public domain|pexels)/i.test(licence.trim()) ? 'free' : 'credit');

/** the name of a colour, as a person would say it */
export function colourName(hex: string): Colour {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, c = max - min;
  const s = c === 0 ? 0 : c / (1 - Math.abs(2 * l - 1));
  if (l < 0.14) return 'black';
  if (l > 0.9 && s < 0.5) return 'white';
  if (s < 0.18) return l > 0.75 ? 'white' : l < 0.22 ? 'black' : 'grey';
  let h = c === 0 ? 0 : max === r ? ((g - b) / c) % 6 : max === g ? (b - r) / c + 2 : (r - g) / c + 4;
  h = (h * 60 + 360) % 360;
  if (h < 15 || h >= 345) return l < 0.35 && s < 0.6 ? 'brown' : 'red';
  if (h < 40) return l < 0.45 ? 'brown' : 'orange';
  if (h < 68) return l < 0.35 ? 'brown' : 'yellow';
  if (h < 165) return 'green';
  if (h < 255) return 'blue';
  if (h < 290) return 'purple';
  return 'pink';
}

/** what the filters keep; an icon takes the film's colours, so a colour asked leaves the icons in */
export function filterMedia(items: readonly MediaItem[], f: MediaFilters): MediaItem[] {
  return items.filter((x) => {
    if (f.kind && x.kind !== f.kind) return false;
    if (f.orientation && orientationOf(x.size) !== f.orientation) return false;
    if (f.length && (x.kind !== 'clip' || lengthOf(x.seconds) !== f.length)) return false;
    if (f.credit && creditOf(x.licence) !== f.credit) return false;
    if (f.colour && x.kind !== 'icon' && (!x.colour || colourName(x.colour) !== f.colour)) return false;
    return true;
  });
}

/** the words that find more like it: its own words, a few, the first ones first */
export const similarQuery = (x: MediaItem) => [...new Set(x.words.map((w) => w.toLowerCase()))].slice(0, x.kind === 'icon' ? 2 : 3).join(' ');

/** a tile of the Library: taken, its tool keeps it (one change, the way of the / menu) */
export function mediaEntry(x: MediaItem): ShelfEntry {
  return {
    id: x.id, category: 'media', title: x.title, detail: [x.author, x.licence].filter(Boolean).join(' · '), words: x.words, ...(x.seconds !== undefined ? { seconds: Math.round(x.seconds) } : {}),
    thumb: x.thumb, ...(x.preview ? { preview: x.preview } : {}), media: x,
    action: { kind: 'tool', tool: x.tool, input: x.input, required: [] },
  };
}

/** the main colour of a picture, read from a few of its pixels (the colour filter); null when it cannot be read */
export async function colourOf(url: string): Promise<string | null> {
  try {
    const bitmap = await createImageBitmap(await (await fetch(url)).blob());
    const c = new OffscreenCanvas(8, 8), g = c.getContext('2d')!;
    g.drawImage(bitmap, 0, 0, 8, 8);
    bitmap.close();
    const px = g.getImageData(0, 0, 8, 8).data;
    let r = 0, gr = 0, b = 0, n = 0;
    for (let i = 0; i < px.length; i += 4) { if (px[i + 3] < 128) continue; r += px[i]; gr += px[i + 1]; b += px[i + 2]; n++; }
    if (!n) return null;
    const hex = (v: number) => Math.round(v / n).toString(16).padStart(2, '0');
    return `#${hex(r)}${hex(gr)}${hex(b)}`;
  } catch { return null; }
}
