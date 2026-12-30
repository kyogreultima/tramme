// Editor state: signals around the core History. Every change is a
// transaction of ops (the same API the AI uses); a drag shows a draft built
// from the committed document and commits once on release.

import { withFitContent } from './nesting.ts';
import { linkedOps } from './format-links.ts';
import { batch, computed, effect, signal } from '@preact/signals';
import { applyOps, History, stringifyDoc, validate, type Composition, type TrammeDoc, type Op, type Registry } from '@tramme/core';
import { DOCUMENT, type Manifest } from '@tramme/project';
import { editorRegistry } from './vocabulary.ts';
import { isolatedDoc } from './layer-ops.ts';
import type { DrawTool } from './draw-tools.ts';
import { api, ApiError } from './api.ts';
import { t } from './i18n/index.ts';
import { dropUnsaved, keepUnsaved, unsavedOf } from './recovery.ts';

export interface Proposal {
  id: string;
  label: string;
  ops: Op[];
  status: 'pending' | 'accepted' | 'rejected';
  /** the proposed film as it was first shown, once a part of it was taken or left (plan R3): what the parts still open come from */
  target?: TrammeDoc;
  /** a part of it was taken already */
  taken?: boolean;
}

export interface ToastAction { label: string; run: () => void }
export interface Toast { id: number; text: string; kind?: 'error' | 'info'; action?: ToastAction }

let history: History<TrammeDoc> | null = null;

export const S = {
  ready: signal(false),
  /** the preview drew its first picture of the project open: what draws away from it (the storyboard) waits for this (plan S13.1) */
  pictured: signal(false),
  loadError: signal<string | null>(null),
  /** the open project (its manifest) */
  project: signal<Manifest>(null as unknown as Manifest),
  /** URL of the document: relative asset srcs resolve against it */
  docUrl: signal(''),
  doc: signal<TrammeDoc>(null as unknown as TrammeDoc),
  draft: signal<TrammeDoc | null>(null),
  proposal: signal<Proposal | null>(null),
  showProposal: signal(true),
  registry: signal<Registry>(editorRegistry()),
  compId: signal(''),
  time: signal(0),
  playing: signal(false),
  loop: signal(true),
  /** the part of the film played in a loop (plan L10.2), or the whole film */
  loopRange: signal<[number, number] | null>(null),
  /** the timeline's tool (plan L17): the blade cuts where it is clicked */
  timelineTool: signal<'select' | 'blade'>('select'),
  /** the pointer over the timeline: its keys (C for the blade) are the timeline's, not the picture's */
  overTimeline: signal(false),
  /** the playback's speed: 1, or the J K L shuttle's (2, 4, backwards -1, -2, -4; plan L10.3) */
  playRate: signal(1),
  /** the instance whose composition is open in place: the composition holding it shown around (plan L12.2) */
  inPlace: signal<{ parent: string; layer: string } | null>(null),
  /** preview render size as a fraction of the composition, from the viewport's display size */
  previewScale: signal(0.5),
  selection: signal<string[]>([]),
  /** groups folded, the same in the layer tree and the timeline */
  collapsed: signal<Set<string>>(new Set()),
  /** sound layers the preview plays alone (none: all); the exports keep the whole mix */
  solo: signal<Set<string>>(new Set()),
  /** the assets whose file is missing, as the preview found them */
  offline: signal<string[]>([]),
  /** keyframes selected in the timeline: 'layerId|prop|index' */
  keys: signal<string[]>([]),
  safe: signal(false),
  grid: signal(false),
  /** layers snap in the picture as they are moved, resized and turned (plan K2); Ctrl held suspends it */
  magnet: signal(true),
  /** what layers align and space to (plan K4): the box around them, the frame, the safe zone, the key layer */
  alignTo: signal<'selection' | 'frame' | 'safe' | 'key'>('selection'),
  /** the group the person has entered in the picture (plan K5): clicks choose inside it; none at the top */
  entered: signal<string | null>(null),
  /** the record button on: every change sets a key at the playhead (plan L5) */
  recording: signal(false),
  /** the discreet layers left out of the layer list and the timeline (plan L9) */
  hideShy: signal(false),
  /** the command search open (Ctrl+K, plan K18) */
  commandSearch: signal(false),
  /** the depth views shown by the picture (plan K17) */
  depthView: signal(false),
  /** the tool the picture draws with (plan K12): the selection by default */
  tool: signal<DrawTool>('select'),
  /** the layers the preview draws alone (plan K9), the others hidden on screen only; none: all of them */
  isolate: signal<string[] | null>(null),
  /** rulers along the picture, from which guides are pulled (plan K3) */
  rulers: signal(false),
  /** the onion skin of the selected layer: its drawings either side (a drawn animation), or its outline frames before and after (any animated layer, plan L11); at rest, display only (never in the document) */
  onion: signal(false),
  save: signal<'saved' | 'dirty' | 'saving' | 'error'>('saved'),
  version: signal(0),
  renderError: signal<string | null>(null),
  /** what failed on each layer in the preview's last frame, by layer id (a code's compile error: plan H15.2) */
  layerErrors: signal<ReadonlyMap<string, string>>(new Map()),
  /** the preview's layers that wait for a setting to be chosen, with its name (plan C6) */
  waiting: signal<Map<string, string>>(new Map()),
  /** a setting of the selected layer the inspector brings into view and focuses, once (the viewport's « Choose » button) */
  focusProp: signal<string | null>(null),
  toasts: signal<Toast[]>([]),
  bottomTab: signal<'timeline' | 'graph' | 'mixer'>('timeline'),
  mobileTab: signal<'viewport' | 'layers' | 'timeline' | 'inspector' | 'effects' | 'ai'>('viewport'),
  assistantFull: signal(false),
};

