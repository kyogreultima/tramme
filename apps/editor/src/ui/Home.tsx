// Home screen: a film starts from words. The direction box takes what the
// user wants (the subject, the tone, the length) and the material it is made
// from (documents, pictures, videos, sounds, a whole folder, dropped or
// picked), in the format chosen; the project opens in the studio with the
// assistant already at work. Below, the projects in storage, most recent
// first, and the examples. A blank project, a .tramme archive or a Lottie
// animation are a menu away; each card opens its project, its menu renames,
// duplicates, saves the archive on the computer or deletes.

import { FRAME_RATES, type TrammeDoc } from '@tramme/core';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { acceptOf, DOCUMENT, parseDocument, type Manifest } from '@tramme/project';
import { copyFrame, playLoop, type Play } from '../hover-play.ts';
import { sandboxedDoc } from '../installed.ts';
import { editorRenderer } from '../render-options.ts';
import { editorRegistry } from '../vocabulary.ts';
import { api, ApiError } from '../api.ts';
import { lastProjects } from '../project-list.ts';
import { saveBlob } from '../download.ts';
import { safeName } from '../files.ts';
import { ago } from '../model.ts';
import { createFromWords, droppedOf, importArchive, ImportError, importFile, importSources, importVideo, isSourceFile, isVideoFile, pickedOf, type Picked, type Progress } from '../importer.ts';
import { remix } from '../gallery.ts';
import { kindOf } from '../sources.ts';
import { S, toast } from '../state.ts';
import { listCommands, type Command } from '../ai/commands.ts';
import { packCommands, shippedPacks } from '../packs.ts';
import { MarkedField, useCommandMenu, useMentionMenu } from './composer.tsx';
import { listStyles, readStyle, styleWords } from '../style.ts';
import { expandMentions, tagOfName } from '../mentions.ts';
import { MicButton, writeInto } from './MicButton.tsx';
import { handheld, Modal, longPress, openMenu, Seg, Select } from './controls.tsx';
import { Icon } from './icons.tsx';
import { FilmTemplates } from './FilmTemplates.tsx';
import { filmArchive, type FilmFormat, type FilmTemplate } from '../films.ts';
import { fromMyTemplate, makeTemplate, unmakeTemplate } from '../my-templates.ts';
import { ALL, filterProjects, foldersOf, NONE, PROJECT_SORTS, sizeText, sortProjects, tagsOf, type ProjectSort } from '../project-order.ts';
import { FolderDialog, RemoveMany, TagsDialog } from './FileDialog.tsx';
import { Brand } from './Logo.tsx';
import { ModelPicker } from './ModelPicker.tsx';
import { Overlays } from './shell.tsx';
import { HelpButton } from './Help.tsx';
import { WindowControls, windowBar } from './WindowControls.tsx';
import { cloud, personal } from '../mode.ts';
import { install, installable } from '../install.ts';
import { offerTours } from '../tours/index.ts';
import { prefs, settingsOpen } from '../settings.ts';
import { GLASS_THEMES } from '../theme/pref.ts';
import { downloadOf, update } from '../version.ts';
import { tauri } from '../tauri.ts';
import { inAccount } from '../bring.ts';
import { IDEAS } from '../ideas.ts';
import { t } from '../i18n/index.ts';
import { go } from '../nav.ts';
import { AccountMenu } from './AccountMenu.tsx';
import { BringOffer, isMoving, moveInBackground, onMoved } from './BringDialog.tsx';
import { account, resendVerification } from '../accounts.ts';

interface Example { file: string; name: string; description: string; width: number; height: number; duration: number; thumbnail?: string }

const PRESETS: [string, string, number, number][] = [
  ['16x9', t('home.landscape'), 1920, 1080],
  ['9x16', t('home.vertical'), 1080, 1920],
  ['1x1', t('common.square'), 1080, 1080],
  ['4x5', t('home.portrait'), 1080, 1350],
  ['4k', '4K', 3840, 2160],
];
/** the formats a film starts in (4K is a blank project's) */
const FILM_FORMATS = PRESETS.filter(([id]) => id !== '4k');


const open = (id: string) => {
  if (isMoving(id)) { toast(t('home.movingThis')); return; }
  go(`/p/${encodeURIComponent(id)}`);
};

const dims = (m: { width?: number; height?: number; duration?: number }) =>
  [m.width && m.height ? `${m.width}×${m.height}` : null, m.duration ? `${+m.duration.toFixed(2)} s` : null].filter(Boolean).join(' · ');

