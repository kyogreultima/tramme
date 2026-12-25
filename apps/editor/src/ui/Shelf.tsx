// The Library tab (plan F1.3): the catalogue of shelf.ts as a grid of thumbnails drawn by the engine
// (shelf-thumbs.ts), by tab (favourites, recent uses, then layers, titles, effects, colours,
// backgrounds, transitions, sounds, models, my presets), searched in either language, filtered to the
// composition's shape. A click adds or applies (one undo); a title asks its words first, in the panel.
// The thumbnails that move play while the pointer or the focus is on them. Arrows move between the
// tiles, Enter takes one. On a phone it is a sheet of two columns.

import { computed, signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { listCommands } from '../ai/commands.ts';
import { runCommand } from '../ai/conversation.ts';
import { m, t, tr } from '../i18n/index.ts';
import { exportQueue } from '../export-queue.ts';
import { markUsed, shapeOf, SHELF_CATEGORIES, shelfEntries, shelfMarks, shelfOps, shelfShown, soundEntries, toggleFavourite, type ShelfCategory, type ShelfEntry } from '../shelf.ts';
import { drawThumb, soundThumb, ThumbQueue, type Thumb } from '../shelf-thumbs.ts';
import { samplesOf, soundLibrary } from '../sound.ts';
import { commit, comp, S, select, toast } from '../state.ts';
import { APP_VERSION } from '../version.ts';
import { Icon, kindIcon } from './icons.tsx';
import { addNodeLayer } from './LeftPanel.tsx';

type Tab = ShelfCategory | 'favourites' | 'recent';
const tab = signal<Tab>('layers');
const query = signal('');
const thisShape = signal(false);
/** the pictures of each entry, as addresses the page can show (blank: its icon over the frame) */
const pictures = signal<ReadonlyMap<string, { urls: string[]; blank: boolean } | null>>(new Map());
const sounds = signal<ShelfEntry[]>([]);
let soundsAsked = false;

/** the tools that write into the project (a sound's file, a kit's font) go the way of the / menu */
const WRITES = new Set(['sfx', 'kit']);

const entries = computed(() => [...shelfEntries(S.registry.value), ...sounds.value]);

let queue: ThumbQueue | null = null;
const thumbs = () => queue ??= new ThumbQueue(APP_VERSION, () => S.playing.peek() || exportQueue.jobs.some((j) => j.status === 'running'), (id, th: Thumb | null) => {
  const next = new Map(pictures.peek());
  next.set(id, th ? { urls: th.frames.map((f) => URL.createObjectURL(f)), blank: !!th.blank } : null);
  pictures.value = next;
});
const soundById = new Map<string, () => Promise<Thumb>>();

/** asks for an entry's thumbnail while its tile is on screen */
function want(e: ShelfEntry) {
  const base = new URL(S.docUrl.peek(), location.href).href;
  thumbs().want(e.id, soundById.get(e.id) ?? (() => drawThumb(e, S.registry.peek(), base)));
}

const TAB_ICONS: Record<Tab, string> = { favourites: 'star', recent: 'clock', layers: 'layers', titles: 'text', animations: 'play', transitions: 'split', effects: 'effects', colours: 'palette', backgrounds: 'image', sounds: 'audio', models: 'grid', mine: 'folder' };

export function ShelfPanel() {
  const [asking, setAsking] = useState<{ e: ShelfEntry; fields: string[]; values: Record<string, string> } | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (soundsAsked) return;
    soundsAsked = true;
    void soundLibrary().then((list) => {
      for (const s of list) soundById.set(`sound:${s.id}`, async () => soundThumb(s.title, (await samplesOf(s)).getChannelData(0)));
      sounds.value = soundEntries(list);
    }).catch(() => {});
  }, []);
  const all = entries.value, marks = shelfMarks.value;
  const shown = shelfShown(all, { category: tab.value, query: query.value, shape: thisShape.value ? shapeOf(comp.value) : undefined, marks });
  // the tabs: favourites and recent once there are some, then each category that has an entry (my presets always: it says how to fill it)
  const tabs = [
    ...(marks.favourites.length ? [['favourites', m('shelf.favourites')] as [Tab, string]] : []),
    ...(marks.recent.length ? [['recent', m('shelf.recent')] as [Tab, string]] : []),
    ...SHELF_CATEGORIES.filter(([c]) => c === 'mine' || all.some((e) => e.category === c)),
  ];

  const take = async (e: ShelfEntry, input: Record<string, unknown> = {}) => {
    const a = e.action, reg = S.registry.peek();
    if (a.kind === 'layer' && a.node && Object.values(a.node.props).some((d) => d.packFile)) { await addNodeLayer(a.node); markUsed(e.id); return; }
    if (a.kind === 'tool' && WRITES.has(a.tool)) {
      const cmd = listCommands(reg).find((c) => c.name === a.tool);
      if (cmd) { markUsed(e.id); void runCommand(cmd, { ...a.input, ...input }); }
      return;
    }
    const r = await shelfOps(e, { doc: S.doc.peek(), compId: S.compId.peek(), selection: S.selection.peek(), time: S.time.peek(), reg }, input);
    if ('needs' in r) {
      if (r.needs === 'input' && a.kind === 'tool') { setAsking({ e, fields: a.required, values: {} }); return; }
      toast(r.said ?? (r.needs === 'selection' ? t('shelf.needsSelection') : r.needs === 'cut' ? t('shelf.needsCut') : t('shelf.nothingHere')), 'info');
      return;
    }
    if (commit(r.label, r.ops)) { if (r.select) select(r.select); markUsed(e.id); setAsking(null); if (S.mobileTab.peek() === 'effects') S.mobileTab.value = 'viewport'; }
  };

  // arrows between the tiles: left and right in reading order, up and down by the grid's columns
  const keys = (ev: KeyboardEvent) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(ev.key)) return;
    const tiles = [...(grid.current?.querySelectorAll<HTMLButtonElement>('.shelf-pick') ?? [])];
    const i = tiles.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0 || !tiles.length) return;
    const top = tiles[0].offsetTop, columns = Math.max(1, tiles.filter((x) => x.offsetTop === top).length);
    const to = ev.key === 'ArrowLeft' ? i - 1 : ev.key === 'ArrowRight' ? i + 1 : ev.key === 'ArrowUp' ? i - columns : ev.key === 'ArrowDown' ? i + columns : ev.key === 'Home' ? 0 : tiles.length - 1;
    if (to < 0 || to >= tiles.length) return;
    ev.preventDefault();
    tiles[to].focus();
  };

  return (
    <div class="shelf">
      <div class="shelf-head">
        <div class="field"><Icon name="search" /><input type="search" value={query.value} placeholder={t('shelf.search')} aria-label={t('shelf.search')} spellcheck={false} onInput={(ev) => { query.value = (ev.target as HTMLInputElement).value; }} /></div>
        <button class={`icon-btn sm${thisShape.value ? ' on' : ''}`} aria-pressed={thisShape.value} title={t('shelf.thisFormat')} aria-label={t('shelf.thisFormat')} onClick={() => { thisShape.value = !thisShape.value; }}><Icon name="frame" /></button>
      </div>
      {!query.value.trim() && (
        <div class="shelf-tabs" role="tablist" aria-label={t('shelf.title')}>
          {tabs.map(([id, label]) => <button key={id} role="tab" aria-selected={tab.value === id} class={`chip${tab.value === id ? ' on' : ''}`} onClick={() => { tab.value = id; }}><Icon name={TAB_ICONS[id]} /><span>{t(label)}</span></button>)}
        </div>
      )}
      {asking && (
        <form class="shelf-ask" onSubmit={(ev) => { ev.preventDefault(); void take(asking.e, asking.values); }}>
          <div class="shelf-ask-title">{tr(asking.e.title)}</div>
          {asking.fields.map((f, i) => (
            <input key={f} class="field" value={asking.values[f] ?? ''} placeholder={t('shelf.words')} aria-label={`${tr(asking.e.title)} · ${f}`} autoFocus={i === 0}
              onInput={(ev) => setAsking({ ...asking, values: { ...asking.values, [f]: (ev.target as HTMLInputElement).value } })} />
          ))}
          <div class="shelf-ask-foot"><button type="button" class="btn ghost sm" onClick={() => setAsking(null)}>{t('common.cancel')}</button><button type="submit" class="btn solid sm" disabled={asking.fields.some((f) => !asking.values[f]?.trim())}>{t('shelf.add')}</button></div>
        </form>
      )}
      <div class="shelf-grid" role="list" ref={grid} onKeyDown={keys}>
        {!shown.length && <div class="empty">{tab.value === 'mine' && !query.value ? t('shelf.mineEmpty') : t('common.noMatch')}</div>}
        {shown.map((e) => <Tile key={e.id} e={e} favourite={marks.favourites.includes(e.id)} onTake={() => void take(e)} />)}
      </div>
    </div>
  );
}

