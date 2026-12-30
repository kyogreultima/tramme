// The layer menu's actions at work (plan C23): the same menu on the picture, in the layer list and
// on a clip of the timeline, its shortcuts shown at the right. The operations are layer-ops.ts and
// the timeline's editing commands (copy, paste); this runs them on the open project.

import { applyOps, Evaluator, parentOf, propPath, safeArea, type Op, type Vec2 } from '@tramme/core';
import { flipped } from '../deform.ts';
import { comp, commit, S, select, toast } from '../state.ts';
import { editAtOps as editAt, flatTree, layerName, topLayers } from '../model.ts';
import { renameSeriesOps, sortByStartOps } from '../tidy.ts';
import { openTextBox } from './LayerNote.tsx';
import { t } from '../i18n/index.ts';
import { assetData, preview } from '../preview.ts';
import { alignTarget, alignToMoves, deltaIn, distributeMoves, sameSizeScales, type Align, type AlignTo } from '../move-many.ts';
import { arrangeOps, groupOps, hideOps, lockOps, lockReason, unlockAllOps, mediaPropOf, replaceMediaOps, resetTransformOps, ungroupOps, type Arrange } from '../layer-ops.ts';
import { clipboard, runEdit } from './timeline/edit-keys.ts';
import { geometry, worldBox } from './geometry.ts';
import { openMenu, type MenuItem } from './controls.tsx';
import { fontBytes, textToPathsOps, type PathsMode } from '../text-to-paths.ts';

const selection = () => { const c = comp.peek(); return S.selection.peek().filter((id) => c.layers[id]); };

export const copyLayers = () => runEdit('copy');
export const pasteLayers = () => runEdit('paste');
/** the layers copied at their own place and times (plan K13) */
export const pasteInPlace = () => runEdit('pasteInPlace');
/** the layers copied, centred on a point of the picture (plan K13) */
export const pasteHere = (at: [number, number]) => runEdit('paste', { at });
export const pasteAttributes = () => runEdit('pasteAttributes');
/** the selection copied, then removed (one step to undo the removal) */
export function cutLayers(remove: () => void) { if (runEdit('copy')) remove(); }

export function groupSelection() {
  const r = groupOps(S.doc.peek(), S.compId.peek(), selection(), t('panel.group'));
  if (!r) { toast(t('panel.groupNeedsOneParent'), 'error'); return; }
  if (commit(t('panel.group'), r.ops)) select([r.group]);
}

export function ungroupSelection() {
  const id = selection().find((x) => comp.peek().layers[x]?.type === 'group');
  if (!id) return;
  const r = ungroupOps(S.doc.peek(), S.compId.peek(), id);
  if (!r) { toast(t('panel.ungroupMoves'), 'error'); return; }
  if (commit(t('panel.ungroup'), r.ops)) select(r.children);
}

export function toggleLock() { const ops = lockOps(S.doc.peek(), S.compId.peek(), selection()); if (ops.length) commit(t('panel.lock'), ops); }

/** the chosen layers hidden, or shown again (plan K9) */
export function toggleHide() { const ops = hideOps(S.doc.peek(), S.compId.peek(), selection()); if (ops.length) commit(t('panel.visibility'), ops); }

/** the chosen layers renamed in series (plan L9): a name with {n}, asked in a small box; the list's order, top first */
export function renameSeries(at: { clientX: number; clientY: number } = { clientX: innerWidth / 2 - 140, clientY: innerHeight / 3 }) {
  const c = comp.peek(), sel = selection();
  if (sel.length < 2) return;
  const order = flatTree(c).map((i) => i.id).filter((id) => sel.includes(id)), first = c.layers[order[0]];
  openTextBox(at, {
    title: t('tidy.renameSeries'), value: `${(first.name ?? order[0]).replace(/\s*\d+$/, '')} {n}`, placeholder: t('tidy.seriesPlaceholder'),
    done: (template) => { if (!template.trim()) return; const ops = renameSeriesOps(comp.peek(), S.compId.peek(), order, template); if (ops.length) commit(t('tidy.renameSeries'), ops); },
  });
}

/** the chosen layers put in the order they start, the earliest at the top of the list (plan L9) */
export function sortByStart() { const ops = sortByStartOps(comp.peek(), S.compId.peek(), selection()); if (ops.length) commit(t('tidy.sortByStart'), ops); }