function NewProject({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState(t('home.untitled'));
  const [preset, setPreset] = useState('16x9');
  const [size, setSize] = useState<[number, number]>([1920, 1080]);
  const [fps, setFps] = useState(30);
  const [busy, setBusy] = useState(false);
  const pick = (id: string) => {
    setPreset(id);
    const p = PRESETS.find((x) => x[0] === id);
    if (p) setSize([p[2], p[3]]);
  };
  const valid = name.trim() && size.every((v) => Number.isInteger(v) && v >= 16 && v <= 8192);
  const create = async (e: Event) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    try {
      const m = await api.create({ name: name.trim(), width: size[0], height: size[1], fps });
      open(m.id);
    } catch (x) { toast(t('home.couldNotCreateError', { error: (x as Error).message }), 'error'); setBusy(false); }
  };
  return (
    <Modal title={t('home.blankProject')} onClose={onClose} wide>
      <form class="modal-body" onSubmit={create}>
        <label class="lbl">{t('common.name')}</label>
        <div class="field"><input value={name} autoFocus onFocus={(e) => (e.target as HTMLInputElement).select()} onInput={(e) => setName((e.target as HTMLInputElement).value)} /></div>
        <label class="lbl">{t('common.format')}</label>
        <div class="presets">
          {PRESETS.map(([id, label, w, h]) => (
            <button type="button" key={id} class={preset === id ? 'on' : ''} onClick={() => pick(id)}>
              <span class="shape"><i style={{ aspectRatio: `${w} / ${h}`, [w >= h ? 'width' : 'height']: '100%' }} /></span>
              <span>{label}</span><span class="faint mono">{w}×{h}</span>
            </button>
          ))}
          <button type="button" class={preset === 'custom' ? 'on' : ''} onClick={() => setPreset('custom')}>
            <span class="shape"><Icon name="edit" /></span><span>{t('home.custom')}</span><span class="faint mono">{preset === 'custom' ? `${size[0]}×${size[1]}` : t('home.anySize')}</span>
          </button>
        </div>
        {preset === 'custom' && (
          <div class="inline-fields">
            <div class="field num"><span class="axis">L</span><input type="number" min={16} max={8192} value={size[0]} onInput={(e) => setSize([Math.round(Number((e.target as HTMLInputElement).value)), size[1]])} /><span class="unit">px</span></div>
            <div class="field num"><span class="axis">H</span><input type="number" min={16} max={8192} value={size[1]} onInput={(e) => setSize([size[0], Math.round(Number((e.target as HTMLInputElement).value))])} /><span class="unit">px</span></div>
          </div>
        )}
        {/* no duration asked: the assistant sets it to the content it builds, the inspector changes it */}
        <label class="lbl">{t('common.frameRate')}</label>
        <Seg value={String(fps)} options={FRAME_RATES.map((r) => [String(r.fps), r.label] as [string, string])} onChange={(v) => setFps(Number(v))} />
        <div class="modal-foot">
          <button type="button" class="btn ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" class="btn primary" disabled={!valid || busy}><Icon name={busy ? 'spinner' : 'plus'} />{t('home.createProject')}</button>
        </div>
      </form>
    </Modal>
  );
}

function Rename({ project, onClose, onDone }: { project: Manifest; onClose: () => void; onDone: (m: Manifest) => void }) {
  const [name, setName] = useState(project.name);
  const save = async (e: Event) => {
    e.preventDefault();
    if (!name.trim()) return;
    try { onDone(await api.update(project.id, { name: name.trim() })); onClose(); }
    catch (x) { toast(t('common.couldNotRenameError', { error: (x as Error).message }), 'error'); }
  };
  return (
    <Modal title={t('common.rename')} onClose={onClose}>
      <form class="modal-body" onSubmit={save}>
        <div class="field"><input value={name} autoFocus onFocus={(e) => (e.target as HTMLInputElement).select()} onInput={(e) => setName((e.target as HTMLInputElement).value)} /></div>
        <div class="modal-foot">
          <button type="button" class="btn ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" class="btn primary" disabled={!name.trim()}>{t('common.rename')}</button>
        </div>
      </form>
    </Modal>
  );
}

