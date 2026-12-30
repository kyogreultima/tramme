// What each command of the table does, and when it can be done (plan K18): the menus and the command search take
// their items from here, so a command reads, keys and behaves the same wherever it is offered.

import { comp, commit, redo, S, saveNow, select, selectAll, setTime, toast, undo } from '../state.ts';
import { nextKeyTime } from '../key-ops.ts';
import { addMarkerOps, autoKey, snap } from '../model.ts';
import { Evaluator } from '@tramme/core';
import { assetData } from '../preview.ts';
import { copiedPosition, pastePositionOps, positionText } from '../measure.ts';
import { prefs, setPrefs, settingsOpen } from '../settings.ts';
import { t } from '../i18n/index.ts';
import { commandById } from '../commands.ts';
import { effectiveKeys, keyCapture, remapped } from '../shortcut-keys.ts';
import { computed } from '@preact/signals';
import { viewControl } from '../view-zoom.ts';
import { runEdit } from './timeline/edit-keys.ts';
import { arrange, canPaste, copyLayers, cutLayers, flipSelection, groupSelection, pasteAttributes, pasteInPlace, pasteLayers, renameSeries, resetTransform, sortByStart, toggleHide, toggleIsolate, toggleLock, unlockAll, ungroupSelection } from './layer-actions.ts';
import { deleteSelection, duplicateSelection, precompose } from './LeftPanel.tsx';
import { enterWatch } from './WatchMode.tsx';
import { coverOpen } from './CoverDialog.tsx';
import { openCompare } from './CoverCompare.tsx';
import { snapSelectionToBeats } from './beat-actions.ts';
import { zoomToSelection } from './Timeline.tsx';
import { selectionSpan } from '../timeline-view.ts';
import { exportRangeOf } from '../exportspan.ts';
import { shuttle } from '../playclock.ts';
import { cascadeTargets, cascading } from './CascadeDialog.tsx';
import type { MenuEntry } from './controls.tsx';
import type { DrawTool } from '../draw-tools.ts';

interface Action { when?: () => boolean; run: () => void }

const chosen = () => S.selection.peek().filter((id) => comp.peek().layers[id]);
const some = () => chosen().length > 0;
const tool = (id: DrawTool): Action => ({ run: () => { S.tool.value = id; } });
const flag = (s: { value: boolean; peek(): boolean }): Action => ({ run: () => { s.value = !s.peek(); } });

export const ACTIONS: Record<string, Action> = {
  cut: { when: some, run: () => cutLayers(deleteSelection) },
  copy: { when: some, run: () => copyLayers() },
  paste: { when: () => canPaste(), run: () => pasteLayers() },
  pasteInPlace: { when: () => canPaste(), run: () => pasteInPlace() },
  pasteAttributes: { when: () => canPaste() && some(), run: () => pasteAttributes() },
  duplicate: { when: some, run: () => duplicateSelection() },
  delete: { when: some, run: () => deleteSelection() },
  selectAll: { run: selectAll },
  group: { when: some, run: groupSelection },
  ungroup: { when: () => chosen().some((id) => comp.peek().layers[id]?.type === 'group'), run: ungroupSelection },
  precompose: { when: some, run: () => precompose() },
  hide: { when: some, run: toggleHide },
  lock: { when: some, run: toggleLock },
  isolate: { when: () => some() || !!S.isolate.peek()?.length, run: toggleIsolate },
  unlockAll: { when: () => Object.values(comp.peek().layers).some((l) => l.locked), run: unlockAll },
  flipH: { when: some, run: () => flipSelection('x') },
  flipV: { when: some, run: () => flipSelection('y') },
  resetTransform: { when: some, run: resetTransform },
  cascade: { when: () => !!cascadeTargets(), run: () => { cascading.value = true; } },
  renameSeries: { when: () => chosen().length > 1, run: () => renameSeries() },
  sortByStart: { when: () => chosen().length > 1, run: sortByStart },
  copyPosition: { when: () => chosen().length === 1, run: copyPosition },
  pastePosition: { when: () => some() && !!copiedPosition.value, run: () => { const p = copiedPosition.value!; commit(t('commands.pastePosition'), pastePositionOps(S.doc.peek(), S.compId.peek(), chosen(), p, S.time.peek())); } },
  front: { when: some, run: () => arrange('front') },
  forward: { when: some, run: () => arrange('forward') },
  backward: { when: some, run: () => arrange('backward') },
  back: { when: some, run: () => arrange('back') },
  undo: { run: undo },
  cover: { run: () => { coverOpen.value = true; } },
  'cover-compare': { run: openCompare },
  redo: { run: redo },
  save: { run: () => { saveNow().catch((x) => toast((x as Error).message, 'error')); } },
  settings: { run: () => { settingsOpen.value = true; } },
  search: { run: () => { S.commandSearch.value = true; } },
  fit: { run: () => viewControl.fit?.() },
  frameSelection: { run: () => viewControl.frameSelection?.() },
  actualSize: { run: () => viewControl.actual?.() },
  zoomIn: { run: () => viewControl.step?.(1) },
  zoomOut: { run: () => viewControl.step?.(-1) },
  rulers: flag(S.rulers), grid: flag(S.grid), safe: flag(S.safe), magnet: flag(S.magnet), depthView: flag(S.depthView),
  'tool.select': tool('select'), 'tool.text': tool('text'), 'tool.rect': tool('rect'), 'tool.ellipse': tool('ellipse'), 'tool.line': tool('line'), 'tool.arrow': tool('arrow'),
  'tool.pen': tool('pen'), 'tool.pencil': tool('pencil'), 'tool.hand': tool('hand'), 'tool.camera': tool('camera'), 'tool.dropper': tool('dropper'),
  play: { run: () => { S.playing.value = !S.playing.peek(); } },
  watch: { run: () => { void enterWatch(); } },
  split: { run: () => { runEdit('split'); } },
  trimIn: { run: () => { runEdit('trimIn'); } },
  trimOut: { run: () => { runEdit('trimOut'); } },
  link: { when: () => chosen().length > 1, run: () => { runEdit('link'); } },
  unlink: { when: some, run: () => { runEdit('unlink'); } },
  marker: { run: () => addMarkerHere() },
  zoomSelection: { when: some, run: () => zoomToSelection() },
  loopSelection: { run: () => toggleLoopSelection() },
  blade: { run: () => { S.timelineTool.value = S.timelineTool.peek() === 'blade' ? 'select' : 'blade'; } },
  goIn: { run: () => goToBound('in') },
  goOut: { run: () => goToBound('out') },
  record: { run: () => toggleRecord() },
  prevKey: { run: () => jumpKey(-1) },
  nextKey: { run: () => jumpKey(1) },
  onBeats: { when: some, run: () => snapSelectionToBeats() },
};

