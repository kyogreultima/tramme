// What every page of the editor carries whatever its layout (the studio, the
// atelier, the home): the keyboard shortcuts of a project, the toasts, and
// the dialogs and menus that float over the page.

import { sheetOpen, ShortcutSheet } from './ShortcutSheet.tsx';
import { HowToDialog } from './HowTo.tsx';
import { HelpCardHost } from './HelpCard.tsx';
import { TableImportDialog, TableLinkDialog } from './TableImport.tsx';
import { TableGridPanel } from './TableGrid.tsx';
import { useEffect } from 'preact/hooks';
import { parentOf, pointer } from '@tramme/core';
import { S, undo, redo, frameStep, setTime, commit, comp, saveNow, toast, select, selectAll, draft, cancelDraft } from '../state.ts';
import { freshId, snap } from '../model.ts';
import { MenuHost } from './controls.tsx';
import { deleteSelection, duplicateSelection } from './LeftPanel.tsx';
import { deleteKeys, pps, zoomToSelection } from './Timeline.tsx';
import { lastKeyCopy, rippleOnMagnetic, runEditKey } from './timeline/edit-keys.ts';
import { addMarkerHere, goToBound, jumpKey, shuttleKey, toggleRecord } from './command-actions.ts';
import { readLayout } from '../keyboard.ts';
import { watching } from '../watch.ts';
import { enterWatch, leaveWatch } from './WatchMode.tsx';
import { installClipboardEvents } from './clipboard-events.ts';
import { markerJump } from './timeline/shortcuts.ts';
import { uploads } from '../files.ts';
import { cancelTranscription, transcriptions } from '../speech.ts';
import { SettingsDialog } from './Settings.tsx';
import { prefs, settingsOpen } from '../settings.ts';
import { DeviceSaveSheet } from './DeviceSaveSheet.tsx';
import { QuestionDialog } from './QuestionDialog.tsx';
import { CommandSearch } from './CommandSearch.tsx';
import { CascadeDialog } from './CascadeDialog.tsx';
import { TextBoxHost } from './LayerNote.tsx';
import { WireHost } from './ExprEditor.tsx';
import { SavePresetDialog } from './SavePreset.tsx';
import { SourceMonitor } from './Source.tsx';
import { MulticamPanel } from './Multicam.tsx';
import { FillerCutsPanel } from './FillerCuts.tsx';
import { CaptionsEditorDialog } from './CaptionsEditor.tsx';
import { cancelVoiceover } from '../voiceover-run.ts';
import { setRangeOps } from '../exportspan.ts';
import { t } from '../i18n/index.ts';
import { ElsewhereNotice, LaterDocNotice, SaveHeldDialog } from './SaveHeld.tsx';
import { RoomDialog } from './RoomDialog.tsx';
import { CoverDialog } from './CoverDialog.tsx';
import { CoverCompare } from './CoverCompare.tsx';
import { spacePan, viewControl, viewKey } from '../view-zoom.ts';
import { ALIGN_WAYS, alignSelection, nudgeOps, arrange, cutLayers, groupSelection, toggleHide, toggleIsolate, toggleLock, ungroupSelection } from './layer-actions.ts';

/** the shortcuts of a project open, the same in the studio and the atelier */
/** the move the arrows with Alt have made so far, while a key is held (plan K7) */
const nudge = { dx: 0, dy: 0 };