/**
 * The time for heavy panels (inspector, tree, curves): the same as S.time when
 * paused, about eight updates a second while playing, so playback stays smooth.
 */
export const uiTime = signal(0);
let uiStamp = 0;
effect(() => {
  const t = S.time.value, playing = S.playing.value, now = performance.now();
  if (!playing || now - uiStamp > 120) { uiStamp = now; uiTime.value = t; }
});

/** the document on screen: the draft of a drag, or the AI proposal previewed, or the committed one */
export const previewDoc = computed(() => {
  const p = S.proposal.value;
  if (!p || p.status !== 'pending') return null;
  try { return applyOps(S.doc.value, p.ops).doc; } catch { return null; }
});
export const viewDoc = computed<TrammeDoc>(() => S.draft.value ?? (S.showProposal.value ? previewDoc.value : null) ?? S.doc.value);
/** what turns the document on screen into the version of a row (row-versions.ts sets it, plan P8), so state needs no import of it */
export const screenRow = signal<((doc: TrammeDoc) => TrammeDoc) | null>(null);
/** the preview shows the composition without its background, as an export with a transparent background makes it (plan D15) */
export const transparentView = signal(false);
/** the document the preview draws: the one on screen, its background left out while the export asks for transparency */
export const screenDoc = computed<TrammeDoc>(() => {
  const id0 = viewDoc.value.compositions[S.compId.value] ? S.compId.value : viewDoc.value.root, alone = S.isolate.value;
  // a row of the versions' table picked for the preview (plan P8): its version drawn
  const shown = screenRow.value ? screenRow.value(viewDoc.value) : viewDoc.value;
  const doc = alone?.length ? isolatedDoc(shown, id0, alone) : shown, id = id0;
  if (!transparentView.value || !doc.compositions[id]?.background) return doc;
  return { ...doc, compositions: { ...doc.compositions, [id]: { ...doc.compositions[id], background: null } } };
});
/** the composition shown: the chosen one, or the main one when the document no longer has it */
export const compIdOf = (doc: TrammeDoc) => (doc.compositions[S.compId.peek()] ? S.compId.peek() : doc.root);
export const comp = computed<Composition>(() => viewDoc.value.compositions[S.compId.value] ?? viewDoc.value.compositions[viewDoc.value.root]);
// a change removed the open composition (undo, deletion, a proposal applied): back to the main one
effect(() => {
  const doc = S.doc.value, id = S.compId.value;
  if (doc && id && !doc.compositions[id]) batch(() => { S.compId.value = doc.root; S.selection.value = []; S.keys.value = []; });
});
export const canUndo = computed(() => (S.version.value, history?.canUndo ?? false));
export const canRedo = computed(() => (S.version.value, history?.canRedo ?? false));
export const undoLabel = computed(() => (S.version.value, history?.undoLabel ?? null));
export const redoLabel = computed(() => (S.version.value, history?.redoLabel ?? null));