/** the chosen layer's position at the playhead, kept to paste on others and put on the clipboard as text (plan K19) */
function copyPosition() {
  const [id] = chosen(), at = new Evaluator(S.doc.peek(), S.registry.peek(), { data: assetData }).layerAt(id, S.time.peek(), S.compId.peek())?.transform.position;
  if (!at) return;
  copiedPosition.value = [at[0], at[1]];
  void navigator.clipboard?.writeText(positionText(copiedPosition.value)).catch(() => {});
  toast(t('commands.positionCopied', { at: positionText(copiedPosition.value) }), 'info', 1500);
}

/** the chosen clips (or the export range) played in a loop, or the whole film again (plan L10.2) */
export function toggleLoopSelection() {
  if (S.loopRange.peek()) { S.loopRange.value = null; return; }
  const c = comp.peek(), span = selectionSpan(c, chosen()) ?? exportRangeOf(c);
  if (!span) { toast(t('timeline.loopNothing'), 'info', 3000); return; }
  S.loopRange.value = span; S.loop.value = true;
  S.playing.value = false; setTime(span[0]); S.playing.value = true;
}

/** the playhead on the start or the end of the export range, else of the chosen clips, else of the film (Shift+I, Shift+O) */
export function goToBound(which: 'in' | 'out') {
  const c = comp.peek(), span = exportRangeOf(c) ?? selectionSpan(c, chosen()) ?? [0, c.duration];
  S.playing.value = false;
  setTime(which === 'in' ? span[0] : span[1]);
}

/** the J K L shuttle (plan L10.3): L plays forwards faster, J backwards faster, K stops */
export function shuttleKey(key: 'j' | 'k' | 'l') {
  const next = shuttle(S.playRate.peek(), S.playing.peek(), key);
  if (next === 0) { S.playing.value = false; S.playRate.value = 1; return; }
  S.playRate.value = next;
  S.playing.value = true;
}

/** the playhead on the previous or next key of the chosen layers, or of every layer (J, K) */
export function jumpKey(way: 1 | -1) {
  const c = comp.peek(), sel = S.selection.peek().filter((id) => c.layers[id]);
  const at = nextKeyTime(S.doc.peek(), S.compId.peek(), sel.length ? sel : Object.keys(c.layers), S.time.peek(), way);
  if (at !== null) { S.playing.value = false; setTime(at); }
}

/** the record button (A): while on, every change to a layer sets a key at the playhead; told once in a sentence */
export function toggleRecord() {
  const on = !S.recording.peek();
  S.recording.value = on;
  autoKey.on = on;
  if (on && !prefs.peek().recordTold) { toast(t('record.firstTime'), 'info', 6000); setPrefs({ recordTold: true }); }
}

/** a marker at the playhead (M) */
export function addMarkerHere() { const c = comp.peek(); commit(t('timeline.addMarkerHere'), addMarkerOps(c, S.compId.peek(), snap(S.time.peek(), c.fps), (n) => t('timeline.markerN', { n }))); }

/** whether a command can be done now */
export const canRun = (id: string) => !!ACTIONS[id] && (ACTIONS[id].when?.() ?? true);

/** a command run as its menu item or its search entry runs it; false when it cannot be done now */
export function runCommand(id: string): boolean {
  if (!canRun(id)) return false;
  ACTIONS[id].run();
  return true;
}

/** a command as a menu item: its name, icon and key from the table, greyed when it cannot be done; `label` overrides its name */
export function commandItem(id: string, o: { label?: string; icon?: string } = {}): MenuEntry {
  const def = commandById(id);
  if (!def) throw new Error(`unknown command "${id}"`);
  return { label: o.label ?? t(def.label), icon: (o.icon ?? def.icon) as MenuEntry['icon'], hint: keyOf(id), disabled: !canRun(id), onClick: () => runCommand(id) };
}

// ── the keys set by the user (plan L18) ──────────────────────
const keysNow = computed(() => effectiveKeys(prefs.value.shortcuts));
/** a command's key now: the table's, the profile's or the user's */
export const keyOf = (id: string): string | undefined => keysNow.value[id];

/**
 * The keys the user moved, before every other handler of the page: a key pressed that is a moved command's runs it, the
 * key it left (now no one's) does nothing. With the table's keys, nothing is done here.
 */
export function installShortcutRemap() {
  const key = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement | null;
    if (keyCapture.on) return;
    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
    const r = remapped(e, prefs.peek().shortcuts, S.overTimeline.peek());
    if (!r) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (r !== 'hold' && !e.repeat) runCommand(r.run);
  };
  addEventListener('keydown', key, true);
  return () => removeEventListener('keydown', key, true);
}

export { select };