/** the chosen layers drawn alone in the preview, or all of them again (plan K9); the document is not changed */
export function toggleIsolate() {
  const sel = selection(), cur = S.isolate.peek();
  S.isolate.value = cur?.length || !sel.length ? null : sel;
}

/** the chosen layers flipped across one axis (plan K16): their scale's sign turned at the playhead, one change */
export function flipSelection(axis: 'x' | 'y') {
  const doc0 = S.doc.peek(), compId = S.compId.peek(), c = doc0.compositions[compId], now = S.time.peek();
  const ev = new Evaluator(doc0, S.registry.peek(), { data: assetData });
  const ids = topLayers(c, selection().filter((id) => c.layers[id]));
  if (refuseLocked(ids)) return;
  let doc = doc0;
  const ops: Op[] = [];
  for (const id of ids) {
    const l = ev.layerAt(id, now, compId);
    if (!l) continue;
    const o = editAt(doc, propPath(compId, id, 'transform.scale'), flipped(l.transform.scale as [number, number], axis), now, c.fps);
    ops.push(...o); doc = applyOps(doc, o).doc;
  }
  if (ops.length) commit(axis === 'x' ? t('panel.flipH') : t('panel.flipV'), ops);
}

export function unlockAll() { const ops = unlockAllOps(S.doc.peek(), S.compId.peek()); if (ops.length) commit(t('panel.unlockAll'), ops); }

/** refuses to change locked layers, with the reason (plan K9): true when it refused */
export function refuseLocked(ids: string[]): boolean {
  const c = comp.peek(), why = lockReason(c, ids);
  if (!why) return false;
  toast(why.kind === 'track' ? t('timeline.trackLocked') : t('panel.layerLockedName', { name: layerName(why.id, c.layers[why.id]) }), 'error');
  return true;
}

export function arrange(how: Arrange) {
  const ops = arrangeOps(S.doc.peek(), S.compId.peek(), selection(), how);
  const label = { forward: t('panel.bringForward'), backward: t('panel.sendBackward'), front: t('panel.bringToFront'), back: t('panel.sendToBack') }[how];
  if (ops.length) commit(label, ops);
}

export function resetTransform() { const ops = resetTransformOps(S.doc.peek(), S.compId.peek(), selection()); if (ops.length) commit(t('panel.resetTransform'), ops); }

/** the chosen layers that can move (the top of the selection, unlocked), where they are now, and their boxes on the picture */
export function placedSelection(ids: string[] = selection(), now = S.time.peek()) {
  const doc = S.doc.peek(), compId = S.compId.peek(), c = doc.compositions[compId];
  const ev = new Evaluator(doc, S.registry.peek(), { data: assetData });
  const layerAt = (id: string) => ev.layerAt(id, now, compId);
  // in the order chosen: the first is the key layer
  const top = new Set(topLayers(c, ids));
  const items = ids.filter((id) => top.has(id) && !c.layers[id].locked).map((id) => ({ id, g: geometry(layerAt, c, id, now), box: worldBox(layerAt, c, id, now) }))
    .filter((x): x is { id: string; g: NonNullable<ReturnType<typeof geometry>>; box: NonNullable<ReturnType<typeof worldBox>> } => !!x.g && !!x.box);
  return { doc, compId, c, now, items };
}

/** moves in the picture as each layer's position, moved in its parent's space, keyed at the playhead when its position is */
export function movesOps(sel: ReturnType<typeof placedSelection>, moves: Vec2[]) {
  const { doc, compId, c, now, items } = sel;
  return items.flatMap(({ id, g }, i) => {
    const p = g.parent, [dx, dy] = deltaIn([p.a, p.b, p.c, p.d, p.e, p.f], moves[i]), pos = g.layer.transform.position as Vec2;
    if (!dx && !dy) return [];
    return editAt(doc, propPath(compId, id, 'transform.position'), [Math.round((pos[0] + dx) * 10) / 10, Math.round((pos[1] + dy) * 10) / 10], now, c.fps);
  });
}