export function useShortcuts() {
  // the person's keyboard, read once, so the keys show as they type them (plan K20)
  useEffect(() => { void readLayout(); }, []);
  useEffect(() => {
    let spaceHeld = false;
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); saveNow().catch((x) => toast(x.message, 'error')); return; }
      if (mod && e.key === ',') { e.preventDefault(); settingsOpen.value = !settingsOpen.value; return; }
      // the command search (plan K18.2), from a field too, as the browser's own Ctrl+K would take the focus away
      if (mod && !e.shiftKey && !e.altKey && (e.key.toLowerCase() === 'k' || e.code === 'KeyK')) { e.preventDefault(); S.commandSearch.value = !S.commandSearch.peek(); return; }
      if (typing) return;
      // the shortcut sheet (plan S9.1): ? as typed, whatever key makes it on this keyboard
      if (!mod && !e.altKey && e.key === '?') { e.preventDefault(); sheetOpen.value = !sheetOpen.peek(); return; }
      // the film full screen (plan K21): Shift+F opens it, Escape comes back to the picture it was opened at
      if (watching.peek() && e.key === 'Escape') { e.preventDefault(); leaveWatch(); return; }
      if (!mod && e.shiftKey && !e.altKey && (e.key.toLowerCase() === 'f' || e.code === 'KeyF')) { e.preventDefault(); if (watching.peek()) leaveWatch(); else void enterWatch(); return; }
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
      if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
      if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateSelection(); return; }
      if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); selectAll(); return; }
      // the layer menu's keys (plan C23); Ctrl+C, Ctrl+V and Ctrl+Alt+V are the editing keys' (runEditKey)
      // align with Alt and a letter (plan K4): the letter typed, or the key's place when Alt changes the letter (a Mac)
      if (!typing && e.altKey && !mod && !e.shiftKey && S.selection.peek().length) {
        const letter = /^[a-z]$/i.test(e.key) ? e.key.toUpperCase() : e.code.startsWith('Key') ? e.code.slice(3) : '';
        const way = ALIGN_WAYS.find((w) => w.key === letter);
        if (way) { e.preventDefault(); alignSelection(way.how); return; }
      }
      // cut: the browser's cut event that follows puts the copy on the system's clipboard too (plan K13.2)
      if (mod && !e.altKey && e.key.toLowerCase() === 'x' && S.selection.peek().length) { cutLayers(deleteSelection); lastKeyCopy.at = performance.now(); return; }
      if (mod && !e.altKey && e.key.toLowerCase() === 'g') { e.preventDefault(); if (e.shiftKey) ungroupSelection(); else groupSelection(); return; }
      // locked and hidden by the key's place too, so a layout that moves the letters keeps them (plan K9)
      if (mod && e.shiftKey && !e.altKey && (e.key.toLowerCase() === 'k' || e.code === 'KeyK')) { e.preventDefault(); toggleLock(); return; }
      if (mod && e.shiftKey && !e.altKey && (e.key.toLowerCase() === 'h' || e.code === 'KeyH')) { e.preventDefault(); toggleHide(); return; }
      if (mod && !e.altKey && (e.code === 'BracketRight' || e.code === 'BracketLeft')) { e.preventDefault(); arrange(e.code === 'BracketRight' ? (e.shiftKey ? 'front' : 'forward') : (e.shiftKey ? 'back' : 'backward')); return; }
      // J K L: the shuttle, when the settings say so (plan L10.3); it goes before L's link and J and K's keys
      if (prefs.peek().jklPlayback && !mod && !e.shiftKey && !e.altKey) {
        const k = e.code === 'KeyJ' ? 'j' : e.code === 'KeyK' ? 'k' : e.code === 'KeyL' ? 'l' : (['j', 'k', 'l'] as const).find((x) => x === e.key.toLowerCase());
        if (k) { e.preventDefault(); shuttleKey(k); return; }
      }
      if (runEditKey(e)) return;
      // I and O: the start and the end of what an export renders (two marks on the ruler)
      if (!mod && !e.shiftKey && !e.altKey && (e.key.toLowerCase() === 'i' || e.key.toLowerCase() === 'o')) {
        e.preventDefault();
        const which = e.key.toLowerCase() === 'i' ? 'in' : 'out', c = comp.peek();
        commit(which === 'in' ? t('timeline.exportStartHere') : t('timeline.exportEndHere'), setRangeOps(c, S.compId.peek(), which, S.time.peek()));
        return;
      }
      // Shift+I and Shift+O: to the start and the end of the export range, or of the chosen clips (plan L10.2)
      if (!mod && e.shiftKey && !e.altKey && (e.code === 'KeyI' || e.code === 'KeyO' || e.key.toLowerCase() === 'i' || e.key.toLowerCase() === 'o')) { e.preventDefault(); goToBound(e.code === 'KeyI' || e.key.toLowerCase() === 'i' ? 'in' : 'out'); return; }
      // Shift+Z: the whole timeline in view
      if (!mod && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') { e.preventDefault(); pps.value = 0; return; }
      // the chosen clips framed in the timeline (plan L10)
      if (!mod && e.shiftKey && !e.altKey && (e.key.toLowerCase() === 's' || e.code === 'KeyS')) { e.preventDefault(); zoomToSelection(); return; }
      if (!mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') { e.preventDefault(); toggleIsolate(); return; }
      // A: the record button, every change then a key at the playhead (plan L5)
      if (!mod && !e.shiftKey && !e.altKey && (e.code === 'KeyA' || e.key.toLowerCase() === 'a')) { e.preventDefault(); toggleRecord(); return; }
      // J and K: the previous and the next key of the chosen layers, or of every layer (plan L4)
      if (!mod && !e.shiftKey && !e.altKey && (e.code === 'KeyJ' || e.code === 'KeyK' || e.key.toLowerCase() === 'j' || e.key.toLowerCase() === 'k')) { e.preventDefault(); jumpKey(e.code === 'KeyJ' || e.key.toLowerCase() === 'j' ? -1 : 1); return; }
      // Space plays when it is let go, unless it moved the view while held (plan K11)
      if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) { spaceHeld = true; spacePan.used = false; } return; }
      // the view's keys (plan K11)
      const view = viewKey(e);
      if (view) {
        e.preventDefault();
        if (view === 'fit') viewControl.fit?.(); else if (view === 'selection') viewControl.frameSelection?.(); else if (view === 'actual') viewControl.actual?.(); else viewControl.step?.(view === 'in' ? 1 : -1);
        return;
      }
      // Alt and the arrows move the chosen layers by 1 px, with Shift by 10 (plan K7); a key held is one change
      if (e.altKey && !mod && e.key.startsWith('Arrow') && S.selection.peek().length) {
        e.preventDefault();
        const k = e.shiftKey ? 10 : 1, d = { ArrowLeft: [-k, 0], ArrowRight: [k, 0], ArrowUp: [0, -k], ArrowDown: [0, k] }[e.key] as [number, number] | undefined;
        if (!d) return;
        nudge.dx += d[0]; nudge.dy += d[1];
        draft(nudgeOps(nudge.dx, nudge.dy));
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const n = (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? comp.peek().fps : 1);
        S.playing.value = false; frameStep(n); return;
      }
      if (e.key === 'Home') { setTime(0); return; }
      if (e.key === 'End') { setTime(comp.peek().duration); return; }
      // M drops a marker at the playhead; 1..9 jump to the markers in order (bare keys only: with a modifier they belong to the browser)
      if (!mod && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        addMarkerHere();
        return;
      }
      const jump = markerJump(e);
      if (jump !== null) {
        const m = [...(comp.peek().markers ?? [])].sort((a, b) => a.t - b.t)[jump - 1];
        if (m) { S.playing.value = false; setTime(m.t); }
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') { if (!deleteKeys() && !rippleOnMagnetic()) deleteSelection(); return; }
      if (e.key === 'Escape' && cancelVoiceover()) return;
      // out of the group entered in the picture, the group chosen (plan K5)
      if (e.key === 'Escape' && S.entered.peek()) { const g = S.entered.peek()!; S.entered.value = parentOf(comp.peek(), g) ?? null; select([g]); return; }
      if (e.key === 'Escape') { select([]); S.keys.value = []; S.assistantFull.value = false; }
    };
    // the arrow let go (or the window left): the layers' move written, one change
    const up = (e: KeyboardEvent | FocusEvent) => {
      if (e instanceof KeyboardEvent && e.code === 'Space') {
        if (spaceHeld && !spacePan.used) S.playing.value = !S.playing.value;
        spaceHeld = false; spacePan.used = false;
        return;
      }
      if (!(e instanceof KeyboardEvent)) spaceHeld = false;
      if ((e instanceof KeyboardEvent && !e.key.startsWith('Arrow')) || (!nudge.dx && !nudge.dy)) return;
      const ops = nudgeOps(nudge.dx, nudge.dy);
      nudge.dx = 0; nudge.dy = 0;
      if (ops.length) commit(t('panel.nudge'), ops); else cancelDraft();
    };
    const clip = installClipboardEvents();
    addEventListener('keydown', key);
    addEventListener('keyup', up);
    addEventListener('blur', up);
    return () => { clip(); removeEventListener('keydown', key); removeEventListener('keyup', up); removeEventListener('blur', up); };
  }, []);
}

