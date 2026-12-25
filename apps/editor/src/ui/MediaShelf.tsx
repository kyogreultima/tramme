// The Library's Media tab (plan F17.2): photos and clips of the free libraries, icons and emoji of the packs,
// browsed as a grid. The Library's search field searches here, in French or English; chips choose the kind,
// selects filter by shape, colour, length and licence. A clip plays on its tile while the pointer rests on it;
// "Similar" searches more like a tile. A tile is taken the way every Library tile is: a click, Enter or a tap
// keeps it, a drag puts it where it is dropped on the picture or at the moment it is dropped on the timeline.
// Without the network, the icons and emoji are still here, and a line says why the photos are not.

import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { m, t } from '../i18n/index.ts';
import { searchStock, rememberHits, type StockSource } from '../stock.ts';
import {
  COLOURS, colourOf, emojiItems, englishQuery, filterMedia, iconItems, MEDIA_KINDS, mediaEntry, similarQuery, stockItems,
  type Colour, type Credit, type EmojiData, type IconData, type Length, type MediaFilters, type MediaItem, type MediaKind, type Orientation,
} from '../media-shelf.ts';
import type { ShelfEntry } from '../shelf.ts';
import { Icon } from './icons.tsx';

const kind = signal<MediaKind>('photo');
const filters = signal<Omit<MediaFilters, 'kind'>>({});
const found = signal<{ key: string; items: MediaItem[]; failed: StockSource[]; busy: boolean }>({ key: '', items: [], failed: [], busy: false });
/** each picture's main colour, read once the colour filter is asked */
const colours = signal<ReadonlyMap<string, string | null>>(new Map());

let icons: Promise<IconData> | null = null, emoji: Promise<EmojiData> | null = null;
const packData = <T,>(url: string): Promise<T> => fetch(url).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() as Promise<T>; });
let asking: AbortController | null = null;

const KIND_NAMES: Record<MediaKind, string> = { photo: m('media.photo'), clip: m('media.clip'), icon: m('media.icon'), emoji: m('media.emoji') };
const KIND_ICONS: Record<MediaKind, string> = { photo: 'image', clip: 'film', icon: 'star', emoji: 'chat' };
const COLOUR_NAMES: Record<Colour, string> = { red: m('media.red'), orange: m('media.orange'), yellow: m('media.yellow'), green: m('media.green'), blue: m('media.blue'), purple: m('media.purple'), pink: m('media.pink'), brown: m('media.brown'), black: m('media.black'), white: m('media.white'), grey: m('media.grey') };

/** what the kind and the words find: the packs' own, or the libraries' (asked once per words) */
async function look(k: MediaKind, words: string) {
  const key = `${k}\n${words}`;
  if (found.peek().key === key && !found.peek().busy) return;
  asking?.abort();
  const ask = asking = new AbortController();
  found.value = { key, items: k === found.peek().key.split('\n')[0] ? found.peek().items : [], failed: [], busy: true };
  try {
    let items: MediaItem[] = [], failed: StockSource[] = [];
    if (k === 'icon') items = iconItems(await (icons ??= packData<IconData>('/plugins/icons/lucide.json').catch((e) => { icons = null; throw e; })), words);
    else if (k === 'emoji') items = emojiItems(await (emoji ??= packData<EmojiData>('/plugins/emoji/index.json').catch((e) => { emoji = null; throw e; })), words);
    else if (words.trim()) {
      const r = await searchStock(k, englishQuery(words), 24, ask.signal);
      rememberHits(r.hits);
      items = stockItems(r.hits);
      failed = r.failed;
    }
    if (ask === asking) found.value = { key, items, failed, busy: false };
  } catch {
    if (ask === asking) found.value = { key, items: [], failed: k === 'photo' || k === 'clip' ? ['pexels', 'openverse'] : [], busy: false };
  }
}

/** the colours of what is shown, read when a colour is asked (a picture at a time) */
async function readColours(items: MediaItem[]) {
  for (const x of items) {
    if (x.kind === 'icon' || colours.peek().has(x.id)) continue;
    const c = await colourOf(x.thumb);
    colours.value = new Map(colours.peek()).set(x.id, c);
  }
}