/** the chosen layers moved by (dx, dy) of the picture (plan K7), as operations: each in its parent's space, keyed at the playhead when animated */
export function nudgeOps(dx: number, dy: number) {
  const sel = placedSelection();
  return sel.items.length ? movesOps(sel, sel.items.map(() => [dx, dy] as Vec2)) : [];
}

/** the box the selection lines up on (plan K4): the box around it (the frame for one layer), the frame, the safe zone or the key layer */
const targetOf = (sel: ReturnType<typeof placedSelection>, to: AlignTo) => alignTarget(sel.items.map((x) => x.box), to, sel.c, safeArea(sel.c.width, sel.c.height));

/** the selection aligned (plan C23, K4): to what S.alignTo says, one layer to the frame */
export function alignSelection(how: Align, to: AlignTo = S.alignTo.peek()) {
  const sel = placedSelection();
  if (!sel.items.length) return;
  const ops = movesOps(sel, alignToMoves(sel.items.map((x) => x.box), how, targetOf(sel, to)));
  if (ops.length) commit(t('panel.align'), ops);
}

/** the selection spaced evenly (plan K4): between its first and last, or across the frame or the safe zone */
export function distributeSelection(axis: 'x' | 'y', to: AlignTo = S.alignTo.peek()) {
  const sel = placedSelection();
  if (!sel.items.length) return;
  const across = to === 'frame' || to === 'safe' || sel.items.length < 3 ? targetOf(sel, to === 'safe' ? 'safe' : 'frame') : undefined;
  if (!across && sel.items.length < 3) { toast(t('panel.distributeNeedsThree')); return; }
  const ops = movesOps(sel, distributeMoves(sel.items.map((x) => x.box), axis, across));
  if (ops.length) commit(t('panel.distribute'), ops);
}

/** the selection given the same width or height (plan K4): the key layer's, or the frame's or the safe zone's */
export function sameSizeSelection(axis: 'w' | 'h', to: AlignTo = S.alignTo.peek()) {
  const sel = placedSelection();
  if (!sel.items.length) return;
  const target = to === 'frame' || to === 'safe' || sel.items.length < 2 ? targetOf(sel, to === 'safe' ? 'safe' : 'frame') : sel.items[0].box;
  const scales = sameSizeScales(sel.items.map((x) => x.box), sel.items.map((x) => x.g.layer.transform.scale as Vec2), axis, target[axis]);
  const ops = sel.items.flatMap(({ id }, i) => editAt(sel.doc, propPath(sel.compId, id, 'transform.scale'), scales[i], sel.now, sel.c.fps));
  if (ops.length) commit(axis === 'w' ? t('panel.sameWidth') : t('panel.sameHeight'), ops);
}

/** the media of the project of the layer's kind, to show in its place */
export function replaceMediaMenu(at: { clientX: number; clientY: number }, id: string) {
  const doc = S.doc.peek(), l = comp.peek().layers[id], m = l && mediaPropOf(l);
  if (!m) return;
  const list = Object.entries(doc.assets).filter(([aid, a]) => a.type === m.type && aid !== l.props?.[m.prop]);
  const compId = S.compId.peek();
  // a file from the disk, brought in then put in the clip's place: its cuts, effects and length kept (plan N14)
  const fromFile = () => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = `${m.type}/*`;
    input.onchange = async () => {
      if (!input.files?.length) return;
      const { importFiles } = await import('./LeftPanel.tsx');
      const [aid] = await importFiles(input.files);
      if (aid && S.doc.peek().assets[aid]?.type === m.type) commit(t('panel.replaceMedia'), replaceMediaOps(S.doc.peek(), compId, id, aid));
    };
    input.click();
  };
  openMenu(at, [
    { label: t('mediaUse.fromFile'), icon: 'folder', onClick: fromFile },
    ...list.map(([aid, a]): MenuItem => ({ label: a.name ?? aid, icon: m.type === 'audio' ? 'audio' : m.type === 'video' ? 'film' : 'image', onClick: () => commit(t('panel.replaceMedia'), replaceMediaOps(S.doc.peek(), compId, id, aid)) })),
  ]);
}