function Remove({ project, onClose, onDone }: { project: Manifest; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const remove = async () => {
    setBusy(true);
    try { await api.remove(project.id); onDone(); onClose(); }
    catch (x) { toast(t('home.couldNotDeleteError', { error: (x as Error).message }), 'error'); setBusy(false); }
  };
  return (
    <Modal title={t('home.deleteProject')} onClose={onClose}>
      <div class="modal-body">
        <p>{t('home.nameAndAllIts', { name: project.name })}</p>
        <div class="modal-foot">
          <button class="btn ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button class="btn danger solid" disabled={busy} onClick={remove}><Icon name="trash" />{t('common.delete')}</button>
        </div>
      </div>
    </Modal>
  );
}

function Failure({ error, onClose }: { error: ImportError | Error; onClose: () => void }) {
  const issues = error instanceof ImportError ? error.issues : error instanceof ApiError ? error.issues ?? [] : [];
  return (
    <Modal title={t('home.importFailed')} onClose={onClose} wide>
      <div class="modal-body">
        <p>{error.message}</p>
        {issues.length > 0 && <ul class="issues mono">{issues.slice(0, 30).map((i, n) => <li key={n}><b>{i.path || '/'}</b> {i.message}</li>)}</ul>}
        {issues.length > 30 && <p class="faint">{t('home.andNMore', { n: issues.length - 30 })}</p>}
        <div class="modal-foot"><button class="btn primary" onClick={onClose}>{t('common.close')}</button></div>
      </div>
    </Modal>
  );
}

const SORT_KEY = 'tramme.home.sort';
/** the films of the cards as last read, by project and change, for playing on hover (plan S3.3) */
const cardDocs = new Map<string, Promise<TrammeDoc | null>>();
const cardDoc = (m: Manifest) => {
  const key = `${m.id}|${m.modified}`;
  if (!cardDocs.has(key)) {
    // a film whose plugins run in the sandbox stays a still here: the home screen opens no sandbox for a hover
    cardDocs.set(key, api.readText(m.id, DOCUMENT).then((r) => { if (!r) return null; const doc = parseDocument(r.text); return sandboxedDoc(doc) ? null : doc; }).catch(() => null));
  }
  return cardDocs.get(key)!;
};
/** the card's film played small while the pointer is on it; the picture comes back where the play ends */
function useCardPlay(m: Manifest) {
  const canvas = useRef<HTMLCanvasElement>(null), play = useRef<Play | null>(null), wait = useRef(0);
  const [playing, setPlaying] = useState(false);
  const stop = () => { clearTimeout(wait.current); if (play.current) play.current.stop = true; setPlaying(false); };
  const start = () => {
    if (play.current || !m.duration) return;
    const run: Play = { stop: false };
    play.current = run;
    // a pointer only passing over the grid plays nothing
    wait.current = window.setTimeout(async () => {
      try {
        const doc = await cardDoc(m);
        if (!doc || run.stop) return;
        const c = doc.compositions[doc.root], scale = Math.min(1, CARD_PLAY_W / Math.max(c.width, c.height));
        await playLoop(doc, editorRegistry(), new URL(api.fileUrl(m.id, DOCUMENT), location.href).href, { ...editorRenderer(false, doc.root), scale }, c.duration, run, (from) => copyFrame(canvas.current, from), () => { if (!run.stop) setPlaying(true); });
      } catch { /* the picture stays */ } finally { if (play.current === run) play.current = null; }
    }, 250);
  };
  useEffect(() => () => stop(), []);
  return { canvas, playing, start, stop };
}
const CARD_PLAY_W = 320;
/** the room a project takes, read once it is on screen and kept until it changes */
const sizes = new Map<string, Promise<number>>();
function useProjectSize(m: Manifest): string {
  const [bytes, setBytes] = useState<number | null>(null);
  useEffect(() => {
    const key = `${m.id}|${m.modified}`;
    if (!sizes.has(key)) sizes.set(key, api.info(m.id).then((r) => r.files.reduce((a, f) => a + (f.size ?? 0), 0)).catch(() => -1));
    let live = true;
    void sizes.get(key)!.then((n) => { if (live && n >= 0) setBytes(n); });
    return () => { live = false; };
  }, [m.id, m.modified]);
  return bytes === null ? '' : sizeText(bytes, document.documentElement.lang || 'en');
}

function Card({ m, onMenu, selected, selecting, onSelect, onFavorite }: { m: Manifest; onMenu: (e: MouseEvent | { clientX: number; clientY: number }) => void; selected?: boolean; selecting?: boolean; onSelect?: () => void; onFavorite?: () => void }) {
  const [broken, setBroken] = useState(false);
  const inCloud = cloud || (tauri && inAccount(m));
  // the desktop app, signed in: projects of two places side by side, each says where it lives
  const twoPlaces = tauri && account.value.status === 'in';
  const place = inCloud ? t('home.placeAccount') : t('home.placeHere');
  // every thumb sits in the same 16/10 box, whatever the film's format: the grid keeps
  // one row height (a vertical film fills it, cropped); the placeholder keeps the shape
  const vertical = (m.height ?? 9) > (m.width ?? 16);
  // where it is, its size, when it changed: shortened on a narrow card, whole in the tooltip
  const size = useProjectSize(m);
  const sub = [twoPlaces ? place : '', m.folder ?? '', dims(m), ago(m.modified), size].filter(Boolean).join(' · ');
  // picked with others (Ctrl, Cmd or Shift, or while some are picked), opened otherwise
  const press = (e: MouseEvent | KeyboardEvent) => { if (onSelect && (selecting || e.ctrlKey || e.metaKey || e.shiftKey)) onSelect(); else open(m.id); };
  const film = useCardPlay(m);
  return (
    <div class={`card interactive${selected ? ' picked' : ''}`} role="button" tabIndex={0} aria-pressed={selecting ? !!selected : undefined} data-card={m.id} onClick={press} onKeyDown={(e) => e.key === 'Enter' && press(e)}
      onPointerDown={(e) => longPress(e, onMenu)} onContextMenu={(e) => { e.preventDefault(); onMenu(e); }}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') film.start(); }} onPointerLeave={film.stop}>
      <div class="card-thumb">
        <canvas ref={film.canvas} class={`card-play${film.playing ? ' on' : ''}`} aria-hidden="true" data-card-play={film.playing ? '' : undefined} />
        {m.thumbnail && !broken
          ? <img src={`${api.fileUrl(m.id, m.thumbnail)}?v=${encodeURIComponent(m.modified)}`} alt="" loading="lazy" onError={() => setBroken(true)} />
          : <span class="frame" style={{ aspectRatio: `${m.width ?? 16} / ${m.height ?? 9}`, ...(vertical ? { width: 'auto', height: '62%' } : {}) }}><Icon name="film" /></span>}
      </div>
      {twoPlaces
        ? <span class="card-cloud" title={place} role="img" aria-label={place}><Icon name={inCloud ? 'cloud' : 'folder'} /></span>
        : inCloud && <span class="card-cloud" title={t('home.inYourAccount')} role="img" aria-label={t('home.inYourAccount')}><Icon name="cloud" /></span>}
      <div class="card-meta">
        <div class="card-name" title={m.name}>{m.name}</div>
        <div class="card-sub" title={sub}>{sub}</div>
        {m.tags?.length ? <div class="card-tags">{m.tags.map((x) => <span key={x}>#{x}</span>)}</div> : null}
      </div>
      {onFavorite && <button class={`icon-btn sm card-star${m.favorite ? ' on' : ''}`} aria-pressed={!!m.favorite} title={m.favorite ? t('home.unfavorite') : t('home.favorite')} data-star onClick={(e) => { e.stopPropagation(); onFavorite(); }}><Icon name="star" /></button>}
      {selected && <span class="card-check" aria-hidden="true"><Icon name="check" /></span>}
      <button class="icon-btn sm card-more" title={t('home.actions')} onClick={(e) => { e.stopPropagation(); onMenu(e); }}><Icon name="more" /></button>
    </div>
  );
}

/** the word that tags a file of the material: its name, what a tag cannot hold made _ (mentions.ts) */
const tagOf = (p: Picked) => tagOfName(p.file.name);

/** the direction box: the words of the film, the material it is made from, the model that makes it, its format */
export function DirectionBox({ busy, onStart }: { busy: boolean; onStart: (words: string, material: Picked[], format: [number, number]) => void }) {
  // the words of the site's box, carried through the sign-up (?prompt=)
  const [words, setWords] = useState(() => new URLSearchParams(location.search).get('prompt') ?? '');
  const [material, setMaterial] = useState<Picked[]>([]);
  const [format, setFormat] = useState('16x9');
  const area = useRef<HTMLTextAreaElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  useEffect(() => { const el = area.current; if (el) { el.style.height = 'auto'; el.style.height = `${Math.min(260, Math.max(92, el.scrollHeight))}px`; } }, [words]);
  const add = (list: Picked[]) => setMaterial((had) => [...had, ...list.filter((p) => !had.some((h) => h.path === p.path))]);
  const ready = !busy && (words.trim().length > 0 || material.length > 0);
  // the styles kept from earlier projects (style.ts): one chosen is told to the assistant with the words
  const [styles, setStyles] = useState<string[]>([]);
  const [style, setStyle] = useState('');
  useEffect(() => { void listStyles().then(setStyles); }, []);
  const start = async () => {
    if (!ready) return;
    const f = FILM_FORMATS.find(([id]) => id === format)!;
    const chosen = style ? await readStyle(style) : null;
    const said = expandMentions(words.trim(), (tok) => { const p = material.find((x) => tagOf(x) === tok); return p ? `the attached file "${p.file.name}"` : null; });
    onStart(chosen ? `${said}\n\n${styleWords(chosen)}` : said, material, [f[2], f[3]]);
  };
  // the / menu, as in the message box: a workflow starts the project with it, a tool waits in the editor's box with its form.
  // The shipped packs' commands come from the index, so the menu offers them before a project holds any pack.
  const [packCmds, setPackCmds] = useState<Command[]>([]);
  useEffect(() => { void shippedPacks().then((p) => setPackCmds(packCommands(p))); }, []);
  const commands = useMemo(() => [...listCommands(S.registry.value), ...packCmds], [S.registry.value, packCmds]);
  const commandMenu = useCommandMenu(area, words, setWords, commands, undefined, 'below');
  // the @ menu: the material added so far, tagged in the words
  const tags = useMemo(() => material.map((p) => ({ token: tagOf(p), label: p.file.name, kind: kindOf(p.file) })), [material]);
  const mention = useMentionMenu(area, words, setWords, tags, 'below');
  const isCommand = (name: string) => commands.some((c) => c.name === name), isTag = (token: string) => tags.some((x) => x.token === token);
  const chosen = (e: Event) => { const input = e.target as HTMLInputElement, list = pickedOf(input.files ?? []); input.value = ''; add(list); };
  return (
    <div class="hero">
      <h1>{t('home.heroTitle')}</h1>
      <p class="hero-sub">{t('home.heroSub')}</p>
      <form class="brief-box" data-tour="home-new" onSubmit={(e) => { e.preventDefault(); start(); }}
        onDragOver={(e) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); e.stopPropagation(); } }}
        onDrop={(e) => { if (!e.dataTransfer) return; e.preventDefault(); e.stopPropagation(); droppedOf(e.dataTransfer).then((list) => add(list.filter((p) => isSourceFile(p.file)))); }}>
        <div class="brief-input">
          <MarkedField area={area} text={words} isCommand={isCommand} isTag={isTag}>
            <textarea ref={area} value={words} placeholder={t('home.heroPlaceholder')}
              // ready to type with a keyboard; on a touch screen the keyboard would cover the page as soon as it opens
              autoFocus={!handheld()}
              aria-autocomplete="list"
              onInput={(e) => { setWords((e.target as HTMLTextAreaElement).value); commandMenu.sync(); mention.sync(); }}
              onClick={() => { commandMenu.sync(); mention.sync(); }}
              onKeyDown={(e) => { if (commandMenu.keyDown(e) || mention.keyDown(e)) return; if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); start(); } }} />
          </MarkedField>
          {commandMenu.view}
          {mention.view}
        </div>
        {material.length > 0 && (
          <div class="brief-files">
            {material.map((p) => (
              <span key={p.path} class={`file-chip ${kindOf(p.file)}`} title={p.path}>
                <Icon name={kindOf(p.file) === 'image' ? 'image' : kindOf(p.file) === 'video' ? 'film' : kindOf(p.file) === 'audio' ? 'audio' : 'doc'} />
                <span class="file-name">{p.file.name}</span>
                <button type="button" class="icon-btn xs" title={t('common.remove')} onClick={() => setMaterial(material.filter((x) => x !== p))}><Icon name="x" /></button>
              </span>
            ))}
          </div>
        )}
        <div class="brief-bar">
          <button type="button" class="btn sm ghost material" title={t('home.addMaterialHint')} aria-label={t('home.addMaterial')} onClick={() => files.current?.click()}><Icon name="attach" /><span class="label">{t('home.addMaterial')}</span></button>
          <button type="button" class="icon-btn sm" title={t('home.fromSourcesFolder')} onClick={() => folder.current?.click()}><Icon name="folder" /></button>
          <MicButton onText={(add) => writeInto(area.current, setWords, add)} />
          <input ref={files} type="file" multiple hidden accept={acceptOf('image', 'video', 'audio', 'document', 'json', 'font', 'model')} onChange={chosen} />
          <input ref={folder} type="file" multiple hidden {...{ webkitdirectory: true }} onChange={chosen} />
          <span class="grow" />
          {styles.length > 0 && <Select value={style} options={[['', t('style.none')], ...styles.map((s) => [s, s.replace(/\.json$/, '')] as [string, string])]} onChange={setStyle} />}
          <ModelPicker />
          <Seg value={format} role="radiogroup" ariaLabel={t('common.format')}
            options={FILM_FORMATS.map(([id, , w, h]) => ({ value: id, label: <><i class="fmt" style={{ aspectRatio: `${w} / ${h}`, [w >= h ? 'width' : 'height']: '13px' }} />{id.replace('x', ':')}</> }))}
            onChange={setFormat} />
          <button type="submit" class="btn primary" disabled={!ready}><Icon name={busy ? 'spinner' : 'arrow'} />{t('home.start')}</button>
        </div>
      </form>
      <div class="hero-ideas">
        {IDEAS.map(({ label, words: w }) => <button key={label} class="chip" onClick={() => { setWords(t(w)); requestAnimationFrame(() => { const el = area.current; if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }); }}>{t(label)}</button>)}
      </div>
    </div>
  );
}