/** the kind, the filters and what is said of the search, above the grid */
export function MediaBar({ query }: { query: string }) {
  const k = kind.value, f = filters.value, words = query.trim();
  const { items, failed, busy } = found.value;
  const shown = shownNow(query);
  const set = (more: Partial<typeof f>) => { filters.value = { ...f, ...more }; };
  const pick = <T extends string>(v: string) => (v ? v as T : undefined);
  const stock = k === 'photo' || k === 'clip';
  const offline = stock && !busy && !!words && !items.length && failed.length > 0;
  return (
    <div class="media-bar">
      <div class="media-kinds" role="radiogroup" aria-label={t('media.kind')}>
        {MEDIA_KINDS.map((x) => <button key={x} role="radio" aria-checked={k === x} class={`chip${k === x ? ' on' : ''}`} onClick={() => { kind.value = x; }}><Icon name={KIND_ICONS[x]} /><span>{t(KIND_NAMES[x])}</span></button>)}
      </div>
      <div class="media-filters">
        {stock && (
          <select class="field sm" aria-label={t('media.orientation')} value={f.orientation ?? ''} onChange={(ev) => set({ orientation: pick<Orientation>((ev.target as HTMLSelectElement).value) })}>
            <option value="">{t('media.anyOrientation')}</option><option value="wide">{t('media.wide')}</option><option value="tall">{t('media.tall')}</option><option value="square">{t('media.square')}</option>
          </select>
        )}
        {k !== 'icon' && (
          <select class="field sm" aria-label={t('media.colour')} value={f.colour ?? ''} onChange={(ev) => set({ colour: pick<Colour>((ev.target as HTMLSelectElement).value) })}>
            <option value="">{t('media.anyColour')}</option>{COLOURS.map((c) => <option key={c} value={c}>{t(COLOUR_NAMES[c])}</option>)}
          </select>
        )}
        {k === 'clip' && (
          <select class="field sm" aria-label={t('media.length')} value={f.length ?? ''} onChange={(ev) => set({ length: pick<Length>((ev.target as HTMLSelectElement).value) })}>
            <option value="">{t('media.anyLength')}</option><option value="short">{t('media.short')}</option><option value="medium">{t('media.medium')}</option><option value="long">{t('media.long')}</option>
          </select>
        )}
        {stock && (
          <select class="field sm" aria-label={t('media.licence')} value={f.credit ?? ''} onChange={(ev) => set({ credit: pick<Credit>((ev.target as HTMLSelectElement).value) })}>
            <option value="">{t('media.anyLicence')}</option><option value="free">{t('media.free')}</option><option value="credit">{t('media.credit')}</option>
          </select>
        )}
      </div>
      {stock && !words && <div class="empty">{t('media.searchHint')}</div>}
      {offline && <div class="empty">{t('media.offline')}</div>}
      {stock && !offline && failed.length > 0 && <div class="hint">{t('media.noAnswer', { sources: failed.join(', ') })}</div>}
      {busy && !items.length && <div class="empty">{t('media.searching')}</div>}
      {!busy && (!stock || !!words) && !offline && !shown.length && <div class="empty">{t('media.nothing')}</div>}
    </div>
  );
}

/** what the filters keep of what was found, each picture with its colour once read */
function shownNow(query: string): MediaItem[] {
  const known = colours.value;
  void query;
  return filterMedia(found.value.items.map((x) => (known.get(x.id) ? { ...x, colour: known.get(x.id)! } : x)), { ...filters.value, kind: kind.value });
}

/** the tiles, in the Library's grid (its arrows move between them); the search follows the words and the kind */
export function MediaTiles({ query, setQuery, tile }: { query: string; setQuery: (q: string) => void; tile: (e: ShelfEntry, similar: () => void) => ComponentChildren }) {
  const k = kind.value, words = query.trim(), f = filters.value;
  useEffect(() => {
    const wait = setTimeout(() => void look(k, words), words ? 350 : 0);
    return () => clearTimeout(wait);
  }, [k, words]);
  const items = found.value.items;
  useEffect(() => { if (f.colour) void readColours(items); }, [f.colour, items]);
  return <>{shownNow(query).map((x) => tile(mediaEntry(x), () => { kind.value = x.kind; setQuery(similarQuery(x)); }))}</>;
}
