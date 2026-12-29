// The Library tab (plan F1.3): the catalogue of shelf.ts as a grid of thumbnails drawn by the engine
// (shelf-thumbs.ts), by tab (favourites, recent uses, then layers, titles, effects, colours,
// backgrounds, transitions, sounds, models, my presets), searched in either language, filtered to the
// composition's shape. A click adds or applies (one undo); a title asks its words first, in the panel.
// The thumbnails that move play while the pointer or the focus is on them. Arrows move between the
// tiles, Enter takes one. On a phone it is a sheet of two columns.

import { computed, signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { m, num, t, tr } from '../i18n/index.ts';
import type { SoundEntry } from '@tramme/core';
import { exportQueue } from '../export-queue.ts';
import { shapeOf, SHELF_CATEGORIES, shelfEntries, shelfMarks, shelfShown, soundEntries, toggleFavourite, type ShelfCategory, type ShelfEntry } from '../shelf.ts';
import { cutSubject, drawThumb, lookSubject, thumbId, soundThumb, ThumbQueue, type LookSubject, type Thumb } from '../shelf-thumbs.ts';
import { samplesOf, soundLibrary } from '../sound.ts';
import { hear, stopHearing } from './hear.ts';
import { prefs, setPrefs } from '../settings.ts';
import { comp, commit, S, toast } from '../state.ts';
import { presetFile, presetHome, removeProjectPresetOps } from '../my-presets.ts';
import { projectAssetUrl } from '../project-asset-url.ts';
import { saveBlob } from '../download.ts';
import { catalogue, publishPlugin } from '../market.ts';
import { account } from '../accounts.ts';
import { uninstall } from '../installed.ts';
import { importPluginFiles } from '../plugin-install.ts';
import { openMenu, Seg } from './controls.tsx';
import { APP_VERSION } from '../version.ts';
import { Icon, kindIcon } from './icons.tsx';
import { runAccepted, SHELF_MIME, shelfAsking, shelfDragged, takeShelf, tryShelf, untryShelf } from './shelf-take.ts';
import { foleyProposals, isMine, similarSounds, type FoleyProposal } from '../foley.ts';
import { listCommands } from '../ai/commands.ts';
import { MediaBar, MediaTiles } from './MediaShelf.tsx';
import { TRANSITION_PACKS, wantedPacks, wantPacks } from '../packs.ts';
import { choiceName, choiceOf, choiceOfWord, choiceWord, sameChoice, transitionOf } from '../transitions.ts';

export type ShelfTab = ShelfCategory | 'favourites' | 'recent';
type Tab = ShelfTab;
const tab = signal<Tab>('layers');
const query = signal('');
/** the Library opened on a tab, its search cleared (the cut's menu sends to the transitions: plan G2.2) */
export function openShelfTab(t: ShelfTab) { tab.value = t; query.value = ''; }
/** the transitions read when first asked for (plan G2.2): what loads now, so the tab says so */
const loading = signal(false);
const loadPacks = (files: readonly string[]) => { if (files.every((f) => wantedPacks.peek().has(f))) return; loading.value = true; void wantPacks(files).finally(() => { loading.value = false; }); };
const thisShape = signal(false);
/** the pictures of each entry, as addresses the page can show (blank: its icon over the frame) */
const pictures = signal<ReadonlyMap<string, { urls: string[]; blank: boolean } | null>>(new Map());
const sounds = signal<ShelfEntry[]>([]);
let soundsAsked = false;

const entries = computed(() => [...shelfEntries(S.registry.value), ...sounds.value]);

let queue: ThumbQueue | null = null;
const thumbs = () => queue ??= new ThumbQueue(APP_VERSION, () => S.playing.peek() || exportQueue.jobs.some((j) => j.status === 'running'), (id, th: Thumb | null) => {
  const next = new Map(pictures.peek());
  next.set(id, th ? { urls: th.frames.map((f) => URL.createObjectURL(f)), blank: !!th.blank } : null);
  pictures.value = next;
});
const soundById = new Map<string, () => Promise<Thumb>>();
/** the sounds of the library by their entry's id, heard on a tile (plan F13.1) */
const soundOf = new Map<string, SoundEntry>();
/** the sounds tab (plan M12): the sounds like one, only the user's own, the sounds proposed for the moves open */
const soundsLike = signal<string | null>(null);
const mineOnly = signal(false);
const foleyOpen = signal(false);
/** a sound tile's « sounds like this » */
const likeOf = (e: ShelfEntry) => (e.category === 'sounds' && soundOf.has(e.id) ? () => { soundsLike.value = soundOf.get(e.id)!.id; } : undefined);

/** the person's own picture the colour looks are shown on: the chosen video or image layer, at the playhead (plan F9.2) */
let lastOn: LookSubject | null = null;
const lookOn = computed(() => {
  // while the film plays, the pictures stay those of where it was paused
  if (S.playing.value) return lastOn;
  const on = lookSubject(S.doc.value, S.compId.value, S.selection.value, S.time.value);
  return (lastOn = on && lastOn?.key === on.key ? lastOn : on);
});

/** the chosen clip's cut the transitions are shown on, played around it (plan G3) */
let lastCut: LookSubject | null = null;
const cutOn = computed(() => {
  const on = cutSubject(S.doc.value, S.compId.value, S.selection.value);
  return (lastCut = on && lastCut?.key === on.key ? lastCut : on);
});
/** the person's own pictures an entry is shown on, if any */
const subjectOf = (e: ShelfEntry, peek = false) => (e.category === 'colours' ? (peek ? lookOn.peek() : lookOn.value) : e.category === 'transitions' ? (peek ? cutOn.peek() : cutOn.value) : null);

/** asks for an entry's thumbnail while its tile is on screen */
function want(e: ShelfEntry) {
  const base = new URL(S.docUrl.peek(), location.href).href, on = subjectOf(e, true);
  thumbs().want(thumbId(e, on), soundById.get(e.id) ?? (() => drawThumb(e, S.registry.peek(), base, on)));
}

/** how long the pointer rests on a tile before it is tried on the chosen layers */
const HOVER_TRY = 700;

const TAB_ICONS: Record<Tab, string> = { favourites: 'star', recent: 'clock', layers: 'layers', titles: 'text', animations: 'play', transitions: 'split', effects: 'effects', colours: 'palette', backgrounds: 'image', sounds: 'audio', media: 'film', models: 'grid', mine: 'folder' };

export function ShelfPanel() {
  const asking = shelfAsking.value;
  const setAsking = (v: typeof asking) => { shelfAsking.value = v; };
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (soundsAsked) return;
    soundsAsked = true;
    void soundLibrary().then((list) => {
      for (const s of list) { soundById.set(`sound:${s.id}`, async () => soundThumb(s.title, (await samplesOf(s)).getChannelData(0))); soundOf.set(`sound:${s.id}`, s); }
      sounds.value = soundEntries(list);
    }).catch(() => {});
  }, []);
  // the Transitions tab reads the chosen transitions the first time it opens (plan G2.2)
  useEffect(() => { if (tab.value === 'transitions') loadPacks(TRANSITION_PACKS.chosen); }, [tab.value]);
  const all = entries.value, marks = shelfMarks.value;
  let shown = shelfShown(all, { category: tab.value, query: query.value, shape: thisShape.value ? shapeOf(comp.value) : undefined, marks });
  // the sounds tab: like one sound, or only the user's own (plan M12)
  const like = tab.value === 'sounds' ? soundsLike.value : null;
  if (like) { const byId = new Map(all.map((e) => [e.id, e])); shown = similarSounds([...soundOf.values()], like).map((x) => byId.get(`sound:${x.id}`)).filter((e): e is ShelfEntry => !!e); }
  else if (tab.value === 'sounds' && mineOnly.value) shown = shown.filter((e) => { const s = soundOf.get(e.id); return !!s && isMine(s); });
  // the tabs: favourites and recent once there are some, then each category that has an entry (my presets always: it says how to fill it)
  const tabs = [
    ...(marks.favourites.length ? [['favourites', m('shelf.favourites')] as [Tab, string]] : []),
    ...(marks.recent.length ? [['recent', m('shelf.recent')] as [Tab, string]] : []),
    ...SHELF_CATEGORIES.filter(([c]) => c === 'mine' || c === 'media' || all.some((e) => e.category === c)),
  ];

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
      {(!query.value.trim() || tab.value === 'media') && (
        <div class="shelf-tabs" role="tablist" aria-label={t('shelf.title')}>
          {tabs.map(([id, label]) => <button key={id} role="tab" aria-selected={tab.value === id} class={`chip${tab.value === id ? ' on' : ''}`} onClick={() => { tab.value = id; }}><Icon name={TAB_ICONS[id]} /><span>{t(label)}</span></button>)}
        </div>
      )}
      {asking && (
        <form class="shelf-ask" onSubmit={(ev) => { ev.preventDefault(); void takeShelf(asking.e, asking.values); }}>
          <div class="shelf-ask-title">{tr(asking.e.title)}</div>
          {asking.fields.map((f, i) => (
            <input key={f} class="field" value={asking.values[f] ?? ''} placeholder={t('shelf.words')} aria-label={`${tr(asking.e.title)} · ${f}`} autoFocus={i === 0}
              onInput={(ev) => setAsking({ ...asking, values: { ...asking.values, [f]: (ev.target as HTMLInputElement).value } })} />
          ))}
          <div class="shelf-ask-foot"><button type="button" class="btn ghost sm" onClick={() => setAsking(null)}>{t('common.cancel')}</button><button type="submit" class="btn solid sm" disabled={asking.fields.some((f) => !asking.values[f]?.trim())}>{t('shelf.add')}</button></div>
        </form>
      )}
      {(tab.value === 'animations' || tab.value === 'transitions') && !query.value && (
        <label class="shelf-pair"><input type="checkbox" checked={prefs.value.pairSounds} onChange={(ev) => setPrefs({ pairSounds: (ev.target as HTMLInputElement).checked })} /><span>{t('shelf.pairSounds')}</span></label>
      )}
      {tab.value === 'transitions' && !query.value && <DefaultTransition />}
      {tab.value === 'transitions' && !query.value && (loading.value || TRANSITION_PACKS.all.some((f) => !wantedPacks.value.has(f))) && (
        <div class="shelf-mine-bar">
          {loading.value
            ? <span class="hint">{t('shelf.transitionsLoading')}</span>
            : <button class="btn ghost sm" onClick={() => loadPacks(TRANSITION_PACKS.all)}><Icon name="plus" />{t('shelf.moreTransitions')}</button>}
        </div>
      )}
      {tab.value === 'mine' && (
        <div class="shelf-mine-bar">
          <label class="btn ghost sm"><Icon name="upload" />{t('myPresets.import')}
            <input type="file" accept=".tramme-preset" multiple style={{ display: 'none' }} onChange={(ev) => { const f = (ev.target as HTMLInputElement).files; if (f) void importPluginFiles(f); (ev.target as HTMLInputElement).value = ''; }} />
          </label>
        </div>
      )}
      {tab.value === 'media' && <MediaBar query={query.value} />}
      {tab.value === 'sounds' && (
        <div class="shelf-mine-bar shelf-sound-bar">
          {like
            ? <><span class="faint" data-sounds-like={like}>{t('foley.like', { name: soundOf.get(`sound:${like}`)?.title ?? like })}</span><button class="icon-btn xs" title={t('foley.allSounds')} aria-label={t('foley.allSounds')} onClick={() => { soundsLike.value = null; }}><Icon name="x" /></button></>
            : <Seg size="sm" value={mineOnly.value ? 'mine' : 'all'} options={[['all', t('foley.all')], ['mine', t('foley.mine')]]} onChange={(v) => { mineOnly.value = v === 'mine'; }} ariaLabel={t('foley.which')} />}
          <button class={`btn ghost sm${foleyOpen.value ? ' on' : ''}`} data-foley-open aria-pressed={foleyOpen.value} onClick={() => { foleyOpen.value = !foleyOpen.value; }}><Icon name="wand" />{t('foley.suggest')}</button>
        </div>
      )}
      {tab.value === 'sounds' && foleyOpen.value && <FoleyList />}
      <div class="shelf-grid" role="list" ref={grid} onKeyDown={keys}>
        {tab.value === 'media' && <MediaTiles query={query.value} setQuery={(q) => { query.value = q; }} tile={(e, similar) => <Tile key={e.id} e={e} favourite={false} onTake={() => void takeShelf(e)} onSimilar={similar} />} />}
        {tab.value !== 'media' && !shown.length && <div class="empty">{tab.value === 'mine' && !query.value ? t('shelf.mineEmpty') : t('common.noMatch')}</div>}
        {tab.value === 'media' ? null : (tab.value === 'mine' || tab.value === 'colours' || tab.value === 'backgrounds' || tab.value === 'sounds' || tab.value === 'titles' || tab.value === 'animations' || tab.value === 'transitions') && !query.value
          // my presets by folder, the ones in none last; the colour looks by family, in the order they come
          ? byFolder(shown, tab.value === 'mine').map(([folder, list]) => [
            // a tab's entries in no folder (the titles of the cards) come last, under no heading
            (tab.value === 'mine' || folder || tab.value === 'colours') && (tab.value === 'transitions'
              // a family of transitions, and one of it at random on the chosen cut (plan G3)
              ? <div key={`folder:${folder}`} class="shelf-folder shelf-family"><span>{familyName(folder)}</span>
                <button class="icon-btn xs" title={t('shelf.randomInFamily', { family: familyName(folder) })} aria-label={t('shelf.randomInFamily', { family: familyName(folder) })} onClick={() => { const e = randomIn(list); if (e) void takeShelf(e); }}><Icon name="shuffle" /></button></div>
              : <div key={`folder:${folder}`} class="shelf-folder" role="presentation">{tab.value === 'mine' ? folder || t('myPresets.noFolder') : tr(folder) || t('shelf.otherLooks')}</div>),
            ...list.map((e) => <Tile key={e.id} e={e} favourite={marks.favourites.includes(e.id)} onTake={() => void takeShelf(e)} onSimilar={likeOf(e)} />),
          ])
          : shown.map((e) => <Tile key={e.id} e={e} favourite={marks.favourites.includes(e.id)} onTake={() => void takeShelf(e)} onSimilar={likeOf(e)} />)}
      </div>
    </div>
  );
}