const check = (doc: TrammeDoc) => validate(doc, S.registry.peek()).map((i) => `${i.path || '/'} : ${i.message}`);

let toastId = 0;
export function toast(text: string, kind: Toast['kind'] = 'info', ms = 4200, action?: ToastAction) {
  const t = { id: ++toastId, text, kind, action };
  S.toasts.value = [...S.toasts.value.filter((x) => x.text !== text || x.kind !== kind), t];
  setTimeout(() => { S.toasts.value = S.toasts.value.filter((x) => x.id !== t.id); }, ms);
}

/** version of the document in storage: a save is refused if it changed elsewhere (another tab) */
let docEtag = '';

/** what in the open document comes from a later version of Tramme (core doc-version.ts): not empty, the project is read-only and never written, so nothing it holds is lost (plan E11) */
export const laterDoc = signal<string[]>([]);

export function load(doc: TrammeDoc, project: Manifest, docUrl: string, etag: string, later: string[] = []) {
  laterDoc.value = later;
  history = new History(doc, check);
  docEtag = etag;
  batch(() => {
    S.doc.value = doc;
    S.project.value = project;
    S.docUrl.value = docUrl;
    S.compId.value = doc.root;
    S.version.value++;
    S.ready.value = true;
  });
}

/**
 * A change this browser kept for the project open and the server never received (plan S13.2): brought back as one step
 * that undo takes away. Made on the version the server has now, it saves as any change; made on an older one, the save
 * meets the newer version and asks which to keep. Nothing kept, or nothing different: nothing happens.
 */
export async function bringBackUnsaved(): Promise<boolean> {
  const id = S.project.peek()?.id;
  if (!id || !history || laterDoc.peek().length) return false;
  try { return await bringBack(id); } finally { recoveryLooked.value = id; }
}
async function bringBack(id: string): Promise<boolean> {
  if (!history) return false;
  const kept = await unsavedOf(id);
  if (!kept) return false;
  let doc: TrammeDoc;
  try { doc = JSON.parse(kept.text) as TrammeDoc; } catch { await dropUnsaved(id); return false; }
  const now = history.doc as unknown as Record<string, unknown>, then = doc as unknown as Record<string, unknown>;
  const ops: Op[] = [
    ...Object.keys(then).filter((k) => JSON.stringify(then[k]) !== JSON.stringify(now[k])).map((k) => ({ op: 'add', path: `/${k}`, value: then[k] }) as Op),
    ...Object.keys(now).filter((k) => !(k in then)).map((k) => ({ op: 'remove', path: `/${k}` }) as Op),
  ];
  if (!ops.length) { await dropUnsaved(id); return false; }
  const current = docEtag;
  // made on an older version: the save names that one, so the server says another came since
  if (kept.base && kept.base !== current) docEtag = kept.base;
  // the document as it was kept, whole: nothing added to it on the way (the linked formats were already in it)
  try { history.apply({ label: t('recovery.label'), ops, source: 'recovery' }); }
  catch (e) { docEtag = current; console.warn('[tramme] recovery:', (e as Error).message); return false; }
  batch(() => { S.draft.value = null; S.doc.value = history!.doc; S.version.value++; S.save.value = 'dirty'; });
  toast(t('recovery.broughtBack'), 'info', 9000, { label: t('commands.undo'), run: () => undo() });
  return true;
}

