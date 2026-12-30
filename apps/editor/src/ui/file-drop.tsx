// Files dragged from the desktop onto the editor (plan C16). Every place takes them: on the
// picture, the layer goes where the pointer is; on a track, the clips go at the time and on the
// track pointed at, one after another; anywhere else, into the resources. The browser never opens
// the file in the editor's place, and a veil says what releasing will do.

import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { Vec2 } from '@tramme/core';
import { commit, S, select } from '../state.ts';
import { fillFrameOps, fillsScreen } from '../frame-fill.ts';
import { t } from '../i18n/index.ts';
import { droppedOf } from '../importer.ts';
import { importFiles, layerFromAsset } from './LeftPanel.tsx';
import { placeAssetsInRow } from './timeline/place.ts';

/** what releasing the files will do, while files are dragged over the editor; null otherwise */
export const dropHint = signal<string | null>(null);

/** files from the desktop, not a layer, an asset or a clip dragged inside the editor */
export const carriesFiles = (dt: DataTransfer | null | undefined): dt is DataTransfer => !!dt && Array.from(dt.types ?? []).includes('Files');

/** how many files are dragged, when the browser says it before the drop (it does for items) */
export const draggedCount = (dt: DataTransfer): number => dt.items?.length || dt.files?.length || 1;

// the events a place of the editor already answered: the window's fallback leaves them be
const answered = new WeakSet<Event>();

/** a place of the editor takes the files dragged over it: the browser told so, the veil says what it will do */
export function takeDrag(e: DragEvent, hint: string) {
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  answered.add(e);
  dropHint.value = hint;
}

/** files dropped on the picture: imported, then each a layer whose middle is at `at`, the next ones a little lower right; dropped on a mockup frame, the first picture or video covers its screen */
export async function dropOnPicture(dt: DataTransfer, at: Vec2, frame: string | null = null) {
  dropHint.value = null;
  const ids = await importFiles(await droppedOf(dt));
  if (frame) {
    const first = ids.find((id) => fillsScreen(S.doc.peek(), S.compId.peek(), id));
    if (first) { await dropOnFrame(frame, first, at); return; }
  }
  let i = 0;
  for (const id of ids) {
    const a = S.doc.peek().assets[id];
    if (!a) continue;
    await layerFromAsset(id, a, [at[0] + 24 * i, at[1] + 24 * i]);
    i++;
  }
}

/** a picture, a video or a composition of the project dropped on the picture: on a frame it covers its screen, as one undo; elsewhere a picture or a video is a layer where it is dropped */
export async function dropOnFrame(frame: string | null, fill: string, at: Vec2) {
  const compId = S.compId.peek();
  // the frame's tool answers from the plugin's sandbox: when the document changed meanwhile (its pack copied into
  // the project as the frame was first used), the operations are made again on the document as it is now
  for (let tries = 0; frame && tries < 3; tries++) {
    const doc = S.doc.peek(), r = await fillFrameOps(doc, compId, frame, fill, S.registry.peek());
    if (!r || S.compId.peek() !== compId) break;
    if (S.doc.peek() !== doc) continue;
    commit(t('viewport.frameFilled', { name: doc.assets[fill]?.name || doc.compositions[fill]?.name || fill }), r.ops);
    if (r.select) select(r.select);
    return;
  }
  if (frame) return;
  const a = S.doc.peek().assets[fill];
  if (a && (a.type === 'image' || a.type === 'video')) await layerFromAsset(fill, a, at);
}

/** files dropped on a track: imported, then placed from `at`, one after another */
export async function dropOnTrack(dt: DataTransfer, at: number, trackId: string, mode: 'insert' | 'overwrite') {
  dropHint.value = null;
  // the video clip under the pointer takes a subtitle file dropped on it (plan N10)
  const c = S.doc.peek().compositions[S.compId.peek()];
  const video = Object.keys(c.layers).find((id) => c.layers[id].track === trackId && c.layers[id].type === 'video' && (c.layers[id].in ?? 0) <= at && at < (c.layers[id].out ?? c.duration));
  const ids = await importFiles(await droppedOf(dt), { video });
  await placeAssetsInRow(ids, at, trackId, mode);
}

/**
 * While a project is open: files dragged anywhere no place takes them are imported into the
 * resources, and the veil follows the drag. Places that answer the drag themselves (the
 * assistant, the resources list) keep their own look, so the veil steps aside there.
 */
export function useFileDrops() {
  useEffect(() => {
    let leaving: ReturnType<typeof setTimeout> | undefined;
    const over = (e: DragEvent) => {
      if (!carriesFiles(e.dataTransfer)) return;
      clearTimeout(leaving);
      if (answered.has(e)) return;
      if (e.defaultPrevented) { dropHint.value = null; return; }
      const n = draggedCount(e.dataTransfer);
      takeDrag(e, n > 1 ? t('panel.dropToResourcesMany', { n }) : t('panel.dropToResources'));
    };
    // a drag leaving one element for another fires a leave first: the veil goes only when no over follows
    const leave = () => { clearTimeout(leaving); leaving = setTimeout(() => { dropHint.value = null; }, 80); };
    const drop = (e: DragEvent) => {
      dropHint.value = null;
      if (!carriesFiles(e.dataTransfer) || e.defaultPrevented) return;
      e.preventDefault();
      void droppedOf(e.dataTransfer).then(importFiles);
    };
    const end = () => { dropHint.value = null; };
    addEventListener('dragover', over);
    addEventListener('dragleave', leave);
    addEventListener('drop', drop);
    addEventListener('dragend', end);
    return () => {
      clearTimeout(leaving);
      removeEventListener('dragover', over); removeEventListener('dragleave', leave);
      removeEventListener('drop', drop); removeEventListener('dragend', end);
      dropHint.value = null;
    };
  }, []);
}

/** the veil over the editor while files are dragged: what releasing them will do */
export function DropVeil() {
  const hint = dropHint.value;
  if (!hint) return null;
  return <div class="drop-veil" role="status" aria-live="polite"><span>{hint}</span></div>;
}