/** the ways to align, space and size, with their keys (plan K4) */
export const ALIGN_WAYS: { how: Align; label: () => string; icon: 'alignLeft' | 'alignCenter' | 'alignRight' | 'alignTop' | 'alignMiddle' | 'alignBottom'; key: string }[] = [
  { how: 'left', label: () => t('panel.alignLeft'), icon: 'alignLeft', key: 'A' },
  { how: 'hcenter', label: () => t('panel.alignHCenter'), icon: 'alignCenter', key: 'H' },
  { how: 'right', label: () => t('panel.alignRight'), icon: 'alignRight', key: 'D' },
  { how: 'top', label: () => t('panel.alignTop'), icon: 'alignTop', key: 'W' },
  { how: 'vcenter', label: () => t('panel.alignVCenter'), icon: 'alignMiddle', key: 'V' },
  { how: 'bottom', label: () => t('panel.alignBottom'), icon: 'alignBottom', key: 'S' },
];

/** what the alignment lines up on, by name */
export const alignToLabel = (to: AlignTo) => ({ selection: t('panel.alignToSelection'), frame: t('panel.alignToFrame'), safe: t('panel.alignToSafe'), key: t('panel.alignToKey') }[to]);

/** the ways to align, space and size, and what to line up on, as a menu */
export function alignMenu(at: { clientX: number; clientY: number }) {
  openMenu(at, [
    ...ALIGN_WAYS.map((w) => ({ label: w.label(), icon: w.icon, hint: `Alt+${w.key}`, onClick: () => alignSelection(w.how) })),
    'sep',
    { label: t('panel.distributeH'), icon: 'distributeH' as const, onClick: () => distributeSelection('x') },
    { label: t('panel.distributeV'), icon: 'distributeV' as const, onClick: () => distributeSelection('y') },
    { label: t('panel.sameWidth'), icon: 'sameWidth' as const, onClick: () => sameSizeSelection('w') },
    { label: t('panel.sameHeight'), icon: 'sameHeight' as const, onClick: () => sameSizeSelection('h') },
    'sep',
    ...(['selection', 'frame', 'safe', 'key'] as const).map((to) => ({ label: `${S.alignTo.peek() === to ? '✓ ' : ''}${t('panel.alignTo', { what: alignToLabel(to) })}`, onClick: () => { S.alignTo.value = to; } })),
  ] as MenuItem[]);
}

/** a text's letters as shapes (plan I7): one per letter in a group, or one path; a text with no font file says so */
export function toPathsMenu(at: { clientX: number; clientY: number }, id: string) {
  const run = async (mode: PathsMode, label: string) => {
    const doc = S.doc.peek(), compId = S.compId.peek();
    const t0 = S.time.peek(), fps = doc.compositions[compId].fps;
    // the text measured as the preview measures it, in its own font
    const host = preview.renderer?.hostFactory({ t: t0, frame: Math.round(t0 * fps) })(id);
    const r = await textToPathsOps(doc, compId, id, t0, S.registry.peek(), mode, (asset) => fontBytes(doc, S.docUrl.peek(), asset), host);
    if ('error' in r) { toast(r.error === 'font' ? t('panel.toPathsNoFont') : r.error === 'unreadable' ? t('panel.toPathsUnreadable') : t('panel.toPathsEmpty')); return; }
    if (S.doc.peek() !== doc) return;
    commit(label, r.ops);
    select([r.select]);
    if (r.note) toast(t('panel.toPathsDefaultStyle'));
  };
  openMenu(at, [
    { label: t('panel.toPathsLetters'), onClick: () => { void run('letters', t('panel.toPaths')); } },
    { label: t('panel.toPathsOne'), onClick: () => { void run('one', t('panel.toPaths')); } },
  ]);
}

/** the layer shown in the layer list: the groups above it opened, the list's tab chosen, its row scrolled to */
export function revealInList(id: string, showList: () => void) {
  const c = comp.peek(), open = new Set(S.collapsed.peek());
  for (let p = parentOf(c, id); p; p = parentOf(c, p)) open.delete(p);
  S.collapsed.value = open;
  showList();
  if (typeof matchMedia !== 'undefined' && matchMedia('(max-width: 760px)').matches) S.mobileTab.value = 'layers';
  select([id]);
  requestAnimationFrame(() => document.querySelector(`[data-layer="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' }));
}

/** whether there is something to paste */
export const canPaste = () => !!clipboard.value;

export type { MenuItem };
