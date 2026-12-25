// The Library's Media tab (plan F17.1): the icons and emoji of the packs, the photos and clips of the free
// libraries, as tiles; searched in French or English; filtered by kind, orientation, colour, length, licence.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { StockHit } from '../src/stock.ts';
import { colourName, emojiItems, englishQuery, filterMedia, iconItems, mediaEntry, similarQuery, stockItems, svgPath, type EmojiData, type IconData, type MediaItem } from '../src/media-shelf.ts';

const root = new URL('../../../', import.meta.url);
const icons: IconData = JSON.parse(readFileSync(new URL('plugins/icons/lucide.json', root), 'utf8'));
const emoji: EmojiData = JSON.parse(readFileSync(new URL('plugins/emoji/index.json', root), 'utf8'));

const hit = (over: Partial<StockHit>): StockHit => ({ id: '1', source: 'pexels', kind: 'photo', title: 'A red car at night', thumb: 't.jpg', author: 'Pia', license: 'Pexels', landing: 'l', files: [{ url: 'f.jpg', type: 'image/jpeg' }], ...over });

describe('the two languages', () => {
  it('puts French words in English and keeps the rest', () => {
    expect(englishQuery('voiture rouge')).toBe('car red');
    expect(englishQuery('  Fusée ')).toBe('rocket');
    expect(englishQuery('vue aérienne de la ville')).toBe('aerial de la city');
    expect(englishQuery('ramen bowl')).toBe('ramen bowl');
  });
  it('a French search finds the packs\' English icons and emoji', () => {
    expect(iconItems(icons, 'fusée').map((x) => x.id)).toContain('icon:rocket');
    expect(iconItems(icons, 'argent').some((x) => /banknote|wallet|coins|dollar/.test(x.id))).toBe(true);
    expect(emojiItems(emoji, 'feu')[0].id).toBe('emoji:fire');
    expect(emojiItems(emoji, 'étincelles')[0].id).toBe('emoji:sparkles');
  });
  it('with no words, the first ones show (offline too: the packs ship with the editor)', () => {
    expect(iconItems(icons, '').length).toBe(60);
    expect(emojiItems(emoji, '').length).toBe(60);
  });
});

describe('the tiles', () => {
  it('an icon draws its contours as the pack does, and is placed by the icon tool', () => {
    expect(svgPath({ v: [[2, 2], [22, 2]] })).toBe('M2 2L22 2');
    expect(svgPath({ v: [[0, 0], [10, 0]], i: [[0, 0], [-2, 3]], o: [[2, 3], [0, 0]], closed: true })).toBe('M0 0C2 3 8 3 10 0L0 0Z');
    const [rocket] = iconItems(icons, 'rocket');
    expect(rocket.thumb.startsWith('data:image/svg+xml')).toBe(true);
    expect(mediaEntry(rocket)).toMatchObject({ category: 'media', action: { kind: 'tool', tool: 'icon', input: { icons: 'rocket', count: 1 } } });
    expect(rocket.licence).toBe('Lucide, ISC');
  });
  it('an emoji shows its own picture, and is placed by the emoji tool', () => {
    const [fire] = emojiItems(emoji, 'fire');
    expect(fire).toMatchObject({ thumb: '/plugins/emoji/fire.svg', licence: 'Fluent Emoji, MIT', tool: 'emoji', input: { emoji: 'fire' } });
  });
  it('a photo and a clip are kept by the stock tool, the clip playing its file on the tile', () => {
    const [photo, clip] = stockItems([hit({ size: [4000, 3000] }), hit({ id: '2', kind: 'clip', seconds: 12, files: [{ url: 'c.mp4', type: 'video/mp4' }] })]);
    expect(photo).toMatchObject({ kind: 'photo', tool: 'stock', input: { kind: 'photo', use: 'pexels:1' }, licence: 'Pexels' });
    expect(clip).toMatchObject({ kind: 'clip', preview: 'c.mp4', seconds: 12 });
    expect(similarQuery(photo)).toBe('red car night');
  });
});

describe('the filters', () => {
  const items: MediaItem[] = [
    ...stockItems([
      hit({ id: 'w', size: [1920, 1080], license: 'CC0' }), hit({ id: 't', size: [1080, 1920], license: 'CC BY' }),
      hit({ id: 's', kind: 'clip', seconds: 6, size: [1920, 1080] }), hit({ id: 'l', kind: 'clip', seconds: 45, size: [1920, 1080] }),
    ]).map((x, i) => ({ ...x, colour: ['#D62828', '#1D4ED8', '#2E7D32', '#111111'][i] })),
    ...iconItems(icons, 'rocket', 1), ...emojiItems(emoji, 'fire', undefined, 1).map((x) => ({ ...x, colour: '#F97316' })),
  ];
  const ids = (f: Parameters<typeof filterMedia>[1]) => filterMedia(items, f).map((x) => x.id);
  it('keeps what each asks', () => {
    expect(ids({ kind: 'clip' })).toEqual(['stock:pexels:s', 'stock:pexels:l']);
    expect(ids({ orientation: 'tall' })).toEqual(['stock:pexels:t']);
    expect(ids({ orientation: 'square' })).toEqual(['icon:rocket', 'emoji:fire']);
    expect(ids({ length: 'short' })).toEqual(['stock:pexels:s']);
    expect(ids({ length: 'long' })).toEqual(['stock:pexels:l']);
    expect(ids({ credit: 'credit' })).toEqual(['stock:pexels:t', 'icon:rocket', 'emoji:fire']);
    expect(ids({ credit: 'free' })).toEqual(['stock:pexels:w', 'stock:pexels:s', 'stock:pexels:l']);
    // an icon takes the film's colours: a colour asked leaves it in
    expect(ids({ colour: 'red' })).toEqual(['stock:pexels:w', 'icon:rocket']);
    expect(ids({ colour: 'orange' })).toEqual(['icon:rocket', 'emoji:fire']);
    expect(ids({ kind: 'photo', colour: 'blue' })).toEqual(['stock:pexels:t']);
  });
  it('names colours as a person would', () => {
    expect(['#D62828', '#F97316', '#FACC15', '#2E7D32', '#1D4ED8', '#7C3AED', '#EC4899', '#6B3E1F', '#0B0B0B', '#FAFAFA', '#8A8A8A'].map(colourName))
      .toEqual(['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'brown', 'black', 'white', 'grey']);
  });
});