function Tile({ e, favourite, onTake }: { e: ShelfEntry; favourite: boolean; onTake: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const pic = pictures.value.get(e.id);
  // made while on screen, let go when scrolled away
  useEffect(() => {
    const el = ref.current;
    if (!el || pictures.peek().has(e.id)) return;
    const seen = new IntersectionObserver(([x]) => { if (x.isIntersecting) want(e); else thumbs().drop(e.id); }, { rootMargin: '120px' });
    seen.observe(el);
    return () => seen.disconnect();
  }, [e.id]);
  useEffect(() => {
    if (!playing || !pic || pic.urls.length < 2) { setFrame(0); return; }
    const id = setInterval(() => setFrame((f) => (f + 1) % pic.urls.length), 140);
    return () => clearInterval(id);
  }, [playing, pic]);
  const icon = e.action.kind === 'layer' && e.action.node ? kindIcon(e.action.node.type) : TAB_ICONS[e.category];
  const name = tr(e.title);
  return (
    <div class="shelf-tile" role="listitem" ref={ref}>
      <button class="shelf-pick" title={e.detail ? `${name} · ${tr(e.detail)}` : name} onClick={onTake}
        onMouseEnter={() => setPlaying(true)} onMouseLeave={() => setPlaying(false)} onFocus={() => setPlaying(true)} onBlur={() => setPlaying(false)}>
        <span class="shelf-thumb">
          {pic ? <img src={pic.urls[Math.min(frame, pic.urls.length - 1)]} alt="" draggable={false} /> : null}
          {(!pic || pic.blank) && <Icon name={icon} />}
          {pic && pic.urls.length > 1 && <i class="shelf-moving" aria-hidden="true" />}
        </span>
        <span class="shelf-name">{name}</span>
      </button>
      <button class={`icon-btn xs shelf-star${favourite ? ' on' : ''}`} aria-pressed={favourite} title={favourite ? t('shelf.unfavourite') : t('shelf.favourite')} aria-label={`${favourite ? t('shelf.unfavourite') : t('shelf.favourite')} · ${name}`} onClick={() => toggleFavourite(e.id)}><Icon name="star" /></button>
    </div>
  );
}