/**
 * The project is worked on in another tab of this browser (tabs.ts, plan S13.3): this one shows it and changes nothing,
 * saves nothing, until the person chooses to work here.
 */
export const elsewhere = signal(false);

/** apply a transaction; returns false (and tells the user) when the document would become invalid */
export function commit(label: string, ops: Op[], source = 'user'): boolean {
  if (!history || !ops.length) { S.draft.value = null; return false; }
  if (elsewhere.peek()) { S.draft.value = null; toast(t('tabs.cannotEdit'), 'info', 7000); return false; }
  if (laterDoc.peek().length) { S.draft.value = null; toast(t('laterDoc.cannotEdit'), 'info', 7000); return false; }
  // a layer, an effect or a modifier of an installed plugin: the plugin is copied into the project in the same step (one undo removes both)
  const copies = hooks.copies?.(history.doc, ops);
  if (copies) {
    const id = S.project.peek().id;
    Promise.all(copies.files.map(([path, blob]) => api.write(id, path, blob, blob.type ? { type: blob.type } : {})))
      .then(() => { if (apply(label, copies.ops, source)) toast(t('plugins.copied', { names: copies.names.join(', ') }), 'info'); })
      .catch((e) => { S.draft.value = null; toast((e as Error).message, 'error', 7000); });
    return true;
  }
  return apply(label, ops, source);
}

function apply(label: string, ops: Op[], source: string): boolean {
  if (!history) return false;
  try {
    // the compositions that follow their content take their new duration in the same step (plan L12)
    // the other formats of a film take the same change of content in the same step (plan S5.2)
    const fitted = withFitContent(history.doc, ops), before = history.doc;
    history.apply({ label, ops: [...fitted, ...linkedOps(history.doc, fitted)], source });
    // the film as it stood before a change that went through (an automatic version, plan S8.1)
    hooks.beforeChange?.(before, fitted, source);
  } catch (e) {
    S.draft.value = null;
    toast((e as Error).message, 'error', 7000);
    return false;
  }
  batch(() => {
    S.draft.value = null;
    S.doc.value = history!.doc;
    S.version.value++;
    S.save.value = 'dirty';
  });
  return true;
}

/** show the result of ops without committing (during a drag) */
export function draft(ops: Op[]) {
  try { S.draft.value = applyOps(S.doc.value, ops).doc; } catch { /* stale drag: ignore */ }
}
export const cancelDraft = () => { S.draft.value = null; };

export function undo() {
  if (!history?.canUndo) return;
  history.undo();
  batch(() => { S.doc.value = history!.doc; S.version.value++; S.save.value = 'dirty'; });
}
export function redo() {
  if (!history?.canRedo) return;
  history.redo();
  batch(() => { S.doc.value = history!.doc; S.version.value++; S.save.value = 'dirty'; });
}

/** the gestures of the session, oldest first, the ones undone after the others (plan L15) */
export const historyList = computed(() => (S.version.value, history ? { list: history.list, position: history.position } : { list: [], position: 0 }));
/** the document as it is with `n` gestures done, nothing changed */
export const historyDocAt = (n: number) => history?.docAt(n) ?? S.doc.peek();
/** undone or redone until `n` gestures are done */
export function goToHistory(n: number) {
  if (!history || n === history.position) return;
  history.goTo(n);
  batch(() => { S.doc.value = history!.doc; S.version.value++; S.save.value = 'dirty'; });
}

/** registry after the renderer loaded the document's plugins */
export function setRegistry(r: Registry) { S.registry.value = r; }

export function select(ids: string[]) { S.selection.value = ids; }

/** the layer clicked last without Shift: where a Shift+click range starts */
let anchor: string | null = null;