export function Home() {
  // the list this device last saw, drawn at once; the one asked below replaces it when it answers
  const [projects, setProjects] = useState<Manifest[] | null>(lastProjects);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [examples, setExamples] = useState<Example[]>([]);
  const [dialog, setDialog] = useState<null | { kind: 'new' } | { kind: 'rename' | 'remove'; m: Manifest } | { kind: 'folder' | 'tags' | 'remove-many'; list: Manifest[] } | { kind: 'failure'; error: Error }>(null);
  // how the projects are ordered and narrowed (plan S3.2), the order kept on this device
  const [sort, setSortState] = useState<ProjectSort>(() => (PROJECT_SORTS as string[]).includes(localStorage.getItem(SORT_KEY) ?? '') ? localStorage.getItem(SORT_KEY) as ProjectSort : 'date');
  const setSort = (v: ProjectSort) => { setSortState(v); try { localStorage.setItem(SORT_KEY, v); } catch { /* private mode */ } };
  const [folder, setFolder] = useState<string>(ALL);
  const [tag, setTag] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setSelected((had) => { const next = new Set(had); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const [busy, setBusy] = useState<{ label: string; done: number; total: number; bytes?: boolean } | null>(null);
  const [drag, setDrag] = useState(false);
  const [query, setQuery] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLInputElement>(null);

  // liquid glass needs light and colour to bend: the most recent film's picture, well
  // blurred, stands in for a wallpaper behind the home screen. No film yet, no picture: the
  // theme's plain gradient carries on alone.
  const withThumb = useMemo(() => projects?.find((m) => m.thumbnail), [projects]);
  const wallpaper = GLASS_THEMES.includes(prefs.value.theme) && withThumb
    ? `${api.fileUrl(withThumb.id, withThumb.thumbnail!)}?v=${encodeURIComponent(withThumb.modified)}` : null;

  const refresh = () => api.list().then(setProjects).catch((e) => setLoadError((e as Error).message));
  /** favourites set or taken back, one after the other */
  const favorite = async (list: Manifest[], on: boolean) => {
    for (const m of list) { try { await api.update(m.id, { favorite: on }); } catch (x) { toast(`${m.name}: ${(x as Error).message}`, 'error'); } }
    void refresh();
  };
  // the home tour, the first time, once the page has its content
  useEffect(() => { if (projects !== null) { const timer = setTimeout(() => offerTours('home'), 500); return () => clearTimeout(timer); } }, [projects !== null]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key === ',') { e.preventDefault(); settingsOpen.value = !settingsOpen.value; } };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
  useEffect(() => onMoved(refresh), []);
  useEffect(() => {
    document.title = `${t('home.projects')} · Tramme`;
    refresh();
    fetch('/examples/index.json').then((r) => (r.ok ? r.json() : [])).then(setExamples).catch(() => {});
  }, []);

  const run = async (label: string, job: (progress: Progress) => Promise<Manifest>, bytes = false) => {
    if (busy) return;
    setBusy({ label, done: 0, total: 1, bytes });
    try {
      const m = await job((done, total) => setBusy({ label, done, total, bytes }));
      open(m.id);
    } catch (e) {
      setBusy(null);
      setDialog({ kind: 'failure', error: e as Error });
    }
  };
  /** the direction box: words alone make a film; one video is dressed or used as the words say; other material is read first */
  const start = (words: string, material: Picked[], [width, height]: [number, number]) => {
    if (!material.length) { run(t('home.starting'), () => createFromWords(words, { width, height })); return; }
    const lone = material.length === 1 && isVideoFile(material[0].file) ? material[0].file : null;
    if (lone) run(t('home.uploadingTheVideoName', { name: lone.name }), (p) => importVideo(lone, p, { prompt: words }), true);
    else run(t('home.uploadingSources', { n: material.length }), (p) => importSources(material, p, { prompt: words, format: { width, height } }), true);
  };
  const fromSources = (list: Picked[]) => run(t('home.uploadingSources', { n: list.length }), (p) => importSources(list, p), true);
  const openFiles = (picked: Picked[]) => {
    const f = picked[0]?.file;
    if (!f) return;
    // a folder, several pictures, videos, sounds or documents, or one picture, sound or document: the sources of a video to make
    const folder = picked.some((it) => it.path.includes('/'));
    if (folder || (picked.length > 1 && picked.some((it) => isSourceFile(it.file))) || (isSourceFile(f) && !isVideoFile(f))) { fromSources(picked); return; }
    run(isVideoFile(f) ? t('home.uploadingTheVideoName', { name: f.name }) : t('home.importingName', { name: f.name }), (p) => importFile(f, p), isVideoFile(f));
  };
  /** the chosen files, the input emptied so the same choice can be made again */
  const chosen = (e: Event) => { const input = e.target as HTMLInputElement, list = pickedOf(input.files ?? []); input.value = ''; return list; };
  const useExample = (x: Example) => run(t('home.copyingTheExampleName', { name: t(x.name) }), async (p) => {
    const r = await fetch(`/examples/${x.file}`);
    if (!r.ok) throw new Error(t('home.exampleNotFoundHttp', { status: r.status }));
    // shipped with the app, checked: their code never asks
    return importArchive(await r.blob(), p, { ask: null });
  });
  /** one of the person's templates made into a project: a fresh copy, named after it, opened */
  const useMine = (m: Manifest) => run(t('films.making', { name: m.name }), async () => fromMyTemplate(m, m.name));
  /** a template made into a project: the film built in this format, its music synthesised, imported as an example is (shipped code: nothing asks) */
  const useTemplate = (f: FilmTemplate, format: FilmFormat) => run(t('films.making', { name: f.title() }), async (p) =>
    importArchive(await filmArchive(f, format, S.registry.peek()), p, { ask: null }));
  // the site's "Open in Tramme" (?remix=<id>): an example of the app by its id, or a film of the gallery, copied into the projects
  useEffect(() => {
    const id = new URLSearchParams(location.search).get('remix');
    if (!id) return;
    history.replaceState(history.state, '', location.pathname);
    run(t('gallery.copying'), async (p) => {
      const list = await fetch('/examples/index.json').then((r) => (r.ok ? r.json() : [])).catch(() => []) as Example[];
      const shipped = list.find((x) => x.file === `example-${id}.tramme`);
      if (shipped) {
        const r = await fetch(`/examples/${shipped.file}`);
        if (r.ok) return importArchive(await r.blob(), p, { ask: null });
      }
      try { return await remix(id, p); } catch (e) {
        throw e instanceof ApiError && e.status === 404 ? new Error(t('gallery.notFound')) : e;
      }
    });
  }, []);
  const menu = (e: MouseEvent | { clientX: number; clientY: number }, m: Manifest) => isMoving(m.id) ? toast(t('home.movingThis')) : openMenu(e, [
    { label: t('common.open'), icon: 'folder', onClick: () => open(m.id) },
    { label: t('common.rename'), icon: 'edit', onClick: () => setDialog({ kind: 'rename', m }) },
    { label: t('common.duplicate'), icon: 'copy', onClick: async () => { try { await api.duplicate(m.id); refresh(); } catch (x) { toast(t('home.couldNotDuplicateError', { error: (x as Error).message }), 'error'); } } },
    // filed (plan S3.2): a favourite, a folder, tags; or picked with others
    { label: m.favorite ? t('home.unfavorite') : t('home.favorite'), icon: 'star', onClick: () => void favorite([m], !m.favorite) },
    { label: t('home.moveToFolder'), icon: 'folder', onClick: () => setDialog({ kind: 'folder', list: [m] }) },
    { label: t('home.tags'), icon: 'tag', onClick: () => setDialog({ kind: 'tags', list: [m] }) },
    { label: t('home.select'), icon: 'check', onClick: () => toggle(m.id) },
    // one of the person's templates, offered beside the app's (plan S2.3)
    { label: m.template ? t('films.unmake') : t('films.make'), icon: 'grid4', onClick: async () => {
      try { await (m.template ? unmakeTemplate(m.id) : makeTemplate(m.id, S.registry.peek())); refresh(); toast(m.template ? t('films.unmade', { name: m.name }) : t('films.made', { name: m.name }), 'info'); }
      catch (x) { toast((x as Error).message, 'error'); }
    } },
    { label: t('home.saveToComputerTramme'), icon: 'download', onClick: async () => {
      try {
        const r = await fetch(api.exportUrl(m.id));
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        await saveBlob(await r.blob(), `${safeName(m.name)}.tramme`);
      } catch (x) { toast(t('home.couldNotExportError', { error: (x as Error).message }), 'error'); }
    } },
    // the desktop app, signed in: a project moves between this computer and the account (bring.ts), it is never in both
    ...(tauri && account.value.status === 'in' ? [{
      label: inAccount(m) ? t('home.moveHere') : t('home.moveToAccount'), icon: inAccount(m) ? 'folder' : 'cloud',
      onClick: () => move(m),
    }] : []),
    'sep',
    { label: t('common.delete'), icon: 'trash', danger: true, onClick: () => setDialog({ kind: 'remove', m }) },
  ]);
  const move = (m: Manifest) => moveInBackground(m, refresh);

  return (
    <div class={`home${drag ? ' dragging' : ''}`}
      onDragOver={(e) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); setDrag(true); } }}
      onDragLeave={(e) => { if (e.target === e.currentTarget) setDrag(false); }}
      onDrop={(e) => { e.preventDefault(); setDrag(false); if (e.dataTransfer) droppedOf(e.dataTransfer).then(openFiles).catch((x) => setDialog({ kind: 'failure', error: x as Error })); }}>
      <div class="home-wallpaper" aria-hidden="true" style={wallpaper ? { '--photo': `url("${wallpaper}")` } : undefined} />
      <header class="home-top" {...windowBar}>
        <div class="brand"><Brand size={20} /></div>
        <span class="grow" />
        <HelpButton page="home" />
        {/* the desktop app only (the web app is always the current one): a newer version is found, its installer one click away */}
        {tauri && update.value && <a class="icon-btn update" href={downloadOf(update.value).href} target="_blank" rel="noopener" title={t('home.newVersion', { version: update.value.version })} aria-label={t('home.newVersion', { version: update.value.version })}><Icon name="download" /></a>}
        <button class="icon-btn" data-tour="settings" title={t('common.settingsCtrl')} onClick={() => { settingsOpen.value = true; }}><Icon name="gear" /></button>
        {/* icons first, then the buttons: the two kinds stay grouped */}
        {installable.value && <button class="btn outline sm" title={t('home.installAppHint')} onClick={install}><Icon name="download" /><span class="label">{t('home.installApp')}</span></button>}
        {/* the other ways in: a blank project, a video to dress, a file to open */}
        <button class="btn outline sm" data-tour="home-more" onClick={(e) => openMenu((e.currentTarget as HTMLElement).getBoundingClientRect(), [
          { label: t('home.blankProject'), icon: 'plus', detail: t('home.blankProjectDetail'), onClick: () => setDialog({ kind: 'new' }) },
          { label: t('home.fromAVideo'), icon: 'film', detail: t('home.fromAVideoDetail'), onClick: () => video.current?.click() },
          'sep',
          { label: t('common.openAFile'), icon: 'upload', detail: t('home.openAFileDetail'), onClick: () => input.current?.click() },
        ])}><Icon name="plus" /><span class="label">{t('home.otherWays')}</span></button>
        <input ref={input} type="file" accept=".tramme,.trame,.emotion,.zip,.json,application/json" hidden onChange={(e) => openFiles(chosen(e))} />
        <input ref={video} type="file" accept={acceptOf('video')} hidden onChange={(e) => openFiles(chosen(e))} />
        {/* the account, at the far right (the native app's window buttons stay beyond it) */}
        <AccountMenu />
        <WindowControls />
      </header>
      <main class="home-main">
        <DirectionBox busy={!!busy} onStart={start} />
        <section data-tour="home-projects">
          <div class="home-h">
            <h2>{t('home.yourFilms')}</h2>
            {projects && projects.length > 0 && <span class="faint">{projects.length}</span>}
            {projects && projects.length > 5 && (
              <span class="home-search"><Icon name="search" /><input value={query} placeholder={t('home.findAProject')} spellcheck={false}
                onInput={(e) => setQuery((e.target as HTMLInputElement).value)} /></span>
            )}
          </div>
          {/* personal mode: nothing is kept on the server, the user should know where the projects are */}
          {account.value.status === 'in' && !account.value.user.emailVerified && (
            <div class="home-note"><Icon name="info" /><span>{t('account.verify.banner', { email: account.value.user.email })}</span>
              <button class="btn sm" onClick={async () => { const r = await resendVerification(); toast(r.ok ? t('account.verify.sent') : r.error === 'too_many_attempts' ? t('account.verify.tooMany') : t('account.err.generic'), r.ok ? 'info' : 'error'); }}>{t('account.verify.resend')}</button></div>
          )}
          {personal && <div class="home-note"><Icon name="info" /><span>{t('personal.storedHere')}</span></div>}
          {loadError && <div class="home-note err"><Icon name="alert" /><span>{t('home.projectsCannotBeRead', { error: loadError })}</span></div>}
          {!projects && !loadError && <div class="cards">{[0, 1, 2].map((i) => <div key={i} class="card ghost-card"><div class="card-thumb" /><div class="card-meta"><i /><i /></div></div>)}</div>}
          {projects && projects.length === 0 && <p class="faint" style={{ margin: '8px 0 0' }}>{t('home.noFilmsYet')}</p>}
          {projects && projects.length > 0 && (() => {
            const folders = foldersOf(projects), tags = tagsOf(projects);
            const shown = sortProjects(filterProjects(projects, { query, folder, tag }), sort);
            const picked = projects.filter((m) => selected.has(m.id));
            return <>
              <div class="home-order" data-home-order>
                <Select title={t('home.sortBy')} value={sort} onChange={(v) => setSort(v as ProjectSort)}
                  options={[{ value: 'date', label: t('home.sortDate') }, { value: 'name', label: t('home.sortName') }, { value: 'length', label: t('home.sortLength') }, { value: 'format', label: t('home.sortFormat') }]} />
                {folders.length > 0 && (
                  <Select title={t('home.folder')} value={folder} onChange={setFolder}
                    options={[{ value: ALL, label: t('home.allFolders') }, ...folders.map((f) => ({ value: f, label: f })), { value: NONE, label: t('home.noFolder') }]} />
                )}
                {tags.length > 0 && (
                  <div class="chips home-tags" role="radiogroup" aria-label={t('home.tags')}>
                    {tags.map((x) => <button key={x} class={`chip${tag === x ? ' on' : ''}`} role="radio" aria-checked={tag === x} onClick={() => setTag(tag === x ? null : x)}>#{x}</button>)}
                  </div>
                )}
              </div>
              {!shown.length
                ? <p class="faint" style={{ margin: '8px 0 0' }}>{query.trim() ? t('home.noProjectNamed', { query: query.trim() }) : t('home.noProjectHere')}</p>
                : <div class="cards">{shown.map((m) => <Card key={m.id} m={m} onMenu={(e) => menu(e, m)} selected={selected.has(m.id)} selecting={selected.size > 0} onSelect={() => toggle(m.id)} onFavorite={() => void favorite([m], !m.favorite)} />)}</div>}
              {picked.length > 0 && (
                <div class="home-picked" role="toolbar" aria-label={t('home.selected', { n: picked.length })} data-home-picked>
                  <span>{t('home.selected', { n: picked.length })}</span>
                  <button class="btn sm" onClick={() => void favorite(picked, !picked.every((m) => m.favorite))}><Icon name="star" />{picked.every((m) => m.favorite) ? t('home.unfavorite') : t('home.favorite')}</button>
                  <button class="btn sm" data-picked-folder onClick={() => setDialog({ kind: 'folder', list: picked })}><Icon name="folder" />{t('home.moveToFolder')}</button>
                  <button class="btn sm" data-picked-tags onClick={() => setDialog({ kind: 'tags', list: picked })}><Icon name="tag" />{t('home.tags')}</button>
                  <button class="btn sm danger" data-picked-delete onClick={() => setDialog({ kind: 'remove-many', list: picked })}><Icon name="trash" />{t('common.delete')}</button>
                  <button class="icon-btn sm" title={t('home.clearSelection')} onClick={() => setSelected(new Set())}><Icon name="x" /></button>
                </div>
              )}
            </>;
          })()}
        </section>
        <FilmTemplates busy={!!busy} onUse={useTemplate} mine={(projects ?? []).filter((m) => m.template)} onUseMine={useMine} />
        {examples.length > 0 && (
          <section data-tour="home-examples">
            <div class="home-h"><h2>{t('home.examples')}</h2><span class="faint">{t('home.aCopyBecomesYour')}</span></div>
            <div class="examples">
              {examples.map((x) => (
                <button key={x.file} class="example card interactive" onClick={() => useExample(x)}>
                  <span class="example-thumb">{x.thumbnail ? <img src={`/examples/${x.thumbnail}`} alt="" loading="lazy" /> : <span class="frame" style={{ aspectRatio: `${x.width} / ${x.height}` }}><Icon name="film" /></span>}</span>
                  <span class="example-text" title={t(x.description)}><b>{t(x.name)}</b><span class="faint example-about">{t(x.description)}</span><span class="faint mono">{dims(x)}</span></span>
                </button>
              ))}
            </div>
          </section>
        )}
      </main>
      {drag && <div class="drop-hint"><Icon name="upload" /><span>{t('home.dropATrammeProject')}</span></div>}
      {busy && (
        <div class="modal-back"><div class="modal">
          <div class="modal-body">
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Icon name="spinner" /><span>{busy.label}</span></div>
            <div class="progress"><i style={{ width: `${(100 * busy.done) / Math.max(1, busy.total)}%` }} /></div>
            <div class="faint mono" style={{ fontSize: 11 }}>{busy.bytes ? t('home.doneTotalMb', { done: (busy.done / 1e6).toFixed(1), total: (busy.total / 1e6).toFixed(1) }) : t('home.doneTotalFileS', { done: busy.done, total: busy.total })}</div>
          </div>
        </div></div>
      )}
      {dialog?.kind === 'new' && <NewProject onClose={() => setDialog(null)} />}
      <BringOffer onDone={refresh} />
      {dialog?.kind === 'rename' && <Rename project={dialog.m} onClose={() => setDialog(null)} onDone={refresh} />}
      {dialog?.kind === 'remove' && <Remove project={dialog.m} onClose={() => setDialog(null)} onDone={refresh} />}
      {dialog?.kind === 'folder' && <FolderDialog projects={dialog.list} folders={foldersOf(projects ?? [])} onClose={() => setDialog(null)} onDone={() => { setSelected(new Set()); void refresh(); }} />}
      {dialog?.kind === 'tags' && <TagsDialog projects={dialog.list} tags={tagsOf(projects ?? [])} onClose={() => setDialog(null)} onDone={() => { setSelected(new Set()); void refresh(); }} />}
      {dialog?.kind === 'remove-many' && <RemoveMany projects={dialog.list} onClose={() => setDialog(null)} onDone={() => { setSelected(new Set()); void refresh(); }} />}
      {dialog?.kind === 'failure' && <Failure error={dialog.error} onClose={() => setDialog(null)} />}
      <Overlays />
    </div>
  );
}