export function Toasts() {
  return (
    <div class="toasts">
      {transcriptions.value.map((j) => (
        <div key={`t${j.id}`} class="toast upload">
          <span class="toast-line">
            <span>{t('common.transcriptOfName', { name: j.name })} · {j.loading ? t('speech.loadingModel', { percent: Math.round((100 * j.loading.loaded) / Math.max(1, j.loading.total)), mb: Math.round(j.loading.total / 1e6) }) : t(j.stage)}{j.total > 1 ? ` · ${j.done} / ${j.total}` : ''}</span>
            <button class="btn ghost sm" type="button" onClick={() => cancelTranscription(j.id)}>{t('common.cancel')}</button>
          </span>
          <div class="progress"><i style={{ width: `${j.loading ? (100 * j.loading.loaded) / Math.max(1, j.loading.total) : (100 * j.done) / Math.max(1, j.total)}%` }} /></div>
        </div>
      ))}
      {uploads.value.map((u) => (
        <div key={`u${u.id}`} class="toast upload">
          <span>{t('app.uploadingName', { name: u.name })} · {Math.round((100 * u.sent) / Math.max(1, u.total))} %</span>
          <div class="progress"><i style={{ width: `${(100 * u.sent) / Math.max(1, u.total)}%` }} /></div>
        </div>
      ))}
      {S.toasts.value.map((x) => (
        <div key={x.id} class={`toast ${x.kind ?? ''}`}>
          {x.action
            ? <span class="toast-line"><span>{x.text}</span><button class="btn ghost sm" type="button" onClick={() => { S.toasts.value = S.toasts.peek().filter((y) => y.id !== x.id); x.action!.run(); }}>{x.action.label}</button></span>
            : x.text}
        </div>
      ))}
    </div>
  );
}

/** the settings, the questions asked, the menus and the toasts, over any page (the question last: it waits on top) */
export function Overlays() {
  return <><SettingsDialog /><MenuHost /><Toasts /><QuestionDialog /><CommandSearch /><ShortcutSheet /><HowToDialog /><HelpCardHost /><CascadeDialog /><TextBoxHost /><WireHost /><SavePresetDialog /><SaveHeldDialog /><LaterDocNotice /><ElsewhereNotice /><RoomDialog /><CoverDialog /><CoverCompare /><DeviceSaveSheet /><SourceMonitor /><MulticamPanel /><FillerCutsPanel /><CaptionsEditorDialog /><TableImportDialog /><TableLinkDialog /><TableGridPanel /></>;
}