/** a click on a layer of a list (the tree, the timeline): alone, toggled with Ctrl, a range from the last one with Shift */
export function clickSelect(e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }, id: string, order: string[]) {
  const sel = S.selection.peek();
  if (e.shiftKey && anchor && order.includes(anchor)) {
    const a = order.indexOf(anchor), b = order.indexOf(id);
    select(order.slice(Math.min(a, b), Math.max(a, b) + 1));
    return;
  }
  anchor = id;
  if (e.ctrlKey || e.metaKey) select(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
  else select([id]);
}

/** every layer of the composition shown */
export function selectAll() { select(Object.keys(comp.peek().layers)); }

/** folds or unfolds a group; with branch (Alt+click), every group inside it too */
export function toggleFold(id: string, branch = false) {
  const c = comp.peek(), fold = !S.collapsed.peek().has(id), s = new Set(S.collapsed.peek());
  const walk = (lid: string) => {
    if (!c.layers[lid]?.children) return;
    fold ? s.add(lid) : s.delete(lid);
    if (branch) c.layers[lid].children!.forEach(walk);
  };
  walk(id);
  S.collapsed.value = s;
}

/** folds or unfolds every group of the composition shown */
export function foldAll(fold: boolean) {
  S.collapsed.value = fold ? new Set(Object.entries(comp.peek().layers).filter(([, l]) => l.children).map(([id]) => id)) : new Set();
}

export function setTime(t: number) {
  const c = comp.peek();
  const fps = c.fps, last = (Math.round(c.duration * fps) - 1) / fps;
  S.time.value = Math.min(last, Math.max(0, t));
}
export const frameStep = (n: number) => {
  const fps = comp.peek().fps;
  setTime((Math.round(S.time.peek() * fps) + n) / fps);
};

// ── AI proposals ─────────────────────────────────────────────
export function propose(p: Omit<Proposal, 'status'>) {
  S.proposal.value = { ...p, status: 'pending' };
  S.showProposal.value = true;
}
export function acceptProposal(): boolean {
  const p = S.proposal.peek();
  if (!p || p.status !== 'pending') return false;
  // the assistant's gesture carries its message, so the history groups what one message did (plan L15)
  const ok = commit(p.label, p.ops, `ai:${p.id}`);
  S.proposal.value = { ...p, status: ok ? 'accepted' : 'pending' };
  return ok;
}
export function rejectProposal() {
  const p = S.proposal.peek();
  if (p && p.status === 'pending') S.proposal.value = { ...p, status: 'rejected' };
}

// ── autosave ─────────────────────────────────────────────────
/** called after each save (the thumbnail follows) */
export const hooks = {
  afterSave: null as null | (() => void),
  /** called after each change with the film as it was before it, the change and where it comes from (main.tsx: automatic versions) */
  beforeChange: null as null | ((before: TrammeDoc, ops: Op[], source: string) => void),
  /** what a change needs copied into the project, and its files (installed.ts, set when a project opens) */
  copies: null as null | ((doc: TrammeDoc, ops: Op[]) => { ops: Op[]; files: [string, Blob][]; names: string[] } | null),
};
let saveTimer: ReturnType<typeof setTimeout> | null = null;
/**
 * Why the saves wait, when they do: another device or tab wrote the project since it was read (`conflict`), or the
 * account's session ended (`signedOut`). The changes stay in the page; SaveHeld.tsx asks what to do.
 */
export const saveHeld = signal<null | 'conflict' | 'signedOut'>(null);

/** a save that cannot go through as things are: held, never lost */
class SaveHeld extends Error {
  why: 'conflict' | 'signedOut';
  constructor(why: 'conflict' | 'signedOut') { super(why); this.why = why; }
}
/** the save on its way: the next waits for it, so it names the version that save made (two at once would refuse each other as a conflict) */
let writing: Promise<unknown> = Promise.resolve();

function write(doc: TrammeDoc): Promise<void> {
  const run = writing.then(() => writeNow(doc));
  writing = run.catch(() => {});
  return run;
}

async function writeNow(doc: TrammeDoc) {
  if (laterDoc.peek().length) throw new Error(t('laterDoc.cannotEdit'));
  const p = S.project.peek();
  try {
    const r = await api.write(p.id, DOCUMENT, stringifyDoc(doc), { ifMatch: docEtag || undefined, type: 'application/json' });
    docEtag = r.etag;
    S.project.value = { ...S.project.peek(), modified: r.modified };
    // the server holds this version: kept in the browser no more, unless a later change waits
    if (S.doc.peek() === doc) void dropUnsaved(p.id);
  } catch (e) {
    if (e instanceof ApiError && e.status === 412) throw new SaveHeld('conflict');
    if (e instanceof ApiError && e.status === 401 && e.message === 'signed_out') throw new SaveHeld('signedOut');
    throw e;
  }
}

// each change kept in this browser the moment it is made, until the server has it (plan S13.2); what is being typed
// (a draft) too, at most a fifth of a second late however fast the keys come, so a field left mid-word keeps its words
let draftTimer: ReturnType<typeof setTimeout> | undefined;
/** the project open was looked at for a change kept from last time: until then nothing kept is dropped */
const recoveryLooked = signal('');
effect(() => {
  const doc = S.doc.value, state = S.save.value, typing = S.draft.value;
  if (!doc || laterDoc.value.length || elsewhere.value) return;
  const id = S.project.peek()?.id;
  if (!id) return;
  if (typing) {
    // the draft as it stands when the timer runs out: one write for a burst of keys
    draftTimer ??= setTimeout(() => { draftTimer = undefined; const now = S.draft.peek(); if (now) void keepUnsaved(id, stringifyDoc(now), docEtag); }, 200);
    return;
  }
  clearTimeout(draftTimer); draftTimer = undefined;
  if (state === 'dirty') void keepUnsaved(id, stringifyDoc(doc), docEtag);
  // saved, and no typing left (a field given up with Escape): nothing to bring back
  else if (state === 'saved' && recoveryLooked.value === id) void dropUnsaved(id);
});

effect(() => {
  const doc = S.doc.value, state = S.save.value;
  if (state !== 'dirty' || !doc || saveHeld.value || laterDoc.value.length || elsewhere.value) return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    S.save.value = 'saving';
    try {
      await write(doc);
      if (S.doc.peek() === doc) S.save.value = 'saved'; else S.save.value = 'dirty';
      hooks.afterSave?.();
    } catch (e) {
      S.save.value = 'error';
      if (e instanceof SaveHeld) saveHeld.value = e.why;
      else toast(t('common.couldNotSaveError', { error: (e as Error).message }), 'error', 10000);
    }
  }, 700);
});

