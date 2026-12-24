// The layer menu's actions at work (plan C23): the same menu on the picture, in the layer list and
// on a clip of the timeline, its shortcuts shown at the right. The operations are layer-ops.ts and
// the timeline's editing commands (copy, paste); this runs them on the open project.

import { Evaluator, parentOf, presetOfLayer, propPath, type Vec2 } from '@tramme/core';
import { comp, commit, S, select, toast } from '../state.ts';
import { editAtOps as editAt, layerName, topLayers } from '../model.ts';
import { t } from '../i18n/index.ts';
import { assetData } from '../preview.ts';
import { installed, installFile } from '../installed.ts';
import { alignMoves, deltaIn, type Align } from '../move-many.ts';
import { arrangeOps, groupOps, lockOps, mediaPropOf, replaceMediaOps, resetTransformOps, ungroupOps, type Arrange } from '../layer-ops.ts';
import { clipboard, runEdit } from './timeline/edit-keys.ts';
import { geometry, worldBox } from './geometry.ts';
import { openMenu, type MenuItem } from './controls.tsx';

const selection = () => { const c = comp.peek(); return S.selection.peek().filter((id) => c.layers[id]); };

export const copyLayers = () => runEdit('copy');
export const pasteLayers = () => runEdit('paste');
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

export function arrange(how: Arrange) {
  const ops = arrangeOps(S.doc.peek(), S.compId.peek(), selection(), how);
  const label = { forward: t('panel.bringForward'), backward: t('panel.sendBackward'), front: t('panel.bringToFront'), back: t('panel.sendToBack') }[how];
  if (ops.length) commit(label, ops);
}

export function resetTransform() { const ops = resetTransformOps(S.doc.peek(), S.compId.peek(), selection()); if (ops.length) commit(t('panel.resetTransform'), ops); }

/** the selection aligned: one layer to the frame, several to the box around them, each moved in its parent's space, keyed at the playhead when its position is */
export function alignSelection(how: Align) {
  const doc = S.doc.peek(), compId = S.compId.peek(), c = doc.compositions[compId], now = S.time.peek();
  const ev = new Evaluator(doc, S.registry.peek(), { data: assetData });
  const layerAt = (id: string) => ev.layerAt(id, now, compId);
  const items = topLayers(c, selection()).filter((id) => !c.layers[id].locked).map((id) => ({ id, g: geometry(layerAt, c, id, now), box: worldBox(layerAt, c, id, now) }))
    .filter((x): x is { id: string; g: NonNullable<ReturnType<typeof geometry>>; box: NonNullable<ReturnType<typeof worldBox>> } => !!x.g && !!x.box);
  if (!items.length) return;
  const moves = alignMoves(items.map((x) => x.box), how, c);
  const ops = items.flatMap(({ id, g }, i) => {
    const p = g.parent, [dx, dy] = deltaIn([p.a, p.b, p.c, p.d, p.e, p.f], moves[i]), pos = g.layer.transform.position as Vec2;
    if (!dx && !dy) return [];
    return editAt(doc, propPath(compId, id, 'transform.position'), [Math.round((pos[0] + dx) * 10) / 10, Math.round((pos[1] + dy) * 10) / 10], now, c.fps);
  });
  if (ops.length) commit(t('panel.align'), ops);
}

/** the media of the project of the layer's kind, to show in its place */
export function replaceMediaMenu(at: { clientX: number; clientY: number }, id: string) {
  const doc = S.doc.peek(), l = comp.peek().layers[id], m = l && mediaPropOf(l);
  if (!m) return;
  const list = Object.entries(doc.assets).filter(([aid, a]) => a.type === m.type && aid !== l.props?.[m.prop]);
  if (!list.length) { toast(t('panel.noOtherMedia')); return; }
  openMenu(at, list.map(([aid, a]) => ({ label: a.name ?? aid, icon: m.type === 'audio' ? 'audio' : m.type === 'video' ? 'film' : 'image', onClick: () => commit(t('panel.replaceMedia'), replaceMediaOps(S.doc.peek(), S.compId.peek(), id, aid)) })));
}

/** the six ways to align, as a menu */
export function alignMenu(at: { clientX: number; clientY: number }) {
  const ways: [Align, string, string][] = [['left', t('panel.alignLeft'), 'alignLeft'], ['hcenter', t('panel.alignHCenter'), 'alignCenter'], ['right', t('panel.alignRight'), 'alignRight'], ['top', t('panel.alignTop'), 'alignTop'], ['vcenter', t('panel.alignVCenter'), 'alignMiddle'], ['bottom', t('panel.alignBottom'), 'alignBottom']];
  openMenu(at, ways.map(([how, label]) => ({ label, onClick: () => alignSelection(how) })));
}

/**
 * A layer kept as a preset of the add menu of every project (installed as a small plugin), its
 * numbers in shares of the composition so it fits any film. A layer that shows a file of this
 * project, or holds others, cannot travel: said so.
 */
export async function saveAsPreset(id: string) {
  const c = comp.peek(), l = c.layers[id], reg = S.registry.peek();
  if (!l) return;
  const node = reg.hasNode(l.type) ? reg.node(l.type) : null;
  const usesFile = Object.entries(node?.props ?? {}).some(([k, d]) => d.type === 'asset' && typeof l.props?.[k] === 'string');
  if (usesFile || l.children?.length) { toast(t('panel.presetNeedsOneLayer'), 'error', 8000); return; }
  const title = layerName(id, l), slug = title.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'layer';
  const taken = new Set(installed.peek().map((p) => p.file));
  let file = `preset-${slug}.js`, n = 2;
  while (taken.has(file)) file = `preset-${slug}-${n++}.js`;
  const preset = { ...presetOfLayer(l, c, reg, `my-${file.slice(7, -3)}`, title), category: t('panel.myPresets') };
  const code = `// ${title}: a layer kept as a preset of the add menu (Tramme).\nexport const meta = ${JSON.stringify({ name: title, version: '1.0.0', api: 1, description: t('panel.presetFrom', { name: title }) })};\nexport const presets = [${JSON.stringify(preset)}];\n`;
  try {
    await installFile(file, code);
    toast(t('panel.presetSaved', { name: title }), 'info', 8000);
  } catch (e) { toast((e as Error).message, 'error'); }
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