/** the default transition (plan G4): its name and its length, which Shift+T and « every cut » use */
function DefaultTransition() {
  const p = prefs.value, name = choiceName(choiceOfWord(p.defaultTransition), S.registry.value);
  return (
    <div class="shelf-default">
      <span class="faint">{t('shelf.defaultTransition')}</span><b title={name}>{name}</b>
      <label class="shelf-default-len"><input type="number" class="field" min={0.04} max={10} step={0.05} value={p.defaultTransitionSeconds} aria-label={t('shelf.defaultTransitionLength')}
        onChange={(ev) => { const v = Number((ev.target as HTMLInputElement).value); if (Number.isFinite(v) && v >= 0.04) setPrefs({ defaultTransitionSeconds: Math.min(10, v) }); }} /><span class="faint">s</span></label>
    </div>
  );
}

/** a transition's tile: made the default */
function transitionMenu(at: MouseEvent, e: ShelfEntry) {
  if (e.action.kind !== 'transition') return;
  const choice = e.action.transition;
  openMenu(at, [{ label: t('timeline.makeDefaultTransition'), icon: 'star', check: choiceWord(choice) === prefs.peek().defaultTransition, onClick: () => { setPrefs({ defaultTransition: choiceWord(choice) }); toast(t('timeline.defaultTransitionSet', { name: choiceName(choice, S.registry.peek()) }), 'info'); } }]);
}