export async function saveNow() {
  if (saveTimer) clearTimeout(saveTimer);
  if (S.save.peek() === 'saved' || laterDoc.peek().length) return;
  S.save.value = 'saving';
  try { await write(S.doc.peek()); S.save.value = 'saved'; hooks.afterSave?.(); }
  catch (e) {
    S.save.value = 'error';
    if (e instanceof SaveHeld) { saveHeld.value = e.why; throw new Error(e.why === 'conflict' ? t('editor.theDocumentWasChanged') : t('account.err.signed_out')); }
    throw e;
  }
}

/** a conflict settled by keeping this page's version: written over the other one */
export async function keepThisVersion() {
  docEtag = '';
  saveHeld.value = null;
  S.save.value = 'dirty';
  await saveNow();
}

/** a conflict settled by taking the other version: the project read again, this page's changes dropped */
export function takeTheOtherVersion() {
  saveHeld.value = null;
  // the reloaded page must not be asked to save what it drops
  S.save.value = 'saved';
  location.reload();
}

/** signed in again: the waiting changes go through */
export async function resumeSaving() {
  saveHeld.value = null;
  S.save.value = 'dirty';
  await saveNow();
}

/** unsaved changes when leaving the page (in a page: a module read by the tests runs without one) */
if (typeof addEventListener === 'function') addEventListener('beforeunload', (e) => { if (S.ready.peek() && S.save.peek() !== 'saved') e.preventDefault(); });
