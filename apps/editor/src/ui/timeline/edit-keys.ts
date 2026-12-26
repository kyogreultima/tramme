// The editing keys at work: the key handler of the project (shell.tsx) hands
// each key here; a key that comes to nothing is left to the browser.

import { signal } from '@preact/signals';
import { comp, commit, S, select, toast } from '../../state.ts';
import { snap } from '../../model.ts';
import { assetData, fileLength } from '../../preview.ts';
import { Evaluator } from '@tramme/core';
import { boxOfLayers } from '../geometry.ts';
import { t } from '../../i18n/index.ts';
import { commandFor, editPlan, type Clipboard, type EditCommand } from './shortcuts.ts';
import { placeAsset } from './place.ts';
import { defaultTrackOf } from './tracks.ts';
import { chosenAsset } from './assets-drag.ts';
import { defaultAtPlayhead } from './transition-actions.ts';
import { cutsAmong } from '../../transitions.ts';

/** the clips copied (of this session: it is not the system's clipboard) */
export const clipboard = signal<Clipboard | null>(null);

/** the box the chosen layers cover on the picture now (a copy keeps it, for Paste here) */
function selectionBox() {
  try {
    const doc = S.doc.peek(), compId = S.compId.peek(), c = doc.compositions[compId], ev = new Evaluator(doc, S.registry.peek(), { data: assetData });
    return boxOfLayers((id) => ev.layerAt(id, S.time.peek(), compId), c, S.selection.peek().filter((id) => c.layers[id]), S.time.peek());
  } catch { return undefined; }
}

/** an editing command run as its key would run it (the layer menu's Copy, Paste…): true when it did something */
export function runEdit(cmd: EditCommand, extra: { at?: [number, number] } = {}): boolean {
  if (cmd === 'defaultTransition') {
    if (!cutsAmong(S.doc.peek(), S.compId.peek()).length) return false;
    void defaultAtPlayhead();
    return true;
  }
  if (cmd === 'insertSource' || cmd === 'overwriteSource') {
    const c = comp.peek(), id = chosenAsset.peek(), a = id ? S.doc.peek().assets[id] : undefined;
    if (!id || !a || !c.tracks) return false;
    const track = defaultTrackOf(c, a.type === 'audio', S.selection.peek()[0]);
    if (!track) return false;
    void placeAsset(id, S.time.peek(), track, cmd === 'insertSource' ? 'insert' : 'overwrite');
    return true;
  }
  const c = comp.peek(), plan = editPlan(cmd, { doc: S.doc.peek(), compId: S.compId.peek(), selection: S.selection.peek(), time: snap(S.time.peek(), c.fps), clipboard: clipboard.peek(), fileLength, reg: S.registry.peek(), box: cmd === 'copy' ? selectionBox() : undefined, ...extra });
  if (!plan) return false;
  if (plan.copied) { clipboard.value = plan.copied; toast(t('timeline.copied', { n: plan.copied.fragment?.tops.length ?? plan.copied.ids.length }), 'info', 1500); return true; }
  if (commit(plan.label, plan.ops) && plan.select?.length) select(plan.select);
  return true;
}

/** an editing key: true when it did something (and the browser's own action is held back) */
/** when the last copy by a key was made: the system's copy event that follows puts it on the system's clipboard too (plan K13.2) */
export const lastKeyCopy = { at: 0 };
/** a paste by a key waits for the system's paste event, which may carry layers or a file from elsewhere; without one, the copy of this session is pasted */
let pendingPaste: EditCommand | null = null;
export function takePendingPaste(): EditCommand | null { const p = pendingPaste; pendingPaste = null; return p; }

export function runEditKey(e: KeyboardEvent): boolean {
  const cmd = commandFor(e);
  if (!cmd) return false;
  // the browser's own copy and paste follow these keys (their events read and fill the system's clipboard)
  if (cmd === 'copy') { if (!runEdit(cmd)) return false; lastKeyCopy.at = performance.now(); return true; }
  if (cmd === 'paste' || cmd === 'pasteInPlace') {
    pendingPaste = cmd;
    setTimeout(() => { if (pendingPaste === cmd) { pendingPaste = null; runEdit(cmd); } }, 60);
    return true;
  }
  if (!runEdit(cmd)) return false;
  e.preventDefault();
  return true;
}

/** Delete on clips of a magnetic track closes the gap behind them; false when the selection is not of that kind */
export function rippleOnMagnetic(): boolean {
  const c = comp.peek(), sel = S.selection.peek();
  const magnetic = sel.length > 0 && sel.every((id) => c.tracks?.find((x) => x.id === c.layers[id]?.track)?.magnetic);
  return magnetic && runEdit('rippleDelete');
}