/** a family of transitions as the tab names it: its category without the « Transitions · » all of them share */
const familyName = (folder: string) => tr(folder).split(' · ').pop()!;

/** a transition of the family at random, never the one the chosen clip already carries */
function randomIn(list: ShelfEntry[]): ShelfEntry | undefined {
  const l = comp.peek().layers[S.selection.peek()[0]], had = l ? transitionOf(l) : undefined;
  const now = had ? choiceOf(had) : null;
  const pool = list.filter((e) => e.action.kind === 'transition' && !(now && sameChoice(e.action.transition, now)));
  return pool[Math.floor(Math.random() * pool.length)];
}

/** entries grouped by their folder, the ones in none last; the folders in alphabetical order, or in the order they come */
function byFolder(list: ShelfEntry[], sorted: boolean): [string, ShelfEntry[]][] {
  const groups = new Map<string, ShelfEntry[]>();
  for (const e of list) { const f = e.group ?? ''; groups.set(f, [...(groups.get(f) ?? []), e]); }
  return [...groups].sort(([a], [b]) => (a ? (b ? (sorted ? a.localeCompare(b) : 0) : -1) : b ? 1 : 0));
}

function Tile({ e, favourite, onTake, onSimilar }: { e: ShelfEntry; favourite: boolean; onTake: () => void; onSimilar?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const id = thumbId(e, subjectOf(e)), pic = e.thumb ? { urls: [e.thumb], blank: false } : pictures.value.get(id);
  // made while on screen, let go when scrolled away
  useEffect(() => {
    const el = ref.current;
    if (!el || e.thumb || pictures.peek().has(id)) return;
    const seen = new IntersectionObserver(([x]) => { if (x.isIntersecting) want(e); else thumbs().drop(id); }, { rootMargin: '120px' });
    seen.observe(el);
    return () => seen.disconnect();
  }, [id]);
  useEffect(() => {
    if (!playing || !pic || pic.urls.length < 2) { setFrame(0); return; }
    const id = setInterval(() => setFrame((f) => (f + 1) % pic.urls.length), 140);
    return () => clearInterval(id);
  }, [playing, pic]);
  // a long hover tries it on the chosen layers; leaving, clicking or dragging takes the try back
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopTry = () => { if (hold.current) clearTimeout(hold.current); hold.current = null; untryShelf(e); if (soundOf.has(e.id)) stopHearing(); };
  const sound = soundOf.get(e.id);
  useEffect(() => stopTry, [e.id]);
  const icon = e.action.kind === 'layer' && e.action.node ? kindIcon(e.action.node.type) : TAB_ICONS[e.category];
  const name = e.suffix ? `${tr(e.title)} · ${tr(e.suffix)}` : tr(e.title);
  return (
    <div class="shelf-tile" role="listitem" ref={ref} onContextMenu={e.category === 'mine' ? (ev) => { ev.preventDefault(); presetMenu(ev, e); } : e.action.kind === 'transition' ? (ev) => { ev.preventDefault(); transitionMenu(ev, e); } : undefined}>
      <button class="shelf-pick" title={[name, e.detail ? tr(e.detail) : '', e.tags?.join(', ') ?? ''].filter(Boolean).join(' · ')} onClick={() => { stopTry(); onTake(); }} draggable
        onDragStart={(ev) => { stopTry(); shelfDragged.value = e; ev.dataTransfer?.setData(SHELF_MIME, e.id); if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'copy'; }}
        onDragEnd={() => { shelfDragged.value = null; }}
        onPointerEnter={(ev) => { setPlaying(true); if (sound) { if (ev.pointerType === 'mouse') hear(sound); } else if (ev.pointerType === 'mouse') hold.current = setTimeout(() => void tryShelf(e), HOVER_TRY); }}
        onPointerLeave={() => { setPlaying(false); stopTry(); }} onFocus={() => { setPlaying(true); if (sound) hear(sound); }} onBlur={() => { setPlaying(false); if (sound) stopHearing(); }}>
        <span class={`shelf-thumb${e.media?.kind === 'icon' || e.media?.kind === 'emoji' ? ' contain' : ''}`}>
          {pic ? <img src={pic.urls[Math.min(frame, pic.urls.length - 1)]} alt="" draggable={false} loading="lazy" /> : null}
          {e.preview && playing && <video src={e.preview} muted autoplay loop playsInline aria-hidden="true" />}
          {(!pic || pic.blank) && <Icon name={icon} />}
          {pic && pic.urls.length > 1 && <i class="shelf-moving" aria-hidden="true" />}
          {e.seconds !== undefined && <span class="shelf-seconds">{t('shelf.seconds', { n: num(e.seconds, 1) })}</span>}
        </span>
        <span class="shelf-name">{name}</span>
        {e.category === 'sounds' && e.detail && <span class="shelf-sub">{tr(e.detail)}</span>}
      </button>
      {onSimilar && <button class={`icon-btn xs shelf-star${e.category === 'sounds' ? ' shelf-like' : ''}`} data-similar title={t('media.similarTo', { name })} aria-label={t('media.similarTo', { name })} onClick={onSimilar}><Icon name="search" /></button>}
      {(!onSimilar || e.category === 'sounds') && <button class={`icon-btn xs shelf-star${favourite ? ' on' : ''}`} aria-pressed={favourite} title={favourite ? t('shelf.unfavourite') : t('shelf.favourite')} aria-label={`${favourite ? t('shelf.unfavourite') : t('shelf.favourite')} · ${name}`} onClick={() => toggleFavourite(e.id)}><Icon name="star" /></button>}
    </div>
  );
}

/** a preset of mine: exported as a file, shared on the marketplace (one kept for every project), or taken away */
function presetMenu(at: MouseEvent, e: ShelfEntry) {
  const p = e.action.kind === 'layer' || e.action.kind === 'tree' || e.action.kind === 'style' || e.action.kind === 'stack' ? e.action.preset : undefined;
  const doc = S.doc.peek(), home = presetHome(e.from, doc);
  if (!p || !home) return;
  const name = p.title ?? p.name;
  const read = async (src: string) => { const r = await fetch(projectAssetUrl(src, S.docUrl.peek())); return r.ok ? r.blob() : null; };
  const lib = 'library' in home ? home.library : null;
  const canShare = !!lib && !!catalogue.value && account.value.status === 'in' && !lib.manifest.id.startsWith('local/');
  openMenu(at, [
    { label: t('myPresets.export'), icon: 'download', onClick: () => { void presetFile(p, e.from, doc, read).then(async (f) => { if (await saveBlob(f, f.name)) toast(t('myPresets.exported', { name }), 'info'); }).catch((err) => toast((err as Error).message, 'error')); } },
    { label: t('myPresets.share'), icon: 'upload', disabled: !canShare, hint: lib ? undefined : t('myPresets.onlyLibrary'), onClick: () => { if (lib) void publishPlugin(lib).then((r) => toast(r.state === 'listed' ? t('market.published') : t('market.inReview'), 'info')).catch((err) => toast((err as Error).message, 'error')); } },
    'sep',
    { label: t('myPresets.remove'), icon: 'trash', onClick: () => { if (lib) void uninstall(lib).catch((err) => toast((err as Error).message, 'error')); else if ('project' in home) commit(t('myPresets.remove'), removeProjectPresetOps(S.doc.peek(), home.project)); } },
  ]);
}

const FOLEY_KIND: Record<FoleyProposal['kind'], string> = { cut: m('foley.kind.cut'), move: m('foley.kind.move'), land: m('foley.kind.land'), appear: m('foley.kind.appear') };

/**
 * A sound proposed for each visible move of the film (plan M12): read from
 * the cues of the picture, each with its moment, what moves and the sound,
 * heard on a press, ticked or not; the ticked ones are laid down together.
 */
function FoleyList() {
  const [list, setList] = useState<(FoleyProposal & { on: boolean })[] | null>(null);
  const [busy, setBusy] = useState(false);
  const version = S.doc.value, compId = S.compId.value;
  useEffect(() => {
    let live = true;
    const abort = new AbortController();
    setList(null);
    const timer = setTimeout(async () => {
      try {
        const [{ checkContext }, { cuesOf }] = await Promise.all([import('../export-checks.ts'), import('../sound.ts')]);
        const doc = S.doc.peek(), base = new URL(S.docUrl.peek(), location.href);
        const ctx = checkContext(doc, S.registry.peek(), compId, (src) => new URL(src, base).href, abort.signal);
        const [cues, lib] = await Promise.all([cuesOf(ctx), soundLibrary()]);
        if (live) setList(foleyProposals(cues, lib).map((x) => ({ ...x, on: x.weight === 'hero' || x.kind !== 'move' })));
      } catch { if (live) setList([]); }
    }, 300);
    return () => { live = false; abort.abort(); clearTimeout(timer); };
  }, [version, compId]);
  const ticked = list?.filter((x) => x.on) ?? [];
  const place = async () => {
    const sfx = listCommands(S.registry.peek()).find((c) => c.name === 'sfx');
    if (!sfx || !ticked.length) return;
    setBusy(true);
    try {
      // one run of the sound tool for each sound, at all its moments
      const bySound = new Map<string, number[]>();
      for (const x of ticked) bySound.set(x.sound, [...(bySound.get(x.sound) ?? []), x.t]);
      for (const [sound, times] of bySound) await runAccepted(sfx, { sound, at: times.join(', '), align: 'peak', vary: false }, t('foley.said', { n: times.length }));
      foleyOpen.value = false;
    } finally { setBusy(false); }
  };
  const name = (layer: string) => S.doc.peek().compositions[compId]?.layers[layer]?.name ?? layer;
  return (
    <div class="foley" data-foley>
      {list === null && <div class="hint">{t('foley.reading')}</div>}
      {list && !list.length && <div class="hint">{t('foley.none')}</div>}
      {list && list.length > 0 && (
        <>
          <div class="foley-list">
            {list.map((x, i) => (
              <label class="foley-row" key={`${x.t}:${x.layer}`} data-foley-row={x.t.toFixed(2)}>
                <input type="checkbox" checked={x.on} onChange={(ev) => setList(list.map((y, k) => (k === i ? { ...y, on: (ev.target as HTMLInputElement).checked } : y)))} />
                <span class="mono faint">{num(x.t, 2)} s</span>
                <span class="grow" title={name(x.layer)}>{t(FOLEY_KIND[x.kind])} · {name(x.layer)}{x.weight === 'hero' ? ` · ${t('foley.hero')}` : ''}</span>
                <button type="button" class="link" title={t('foley.hear')} onClick={(ev) => { ev.preventDefault(); const s = soundOf.get(`sound:${x.sound}`); if (s) hear(s); }}>{x.title}</button>
              </label>
            ))}
          </div>
          <div class="shelf-ask-foot">
            <button type="button" class="btn ghost sm" onClick={() => setList(list.map((y) => ({ ...y, on: !ticked.length })))}>{ticked.length ? t('foley.untickAll') : t('foley.tickAll')}</button>
            <button type="button" class="btn solid sm" data-foley-place disabled={busy || !ticked.length} onClick={() => { void place(); }}>{t('foley.place', { n: ticked.length })}</button>
          </div>
        </>
      )}
    </div>
  );
}
