// Left column: the layer tree, the assets and the design tokens.

import { FillPanel } from './FillPanel.tsx';
import { isSubtitleFile, SUBTITLE_EXTENSIONS } from '@tramme/interop';
import { attachSubtitles } from '../subtitles-import.ts';
import { openMusicFit } from './MusicFit.tsx';
import { hasShy, LAYER_FILTERS, layersFieldOps, passes, withoutShy, type LayerFilter } from '../tidy.ts';
import { qualityChecksOf } from '../isolated-checks.ts';
import { LABEL_COLOURS, LABEL_COLOUR_NAMES } from '../label-colours.ts';
import { openLayerNote } from './LayerNote.tsx';
import { makeUniqueOps, swapCompOps, swappableComps, timeCurveOps, type TimeChange } from '../nesting.ts';
import { innerAt, openInPlace } from './InPlace.tsx';
import { signal } from '@preact/signals';
import { Fragment } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { canLink, linkLayersOps } from '../link-layers.ts';
import { canDrawByHand, drawByHandOps } from '../hand-drawn.ts';
import { applyCombineOps, canCombine, combineOps } from '../shape-ops.ts';
import { basicShapes, canMorph, morphOps, morphTargets, type MorphTarget } from '../shape-morph.ts';
import { canPutInShape, putInShapeOps } from '../put-in-shape.ts';
import { canRepeat, repeatOps } from '../repeater.ts';
import { addLayer, applyOps, presetLayerOf, isLocked, layerActive, moveLayer, pointer, propKind, removeLayer, staticValue, type Asset, type KeyframedProp, type Prop, type StaticProp, type Vec2, type TrammeDoc, type Layer, type NodeType, type Op, type PresetType, type ToolContext , embeddable, fontNames } from '@tramme/core';
import { clickSelect, comp, commit, foldAll, S, select, toggleFold, viewDoc, toast, uiTime } from '../state.ts';
import { duplicateOps, fitCompOps, fitOnAdd, flatTree, freshId, insertOps, layerName, mediaLayer, newLayer, shiftProp, parentOf, SOUND_GROUP, soundGroupOf, subtree, topLayers, commonStem, folderOf, imagesIn, wholeFile } from '../model.ts';
import { ColorField, longPress, menuMatches, openMenu, phoneLayout, Seg, Swatch, useFit, TextInput, resolveColor, type MenuEntry, type MenuItem } from './controls.tsx';
import { Icon, kindColor, kindIcon } from './icons.tsx';
import { ASSET_MIME, chosenAsset, COMP_MIME, sourceOpen } from './timeline/assets-drag.ts';
import { newSequenceFromAsset } from './timeline/place.ts';
import { fillerCuts } from './FillerCuts.tsx';
import { MediaBar, naming, useSpoken } from './MediaBar.tsx';
import { relinkFiles } from '../relink-run.ts';
import { assetUses } from '../media-use.ts';
import { STARTER_KINDS, STARTERS, starterFiles, type Starter } from '../scene-starters.ts';
import { isPanel, soundFromOps, swapPanelsOps } from '../split-panels.ts';
import { gatherProject, reloadMedia } from '../media-use-run.ts';
import { clipFromRange } from '../subclips.ts';
import { binsOf, filterAssets, removeTagOps, setBinOps, type AssetFilter } from '../bins.ts';
import { assetData, preview } from '../preview.ts';
import { mediaDuration } from '../perception.ts';
import { acceptOf, AUDIO_ELSEWHERE, extensionOf, formatOf, manifestOf, PICTURES_CONVERTED, PICTURES_ELSEWHERE, VIDEO_ELSEWHERE } from '@tramme/project';
import { copiesIn } from '../installed.ts';
import { packBySrc, packContext, packFilesFor, packIdOf, packUpdates, shippedPacks, type PackEntry, type PackUpdate } from '../packs.ts';
import { stackOps } from '../presets.ts';
import { api } from '../api.ts';
import { fromLottie } from '@tramme/interop';
import { mediaOf, TranscribeButton, transcribeItem } from './Transcribe.tsx';
import { fileProject, requireFileProject, sameFileProject, safeName, takenPaths, upload, type FileProject } from '../files.ts';
import { assetWithHash, contentHash } from '../hash.ts';
import { kindOf, SOURCES_DIR } from '../sources.ts';
import { askTables, hostOf, importTrack, refreshLiveTable, tableLinkAsked } from '../table-import.ts';
import { openDataGrid } from '../data-grid.ts';
import { droppedOf, openSceneZips, pickedOf, sceneFoldersOf, writeSceneFolders, type Picked } from '../importer.ts';
import { bumpScene } from '../webscene-preview.ts';
import { m, t, tr } from '../i18n/index.ts';
import { listCommands } from '../ai/commands.ts';
import { projectAssetUrl } from '../project-asset-url.ts';
import { runCommand } from '../ai/conversation.ts';
import { animatedPicture, checkMedia, knownName } from '../file-checks.ts';
import { similarLayers } from '../select-picture.ts';
import { followPathOps, positionKeys } from '../motion-path.ts';
import { commandItem } from './command-actions.ts';
import { cascadeTargets } from './CascadeDialog.tsx';
import { copyAnimationOps, keyClipboard } from '../key-ops.ts';
import { animatedProps } from '../model.ts';
import { copiedPosition } from '../measure.ts';
import { alignMenu, arrange, canPaste, copyLayers, cutLayers, flipSelection, groupSelection, pasteAttributes, pasteInPlace, pasteLayers, replaceMediaMenu, resetTransform, refuseLocked, renameSeries, revealInList, toggleHide, toggleIsolate, toggleLock, toPathsMenu, unlockAll, ungroupSelection } from './layer-actions.ts';
import { lockOps, mediaPropOf } from '../layer-ops.ts';
import { openShelfTab, ShelfPanel, type ShelfTab } from './Shelf.tsx';
import { animateMenu } from './AnimationSection.tsx';
import { savingPreset } from './SavePreset.tsx';
import { correctingCaptions } from './CaptionsEditor.tsx';
import { TextsPanel } from './TextsPanel.tsx';

export const tab = signal<'fill' | 'layers' | 'assets' | 'tokens' | 'library' | 'texts'>('layers');

/** the Library shown, on one of its tabs (the panel's tab, or the phone's Effects tab where the panel is not) */
export function showLibrary(at?: ShelfTab) {
  tab.value = 'library';
  if (matchMedia('(max-width: 760px)').matches) S.mobileTab.value = 'effects';
  if (at) openShelfTab(at);
}

// ── new layers ───────────────────────────────────────────────
// newLayer and mediaLayer live in model.ts (tested without the interface)

/** a preset as a layer of the open composition: centred when it has no position, its shares of the composition in pixels (plan C19) */
function presetLayer(p: PresetType): Layer {
  const doc = S.doc.peek(), compId = S.compId.peek(), c = doc.compositions[compId], reg = S.registry.peek();
  const layer = { ...presetLayerOf(p, c, reg), name: tr(p.title ?? p.name) } as Layer;
  // its colours, theme and sizes made to fit this composition, as a layer from the menu (plan C7)
  // (a relative preset's sizes are the composition's already: not scaled a second time)
  if (reg.hasNode(layer.type)) { const node = reg.node(layer.type); layer.props = fitOnAdd(doc, compId, p.relative ? { ...node, sized: undefined } : node, { ...(layer.props ?? {}) }); }
  return layer;
}

/** an effect-stack preset: its effects pushed onto every selected layer at once */
function applyStack(p: PresetType) {
  const out = stackOps(S.doc.peek(), S.compId.peek(), S.selection.peek(), S.registry.peek(), p);
  if (out === 'needs-selection') { toast(t('panel.stackNeedsSelection')); return; }
  const name = tr(p.title ?? p.name);
  commit(out.onLayers ? t('panel.stackApplied', { name }) : t('panel.stackOnFrame', { name }), out.ops);
  // a finishing effect is found again on the composition, not on a layer: said where
  if (out.onLayers && out.onFrame) toast(t('panel.stackFinishOnFrame', { name }));
}

/** add a layer above the selection (same parent), or at the top of the root; extra: what changes with it, in the same undo step */
export function insertLayer(layer: Layer, base?: string, extra: Op[] = [], first: Op[] = []) {
  const doc = S.doc.peek(), compId = S.compId.peek();
  const { id, ops } = insertOps(doc, compId, S.selection.peek(), S.registry.peek(), layer, base);
  if (commit(t('panel.newLayerName', { name: layer.name ?? id }), [...first, ...ops, ...extra])) select([id]);
}

/** a layer of a node added from the menu: its example (newLayer), and the data files a shipped pack's node reads copied into the project first (plan C6) */
/** a new web scene from one of the starters (plan N17.3): its files written under scenes/, a layer showing it, its settings in the inspector */
export async function addStarterScene(s: Starter) {
  const project = fileProject(), compId = S.compId.peek(), c = comp.peek();
  const taken = await takenPaths();
  let id = s.id;
  for (let n = 2; [...taken].some((p) => p.startsWith(`scenes/${id}/`)); n++) id = `${s.id}-${n}`;
  const duration = Math.max(1, Math.min(c.duration, 4));
  for (const f of starterFiles(s, c.width, c.height, duration)) {
    const type = f.path.endsWith('.json') ? 'application/json' : 'text/html';
    await api.write(project.id, `scenes/${id}/${f.path}`, new Blob([f.content], { type }), { type });
  }
  requireFileProject(project);
  const layer = newLayer(S.doc.peek(), compId, S.registry.peek().node('webscene'));
  insertLayer({ ...layer, name: s.title(), props: { ...layer.props, folder: `scenes/${id}`, fps: c.fps, size: [c.width, c.height], parameters: s.parameters } });
}

/** the starters of a web scene, by way of drawing, in a menu */
export function sceneStarterMenu(at: { clientX: number; clientY: number }) {
  openMenu(at, STARTER_KINDS.flatMap(([kind, label]): MenuItem[] => [{ section: label() }, ...STARTERS.filter((s) => s.kind === kind).map((s): MenuItem => ({ label: s.title(), icon: 'code', onClick: () => { void addStarterScene(s).catch((e) => toast((e as Error).message, 'error')); } }))]));
}

export async function addNodeLayer(n: NodeType) {
  // a web scene starts from one of its starters, never empty (plan N17.3)
  if (n.type === 'webscene' && S.project.peek()?.id) { sceneStarterMenu({ clientX: Math.round(innerWidth / 2), clientY: Math.round(innerHeight / 3) }); return; }
  const doc = S.doc.peek(), layer = newLayer(doc, S.compId.peek(), n);
  const projectId = S.project.peek()?.id;
  if (!projectId || !Object.values(n.props).some((d) => d.packFile)) { insertLayer(layer); return; }
  try {
    const { props, ops } = await packFilesFor(doc, n, await shippedPacks(), (pack, file) => packContext(pack, {} as ToolContext).packFile!(file),
      async (path, text) => { await api.write(projectId, path, new Blob([text], { type: 'application/json' }), { type: 'application/json' }); return path; });
    insertLayer({ ...layer, props: { ...layer.props, ...props } }, undefined, [], ops);
  } catch (e) {
    toast(t('panel.packFileFailed', { error: (e as Error).message }));
    insertLayer(layer);
  }
}

/**
 * A layer of an asset of the project. A video plays whole: its layer is as
 * long as its file, and the composition lengthens to hold it (one undo step).
 * `at`: where its middle goes on the picture (a file dropped there, plan C16).
 */
export async function layerFromAsset(id: string, a: Asset, at?: Vec2) {
  const project = fileProject(), compId = S.compId.peek();
  const built = await assetLayer(id, a);
  if (!sameFileProject(project) || S.compId.peek() !== compId) { toast(t('common.projectChangedDuringFile'), 'error'); return; }
  if (!built) return;
  const layer = at && built.layer.transform ? { ...built.layer, transform: { ...built.layer.transform, position: at } } : built.layer;
  insertLayer(layer, id, built.ops);
}

/** the layer an asset becomes, and what must change with it (a video's composition lengthened to hold it); null for an asset that is no layer */
export async function assetLayer(id: string, a: Asset): Promise<{ layer: Layer; ops: Op[] } | null> {
  const project = fileProject(), doc = S.doc.peek(), compId = S.compId.peek(), reg = S.registry.peek();
  // a sub-clip plays its media from the start of its range, as long as the range: nothing to read in the file
  if (a.of !== undefined && a.range && (a.type === 'video' || a.type === 'audio')) {
    const l = a.type === 'video' ? mediaLayer(doc.compositions[compId], 'video', a.of, { name: a.name || id }) : newLayer(doc, compId, reg.node('audio'), { name: a.name || id, props: { audio: a.of } });
    const layer = clipFromRange(l, a.range[0], a.range[1]);
    return { layer, ops: fitCompOps(doc, compId, layer.out!) };
  }
  if (a.type === 'image') return { layer: mediaLayer(doc.compositions[compId], 'image', id, { name: a.name || id }), ops: [] };
  if (a.type === 'audio') return { layer: newLayer(doc, compId, reg.node('audio'), { name: a.name || id, props: { audio: id } }), ops: [] };
  if (a.type === 'video') {
    const length = await mediaDuration(projectAssetUrl(a.src, project.docUrl));
    if (!sameFileProject(project) || S.compId.peek() !== compId) return null;
    return wholeFile(doc, compId, mediaLayer(doc.compositions[compId], 'video', id, { name: a.name || id }), length);
  }
  if (a.type === 'model' && reg.hasNode('model.3d')) { const l = newLayer(doc, compId, reg.node('model.3d'), { name: a.name || id }); return { layer: { ...l, props: { ...l.props, source: id } }, ops: [] }; }
  return null;
}

/**
 * A picture or a video of the person's own chosen from their files, brought into the project and laid as a
 * hidden layer, for an effect that reads a picture (a wipe's, a displacement's: plan G10); its id, or null
 */
export async function importPictureLayer({ visible = false }: { visible?: boolean } = {}): Promise<string | null> {
  const file = await new Promise<File | null>((resolve) => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = acceptOf('image', 'video');
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
  if (!file) return null;
  const [asset] = await importFiles([file]);
  const a = asset ? S.doc.peek().assets[asset] : undefined;
  const built = a && (a.type === 'image' || a.type === 'video') ? await assetLayer(asset!, a) : null;
  if (!built) return null;
  const doc = S.doc.peek(), compId = S.compId.peek();
  const { id, ops } = insertOps(doc, compId, [], S.registry.peek(), visible ? built.layer : { ...built.layer, visible: false }, 'picture');
  return commit(t('panel.newLayerName', { name: built.layer.name ?? id }), [...ops, ...built.ops]) ? id : null;
}

/** what can be added to the composition, by section: the layers of the registry and the ready-made ones (the editor's, the plugins') */
export function layerChoices(): { section: string; entries: MenuEntry[] }[] {
  const reg = S.registry.peek();
  const groups = new Map<string, NodeType[]>();
  for (const n of reg.listNodes()) { if (!groups.has(n.category)) groups.set(n.category, []); groups.get(n.category)!.push(n); }
  // one section per name: a category of layers and one of ready-made layers that share a name (Print) are one
  const sections = new Map<string, MenuEntry[]>();
  const into = (cat: string, entry: MenuEntry) => { const name = t(cat); if (!sections.has(name)) sections.set(name, []); sections.get(name)!.push(entry); };
  for (const [cat, nodes] of groups) for (const n of nodes) into(cat, { label: t(n.title), icon: kindIcon(n.type), onClick: () => { void addNodeLayer(n); } });
  // ready-made layers: the editor's and the project's plugins'
  const presets = reg.listPresets().filter(({ preset }) => (preset.layer ? reg.hasNode(preset.layer.type) : !!preset.effects?.length));
  for (const { preset } of presets) {
    const cat = preset.category ?? m('panel.presets'), label = tr(preset.title ?? preset.name);
    // a ready-made layer named as the layer it is made of (Bar chart) says what it holds
    const detail = preset.description && sections.get(t(cat))?.some((e) => e.label === label) ? tr(preset.description) : undefined;
    into(cat, preset.effects
      ? { label, detail, icon: 'effects' as const, onClick: () => applyStack(preset) }
      : { label, detail, icon: kindIcon(preset.layer!.type), onClick: () => insertLayer(presetLayer(preset), preset.name) });
  }
  return [...sections].map(([section, entries]) => ({ section, entries }));
}

/**
 * An empty film says what to do first (plan S6.1): a text, a shape, a picture or a video of one's own, or the whole list
 * of what can be added. The layers' panel and the simple view show it.
 */
export function EmptyFilm() {
  const add = (type: string) => { const reg = S.registry.peek(); if (reg.hasNode(type)) void addNodeLayer(reg.node(type)); };
  return (
    <div class="empty empty-film" data-empty-film>
      <Icon name="layers" />
      <span>{t('panel.noLayersYet')}</span>
      <div class="empty-film-actions">
        <button class="btn sm" data-add="text" onClick={() => add('text')}><Icon name="text" />{t('panel.addText')}</button>
        <button class="btn sm" data-add="shape" onClick={() => add('shape.rect')}><Icon name="rect" />{t('panel.addShape')}</button>
        <button class="btn sm" data-add="media" onClick={() => void importPictureLayer({ visible: true })}><Icon name="image" />{t('panel.addMedia')}</button>
        <button class="btn sm ghost" onClick={(e) => addLayerMenu(e)}><Icon name="plus" />{t('panel.addMore')}</button>
      </div>
    </div>
  );
}

/** adding a layer: a menu at the pointer on a computer; on a phone, the Effects tab (a floating list of sixty entries is a computer's gesture) */
export function addLayerMenu(e: MouseEvent | DOMRect) {
  if (phoneLayout()) { S.mobileTab.value = 'effects'; return; }
  openMenu(e as MouseEvent, layerChoices().flatMap(({ section, entries }): MenuItem[] => [{ section }, ...entries]));
}

export function deleteSelection() {
  const doc = S.doc.peek(), compId = S.compId.peek(), c = doc.compositions[compId];
  const sel = S.selection.peek().filter((id) => c.layers[id]);
  if (!sel.length) return;
  // a layer inside another selected one goes with its parent
  const roots = topLayers(c, sel);
  // a clip of a locked track (or linked to one) is not removed, by any key
  if (refuseLocked(roots)) return;
  const ops: Op[] = [];
  let cur = doc;
  for (const id of roots) {
    const o = removeLayer(cur, compId, id);
    ops.push(...o);
    cur = applyOps(cur, o).doc;
  }
  if (commit(roots.length > 1 ? t('panel.deleteNLayers', { n: roots.length }) : t('panel.deleteName', { name: layerName(roots[0], c.layers[roots[0]]) }), ops)) select([]);
}

/** the whole selection copied in one step, the copies selected (plan C12; duplicateOps) */
export function duplicateSelection() {
  const doc = S.doc.peek(), compId = S.compId.peek();
  const ids = S.selection.peek().filter((id) => doc.compositions[compId].layers[id]);
  if (!ids.length) return;
  const { ops, copies } = duplicateOps(doc, compId, ids, S.registry.peek(), (name) => t('panel.nameCopy', { name }));
  if (commit(t('common.duplicate'), ops)) select(copies);
}

/** the sounds at the root of the stack go into the Sound group, made at the bottom when there is none */
export function groupSounds() {
  const doc = S.doc.peek(), compId = S.compId.peek(), c = doc.compositions[compId];
  const loose = c.order.filter((id) => c.layers[id]?.type === 'audio');
  if (!loose.length) return;
  const ops: Op[] = [];
  let cur = doc, group = soundGroupOf(c);
  if (!group) {
    group = freshId(c.layers, 'sound');
    const o = addLayer(cur, compId, group, { type: 'group', name: SOUND_GROUP, children: [] }, { index: 0 });
    ops.push(...o); cur = applyOps(cur, o).doc;
  }
  for (const id of loose) { const o = moveLayer(cur, compId, id, { parent: group }); ops.push(...o); cur = applyOps(cur, o).doc; }
  if (commit(t('panel.groupSoundsN', { n: loose.length }), ops)) S.collapsed.value = new Set([...S.collapsed.peek(), group]);
}

/** move the selected layers (same parent) into a new composition, replaced by one comp layer */
export function precompose() {
  const doc = S.doc.peek(), compId = S.compId.peek(), c = doc.compositions[compId];
  const sel = S.selection.peek().filter((id) => c.layers[id]);
  if (!sel.length) return;
  const parent = parentOf(c, sel[0]) ?? undefined;
  if (sel.some((id) => (parentOf(c, id) ?? undefined) !== parent)) { toast(t('panel.precomposeChooseLayersFrom'), 'error'); return; }
  const container = parent ? c.layers[parent].children! : c.order;
  const ordered = container.filter((id) => sel.includes(id));
  const moved = new Set(ordered.flatMap((id) => subtree(c, id)));
  const newId = freshId(doc.compositions, 'precomp');
  const layers: Record<string, Layer> = {};
  for (const id of moved) {
    const l = structuredClone(c.layers[id]);
    if (l.clip && !moved.has(l.clip)) delete l.clip;
    layers[id] = l;
  }
  const ops: Op[] = [{ op: 'add', path: pointer('compositions', newId), value: { name: t('panel.precompN', { n: Object.keys(doc.compositions).length }), width: c.width, height: c.height, fps: c.fps, duration: c.duration, background: null, layers, order: ordered } }];
  let cur = applyOps(doc, ops).doc;
  for (const id of ordered) { const o = removeLayer(cur, compId, id); ops.push(...o); cur = applyOps(cur, o).doc; }
  const at = Math.min(...ordered.map((id) => container.indexOf(id)));
  const layerId = freshId(cur.compositions[compId].layers, 'precomp');
  ops.push(...addLayer(cur, compId, layerId, { type: 'comp', name: t('panel.precompN', { n: Object.keys(doc.compositions).length }), transform: { position: [c.width / 2, c.height / 2] }, props: { comp: newId } }, { parent, index: at }));
  if (commit(t('panel.precompose'), ops)) select([layerId]);
}

const shiftProps = <T extends Record<string, Prop> | undefined>(o: T, dt: number): T => (o && Object.fromEntries(Object.entries(o).map(([k, v]) => [k, shiftProp(v, dt)])) as T);

/**
 * The reverse of precompose: the selected comp layer becomes a group holding
 * the layers of its composition, in place and on the same frame (the group
 * takes the layer's transform, its anchor moved by half the composition, as
 * a composition is drawn centred on its layer). Its time must run as the
 * parent's (no speed, loop or override); the composition is removed when no
 * other layer shows it. Expressions are kept as they are.
 */
export function decompose() {
  const doc = S.doc.peek(), compId = S.compId.peek(), c = doc.compositions[compId];
  const id = S.selection.peek()[0], l = c.layers[id];
  const innerId = l?.type === 'comp' && typeof l.props?.comp === 'string' ? l.props.comp as string : null;
  const inner = innerId ? doc.compositions[innerId] : null;
  if (!l || !innerId || !inner) return;
  const p = l.props ?? {}, start = p.start ?? 0, anchor = l.transform?.anchor;
  if ((p.remap ?? null) !== null || (p.loop ?? false) !== false || (p.speed ?? 1) !== 1 || typeof start !== 'number') { toast(t('panel.decomposeTimed'), 'error'); return; }
  if (anchor !== undefined && (propKind(anchor) === 'expression' || propKind(anchor) === 'link')) { toast(t('panel.decomposeAnchor'), 'error'); return; }
  // the composition's time 0 falls at the layer's in point, less its start
  const dt = (l.in ?? 0) - start;
  const plus = (v: unknown): Vec2 => { const [x, y] = (v as Vec2 | undefined) ?? [0, 0]; return [x + inner.width / 2, y + inner.height / 2]; };
  const moved = anchor === undefined ? plus(undefined)
    : propKind(anchor) === 'keyframes' ? { ...(anchor as KeyframedProp<Vec2>), $k: (anchor as KeyframedProp<Vec2>).$k.map((k) => ({ ...k, v: plus(k.v) })) }
    : staticValue(anchor) !== anchor ? { ...(anchor as StaticProp<Vec2>), $v: plus(staticValue(anchor)) } : plus(anchor);
  // the ids of the composition, kept unless the parent already has them
  const taken: Record<string, unknown> = { ...c.layers }, ids = new Map<string, string>();
  for (const lid of Object.keys(inner.layers)) { const nid = freshId(taken, lid); taken[nid] = 1; ids.set(lid, nid); }
  const ops: Op[] = [];
  for (const [lid, nid] of ids) {
    const x = structuredClone(inner.layers[lid]);
    if (x.children) x.children = x.children.map((ch) => ids.get(ch)!);
    if (x.clip) x.clip = ids.get(x.clip);
    if (dt) {
      x.in = Math.max(0, (x.in ?? 0) + dt);
      x.out = (x.out ?? inner.duration) + dt;
      x.transform = shiftProps(x.transform as Record<string, Prop> | undefined, dt) as Layer['transform'];
      x.props = shiftProps(x.props, dt);
      x.effects = x.effects?.map((e) => ({ ...e, props: shiftProps(e.props, dt) }));
    }
    ops.push({ op: 'add', path: pointer('compositions', compId, 'layers', nid), value: x });
  }
  const group: Layer = { ...structuredClone(l), type: 'group', transform: { ...l.transform, anchor: moved as Prop<Vec2> }, children: inner.order.map((o) => ids.get(o)!) };
  // blended as one, as the composition was: its opacity and blend apply to the whole
  group.props = { isolate: true };
  ops.push({ op: 'replace', path: pointer('compositions', compId, 'layers', id), value: group });
  const shown = Object.entries(doc.compositions).some(([cid, k]) => Object.entries(k.layers).some(([lid, x]) => (cid !== compId || lid !== id) && x.type === 'comp' && x.props?.comp === innerId));
  if (!shown && innerId !== doc.root) ops.push({ op: 'remove', path: pointer('compositions', innerId) });
  if (commit(t('panel.decompose'), ops)) select([id]);
}

/** the compositions from the main one down to this one, through the comp layers that show them */
function trailTo(doc: TrammeDoc, target: string): string[] {
  const seen = new Set<string>();
  const walk = (cid: string): string[] | null => {
    if (cid === target) return [cid];
    if (seen.has(cid)) return null;
    seen.add(cid);
    for (const l of Object.values(doc.compositions[cid]?.layers ?? {})) {
      const next = l.type === 'comp' && typeof l.props?.comp === 'string' ? l.props.comp as string : null;
      const rest = next && walk(next);
      if (rest) return [cid, ...rest];
    }
    return null;
  };
  return walk(doc.root) ?? [doc.root, target];
}

/** where the open composition sits: each step above goes back up to it */
function CompTrail() {
  const doc = viewDoc.value, id = S.compId.value;
  if (!id || id === doc.root || !doc.compositions[id]) return null;
  const trail = trailTo(doc, id);
  return (
    <nav class="comp-trail" aria-label={t('panel.compositionPath')}>
      {trail.map((cid, i) => (i < trail.length - 1
        ? <Fragment key={cid}><button title={t('panel.backToName', { name: doc.compositions[cid].name })} onClick={() => { S.compId.value = cid; select([]); }}>{doc.compositions[cid].name}</button><Icon name="chevron" size={10} /></Fragment>
        : <span key={cid} class="here">{doc.compositions[cid].name}</span>))}
    </nav>
  );
}

/** the operations between shapes (plan J4), with their names */
const SHAPE_OP_NAMES = [['union', m('panel.opUnion')], ['subtract', m('panel.opSubtract')], ['intersect', m('panel.opIntersect')], ['exclude', m('panel.opExclude')], ['divide', m('panel.opDivide')]] as const;
/** the two ways of joining two layers (plan J1.3): the layer made, the menu's words, the new layer's name */
const LINKS = [['shape.arrow', m('panel.linkArrow'), m('panel.linkArrowName')], ['shape.line', m('panel.linkLine'), m('panel.linkLineName')]] as const;

/**
 * The menu of a layer, the same on the picture, in the layer list and on its clip in the timeline
 * (plan C23): `before` first (what only that place offers), rename when the place can rename in
 * line; the shortcuts shown at the right.
 */
export function openLayerMenu(e: MouseEvent | { clientX: number; clientY: number }, id: string, opts: { rename?: () => void; before?: MenuItem[]; inList?: boolean } = {}) {
  if ('preventDefault' in e) e.preventDefault();
  const c = comp.peek(), l = c.layers[id];
  if (!l) return;
  if (!S.selection.peek().includes(id)) select([id]);
  const at = { clientX: e.clientX, clientY: e.clientY };
  const lp = pointer('compositions', S.compId.peek(), 'layers', id);
  const media = mediaOf(l), sel = S.selection.peek(), locked = sel.every((x) => c.layers[x]?.locked);
  openMenu(e, [
    ...(opts.before?.length ? [...opts.before, 'sep' as const] : []),
    ...(opts.rename ? [{ label: t('common.rename'), icon: 'text' as const, onClick: opts.rename }] : []),
    // the commands of the table (plan K18): the same name, key and condition in every menu and in the search
    ...['cut', 'copy', 'paste', 'pasteInPlace', 'pasteAttributes', 'duplicate', 'copyPosition'].map((x) => commandItem(x)),
    ...(copiedPosition.value ? [commandItem('pastePosition')] : []),
    'sep',
    commandItem('group'),
    ...(l.type === 'group' ? [commandItem('ungroup')] : []),
    // any layer repeated (plan J5)
    ...(sel.length === 1 && canRepeat(S.doc.peek(), S.compId.peek(), id) ? [{ label: t('panel.repeat'), icon: 'grid' as const, onClick: () => {
      const made = repeatOps(S.doc.peek(), S.registry.peek(), S.compId.peek(), id);
      if (made && commit(t('panel.repeat'), made.ops)) select([made.instance]);
    } }] : []),
    // shapes combined, live; a combination applied (plan J4)
    ...(canCombine(S.doc.peek(), S.compId.peek(), sel, S.registry.peek()) ? [{ label: t('panel.combineShapes'), icon: 'group' as const, onClick: () => openMenu(at, SHAPE_OP_NAMES.map(([op, label]) => ({ label: t(label), onClick: () => {
      const made = combineOps(S.doc.peek(), S.compId.peek(), sel, op, t(label));
      if (made && commit(t(label), made.ops)) select([made.id]);
    } }))) }] : []),
    ...(l.type === 'shape.boolean' ? [{ label: t('panel.applyShapeOp'), icon: 'path' as const, onClick: () => {
      const made = applyCombineOps(S.doc.peek(), S.compId.peek(), id, S.registry.peek(), S.time.peek(), (k) => `${layerName(id, l)}${k ? ` ${k + 1}` : ''}`);
      if (made && commit(t('panel.applyShapeOp'), made.ops)) select(made.ids);
    } }] : []),
    // a picture or a film seen through a shape (plan J10)
    ...(sel.length === 1 && canPutInShape(S.doc.peek(), S.compId.peek(), id) ? [{ label: t('panel.putInShape'), icon: 'frame' as const, onClick: () => {
      const reg = S.registry.peek();
      openMenu(at, basicShapes(reg).map((type): MenuItem => ({ label: tr(reg.node(type).title), onClick: () => {
        const made = putInShapeOps(S.doc.peek(), S.compId.peek(), id, reg, type, S.time.peek(), { shape: t('panel.shapeOfName', { name: layerName(id, l) }), group: layerName(id, l) });
        if (made && commit(t('panel.putInShape'), made.ops)) select([made.group]);
      } })));
    } }] : []),
    // a music made to last the film (plan M6): three versions to hear, one chosen
    ...(sel.length === 1 && (l.type === 'audio' || l.type === 'video') && l.props?.[l.type] ? [{ label: t('musicFit.menu'), icon: 'audio' as const, onClick: () => openMusicFit(id) }] : []),
    // a logo or a drawing traced into shapes (plan J13): how many colours, then how much detail; the shapes come as a proposal over the picture
    ...(sel.length === 1 && l.type === 'image' && l.props?.image ? [{ label: t('panel.vectorize'), icon: 'bezier' as const, onClick: () => {
      openMenu(at, [2, 3, 4, 6, 8, 12].map((n): MenuItem => ({ label: t('panel.vectorizeColours', { n }), onClick: () => {
        openMenu(at, ([[m('panel.detailSimple'), 0.2], [m('panel.detailMedium'), 0.5], [m('panel.detailFine'), 0.85]] as const).map(([key, detail]): MenuItem => ({ label: t(key), onClick: () => {
          const cmd = listCommands(S.registry.peek()).find((x) => x.name === 'vectorize');
          if (cmd) void runCommand(cmd, { layer: id, colours: n, detail }, t('panel.vectorizeSaid', { name: layerName(id, l), n }));
        } })));
      } })));
    } }] : []),
    // a shape turned into another (plan J8): the basic shapes, then the project's
    ...(sel.length === 1 && canMorph(S.doc.peek(), S.compId.peek(), id, S.registry.peek()) ? [{ label: t('panel.morphInto'), icon: 'curve' as const, onClick: () => {
      const doc = S.doc.peek(), compId = S.compId.peek(), reg = S.registry.peek(), all = morphTargets(doc, compId, id, reg);
      const item = (x: MorphTarget): MenuItem => ({ label: x.kind === 'node' ? tr(x.title) : layerName(x.id, doc.compositions[compId].layers[x.id]), onClick: () => {
        const ops = morphOps(S.doc.peek(), compId, id, reg, S.time.peek(), x);
        if (ops) commit(t('panel.morphInto'), ops);
      } });
      const basics = all.filter((x) => x.kind === 'node'), mine = all.filter((x) => x.kind === 'layer');
      openMenu(at, [{ section: t('panel.morphBasics') }, ...basics.map(item), ...(mine.length ? [{ section: t('panel.morphInProject') }, ...mine.map(item)] : [])]);
    } }] : []),
    // a shape drawn by hand, where the hand-made pack is there (plan J3.3)
    ...(canDrawByHand(S.doc.peek(), S.compId.peek(), id, S.registry.peek()) ? [{ label: t('panel.drawByHand'), icon: 'path' as const, onClick: () => { commit(t('panel.drawByHand'), drawByHandOps(S.doc.peek(), S.compId.peek(), id)); } }] : []),
    // two layers joined, the ends following them (plan J1.3)
    ...(canLink(S.doc.peek(), S.compId.peek(), sel) ? LINKS.map(([type, label, name]) => ({ label: t(label), icon: 'path' as const, onClick: () => {
      const { ops, id: made } = linkLayersOps(S.doc.peek(), S.compId.peek(), sel, type, t(name));
      if (commit(t(label), ops)) select([made]);
    } })) : []),
    commandItem('precompose'),
    ...(l.type === 'text' ? [{ label: t('panel.toPaths'), icon: 'path' as const, onClick: () => toPathsMenu(at, id) }] : []),
    ...(l.type === 'captions' ? [{ label: t('captionsEditor.open'), icon: 'text' as const, onClick: () => { correctingCaptions.value = id; } }] : []),
    ...(l.type === 'comp' && typeof l.props?.comp === 'string' ? [
      { label: t('panel.openComposition'), icon: 'comp' as const, onClick: () => { S.compId.value = l.props!.comp as string; select([]); } },
      { label: t('nesting.openInPlace'), icon: 'comp' as const, detail: t('nesting.openInPlaceHint'), onClick: () => openInPlace(id) },
      // its time bent from the playhead: frozen, slower or faster (plan L12.3)
      { label: t('nesting.time'), icon: 'clock' as const, onClick: () => {
        const change = (label: string, ch: TimeChange) => { const d = S.doc.peek(), cid = S.compId.peek(), at = innerAt(d, cid, id); const ops = timeCurveOps(d, cid, id, S.time.peek(), ch, (x) => at(x) ?? 0); if (ops.length) commit(label, ops); else toast(t('nesting.timeOutside'), 'info', 3000); };
        openMenu(at, [
          { section: t('nesting.fromPlayhead') },
          { label: t('nesting.freeze'), onClick: () => change(t('nesting.freeze'), { kind: 'freeze' }) },
          { label: t('nesting.half'), onClick: () => change(t('nesting.half'), { kind: 'speed', factor: 0.5 }) },
          { label: t('nesting.double'), onClick: () => change(t('nesting.double'), { kind: 'speed', factor: 2 }) },
          ...(l.props?.remap !== undefined ? ['sep' as const, { label: t('nesting.noCurve'), onClick: () => change(t('nesting.noCurve'), { kind: 'none' }) }] : []),
        ]);
      } },
      { label: t('panel.decompose'), icon: 'group' as const, onClick: decompose },
      // the composition made this instance's own, or another one shown instead (plan L12)
      { label: t('nesting.makeUnique'), icon: 'copy' as const, onClick: () => { const r = makeUniqueOps(S.doc.peek(), S.compId.peek(), id, (n) => t('nesting.copyName', { name: n })); if (r) commit(t('nesting.makeUnique'), r.ops); } },
      ...(swappableComps(S.doc.peek(), S.compId.peek(), l.props.comp as string).length ? [{ label: t('nesting.replaceWith'), icon: 'comp' as const, onClick: () => openMenu(at, [
        { section: t('nesting.replaceWith') },
        ...swappableComps(S.doc.peek(), S.compId.peek(), l.props!.comp as string).map((cid) => ({ label: S.doc.peek().compositions[cid].name ?? cid, onClick: () => commit(t('nesting.replaceWith'), swapCompOps(S.doc.peek(), S.compId.peek(), id, cid)) })),
      ]) }] : []),
    ] : []),
    'sep',
    commandItem('hide', { label: l.visible === false ? t('common.show') : t('common.hide'), icon: l.visible === false ? 'eye' : 'eyeOff' }),
    commandItem('lock', { label: locked ? t('panel.unlock') : t('panel.lock') }),
    commandItem('isolate', { label: S.isolate.peek()?.length ? t('panel.isolateOff') : t('panel.isolate') }),
    commandItem('flipH'), commandItem('flipV'),
    ...(Object.values(c.layers).some((x) => x.locked) ? [commandItem('unlockAll')] : []),
    ...['front', 'forward', 'backward', 'back'].map((x) => commandItem(x)),
    ...(l.transform ? [
      { label: t('panel.alignMenu'), icon: 'grid' as const, onClick: () => alignMenu(at) },
      commandItem('resetTransform'),
    ] : []),
    ...(l.type !== 'audio' ? [{ label: t('motion.animate'), icon: 'play' as const, onClick: () => animateMenu(at, id) }] : []),
    // a layer's whole animation copied onto another (plan L4)
    ...(animatedProps(l).length ? [{ label: t('keys.copyAnimation'), icon: 'copy' as const, onClick: () => { keyClipboard.animation = { compId: S.compId.peek(), layer: id }; toast(t('keys.animationCopied'), 'info', 1500); } }] : []),
    ...(keyClipboard.animation && keyClipboard.animation.compId === S.compId.peek() && keyClipboard.animation.layer !== id && c.layers[keyClipboard.animation.layer] ? [{ label: t('keys.pasteAnimation'), icon: 'paste' as const, onClick: () => { const from = keyClipboard.animation!.layer; commit(t('keys.pasteAnimation'), S.selection.peek().filter((x) => x !== from).flatMap((x) => copyAnimationOps(S.doc.peek(), S.compId.peek(), from, x, S.time.peek()))); } }] : []),
    // the chosen layers, a group's children or a text's letters started one after another (plan L3)
    ...(cascadeTargets() ? [commandItem('cascade')] : []),
    // several layers named in series, or put in the order they start (plan L9)
    ...(sel.length > 1 ? [{ ...commandItem('renameSeries'), onClick: () => renameSeries(at) }, commandItem('sortByStart')] : []),
    'sep',
    ...(mediaPropOf(l) ? [{ label: t('panel.replaceMediaMenu'), icon: 'image' as const, onClick: () => replaceMediaMenu(at, id) }] : []),
    // a split screen's panel (plan N15): its sound heard alone, or swapped with another panel
    ...(isPanel(id) && l.type === 'video' ? [{ label: t('split.soundHere'), icon: 'audio' as const, onClick: () => commit(t('split.soundHere'), soundFromOps(S.doc.peek(), S.compId.peek(), id)) }] : []),
    ...(isPanel(id) && Object.keys(c.layers).some((x) => x !== id && isPanel(x)) ? [{ label: t('split.swapWith'), icon: 'shuffle' as const, onClick: () => openMenu(at, Object.keys(c.layers).filter((x) => x !== id && isPanel(x)).map((x): MenuItem => ({ label: layerName(x, c.layers[x]), onClick: () => commit(t('split.swap'), swapPanelsOps(S.doc.peek(), S.compId.peek(), id, x)) }))) }] : []),
    { label: t('panel.saveAsPreset'), icon: 'star', onClick: () => { savingPreset.value = id; } },
    ...(opts.inList ? [] : [{ label: t('panel.revealInList'), icon: 'layers' as const, onClick: () => revealInList(id, () => { tab.value = 'layers'; }) }]),
    // a layer that moves: turned with its path or not (plan K8)
    ...(positionKeys(S.doc.peek(), S.compId.peek(), id) ? [{ label: l.transform?.orient ? t('panel.orientOff') : t('panel.orientOn'), icon: 'loop' as const, onClick: () => commit(l.transform?.orient ? t('panel.orientOff') : t('panel.orientOn'), l.transform ? [l.transform.orient ? { op: 'remove' as const, path: `${lp}/transform/orient` } : { op: 'add' as const, path: `${lp}/transform/orient`, value: true }] : [{ op: 'add' as const, path: `${lp}/transform`, value: { orient: true } }]) }] : []),
    // along a drawn path (plan K8.3): the shape paths beside it
    ...(() => {
      const sibs = (parentOf(c, id) ? c.layers[parentOf(c, id)!].children ?? [] : c.order).filter((x) => x !== id && S.registry.peek().hasNode(c.layers[x]?.type ?? '') && Object.values(S.registry.peek().node(c.layers[x].type).props).some((d) => d.type === 'path'));
      return sibs.length ? [{ label: t('panel.followPath'), icon: 'path' as const, onClick: () => openMenu(at, sibs.map((x) => ({ label: layerName(x, c.layers[x]), onClick: () => commit(t('panel.followPath'), followPathOps(S.doc.peek(), S.compId.peek(), id, x)) }))) }] : [];
    })(),
    { label: t('panel.selectSimilarType'), icon: 'layers' as const, onClick: () => select(similarLayers(S.doc.peek(), S.compId.peek(), id, 'type')) },
    ...(similarLayers(S.doc.peek(), S.compId.peek(), id, 'color').length > 1 ? [{ label: t('panel.selectSimilarColor'), onClick: () => select(similarLayers(S.doc.peek(), S.compId.peek(), id, 'color')) }] : []),
    ...((l.props as { font?: unknown } | undefined)?.font ? [{ label: t('panel.selectSimilarFont'), onClick: () => select(similarLayers(S.doc.peek(), S.compId.peek(), id, 'font')) }] : []),
    { label: t('panel.goToInPoint'), icon: 'start', onClick: () => { S.time.value = l.in ?? 0; } },
    // a colour label, a note and the discreet mark, to keep the project tidy (plan L9)
    { label: t('tidy.colour'), icon: 'palette' as const, onClick: () => labelMenu(at) },
    { label: l.note ? t('tidy.editNote') : t('tidy.note'), icon: 'chat' as const, onClick: () => openLayerNote(id, at) },
    { label: l.shy ? t('tidy.notShy') : t('tidy.shy'), icon: 'eyeOff' as const, detail: t('tidy.shyHint'), onClick: () => { const ids = S.selection.peek(); commit(l.shy ? t('tidy.notShy') : t('tidy.shy'), layersFieldOps(comp.peek(), S.compId.peek(), ids, 'shy', !l.shy)); } },
    ...(l.type === 'audio' && c.order.includes(id) ? [{ label: t('panel.groupSounds'), icon: 'audio' as const, onClick: groupSounds }] : []),
    ...(media ? [transcribeItem(media)] : []),
    'sep',
    { label: t('common.delete'), icon: 'trash', hint: t('common.del'), onClick: deleteSelection },
  ]);
}

// ── layer tree ───────────────────────────────────────────────
/** the words the layer tree is narrowed to: every layer whose name holds them, folded groups opened */
const filter = signal('');
/** the kind of layers the tree is narrowed to (plan L9): animated, texts, hidden, with a problem */
const kindFilter = signal<LayerFilter | null>(null);
/** the layers the checks found a problem on, read a moment after each change while that filter is on */
const problems = signal<Set<string>>(new Set());

function LayerTree() {
  const c = comp.value, now = uiTime.value, sel = S.selection.value, q = filter.value.trim().toLowerCase(), kind = kindFilter.value;
  const narrowed = q || kind;
  const items = withoutShy(narrowed
    ? flatTree(c).filter(({ id, layer }) => (!q || `${layerName(id, layer)} ${id}`.toLowerCase().includes(q)) && (!kind || passes(id, layer, kind, problems.value)))
    : flatTree(c, S.collapsed.value), S.hideShy.value && kind !== 'hidden');
  useProblems(kind === 'problem');
  const [renaming, setRenaming] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ id: string; where: 'before' | 'after' | 'inside' } | null>(null);
  const compId = S.compId.value;
  const lp = (id: string) => pointer('compositions', compId, 'layers', id);

  const click = (e: MouseEvent, id: string) => clickSelect(e, id, items.map((i) => i.id));

  const startDrag = (e: PointerEvent, id: string) => {
    if (e.button !== 0 || renaming) return;
    const y0 = e.clientY;
    let dragging = false, target: typeof drop = null;
    // a long press of a finger opens the row's menu and ends the drag
    let menued = false;
    const stopPress = longPress(e, (pos) => { menued = true; rowMenu(pos, id); });
    const move = (ev: PointerEvent) => {
      if (menued) return;
      if (!dragging && Math.abs(ev.clientY - y0) < 4) return;
      dragging = true;
      const row = (document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest('[data-layer]') as HTMLElement | null;
      const over = row?.dataset.layer;
      if (!over || subtree(c, id).includes(over)) { target = null; setDrop(null); return; }
      const r = row!.getBoundingClientRect(), k = (ev.clientY - r.top) / r.height;
      const isGroup = !!c.layers[over].children;
      const where = isGroup && k > 0.3 && k < 0.7 ? 'inside' : k < 0.5 ? 'before' : 'after';
      target = { id: over, where };
      setDrop(target);
    };
    const up = () => {
      stopPress();
      removeEventListener('pointermove', move); removeEventListener('pointerup', up);
      setDrop(null);
      if (menued || !dragging || !target) return;
      const doc = S.doc.peek();
      let place: { parent?: string; index?: number };
      if (target.where === 'inside') place = { parent: target.id };
      else {
        const parent = parentOf(c, target.id) ?? undefined;
        const arr = (parent ? c.layers[parent].children! : c.order).filter((x) => x !== id);
        const i = arr.indexOf(target.id);
        // the list shows the top first: "before" in the list is above, so later in the stack
        place = { parent, index: target.where === 'before' ? i + 1 : i };
      }
      commit(t('panel.moveLayer'), moveLayer(doc, compId, id, place));
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  };

  const rowMenu = (e: MouseEvent | { clientX: number; clientY: number }, id: string) => openLayerMenu(e, id, { rename: () => setRenaming(id), inList: true });

  if (!Object.keys(c.layers).length) {
    return <EmptyFilm />;
  }
  return (
    <div class="tree" role="tree">
      <div class="tree-filter">
        <Icon name="search" size={12} />
        <input value={filter.value} placeholder={t('panel.filterLayers')} spellcheck={false}
          onInput={(e) => { filter.value = (e.target as HTMLInputElement).value; }} onKeyDown={(e) => { if (e.key === 'Escape') { filter.value = ''; (e.target as HTMLInputElement).blur(); } }} />
        <FilterButton />
        <ShyButton />
        {filter.value ? <button class="icon-btn xs" title={t('panel.clearFilter')} onClick={() => { filter.value = ''; }}><Icon name="x" /></button> : <FoldButtons />}
      </div>
      {!items.length && <div class="faint tree-none">{t('panel.noLayerMatches')}</div>}
      {items.map(({ id, layer, depth }) => {
        const active = layerActive(layer, c, now);
        const hidden = layer.visible === false;
        const isOpen = !S.collapsed.value.has(id);
        const d = drop?.id === id ? ` drop-${drop.where}` : '';
        return (
          <div key={id} data-layer={id} role="treeitem" aria-selected={sel.includes(id)}
            class={`tree-row${sel.includes(id) ? ' selected' : ''}${active ? '' : ' inactive'}${hidden ? ' hidden' : ''}${layer.color ? ' labelled' : ''}${d}`}
            style={{ paddingLeft: 6 + depth * 14, ...(layer.color ? { '--lc': layer.color } : {}) }}
            onClick={(e) => click(e, id)} onDblClick={() => setRenaming(id)} onPointerDown={(e) => startDrag(e, id)} onContextMenu={(e) => rowMenu(e, id)}>
            {layer.children
              ? <button class={`twist${isOpen ? ' open' : ''}`} title={t('panel.foldHint')} onClick={(e) => { e.stopPropagation(); toggleFold(id, e.altKey); }}><Icon name="chevron" /></button>
              : <span style={{ width: 16, flex: 'none' }} />}
            <span class="kind" style={{ color: kindColor(layer.type) }}><Icon name={kindIcon(layer.type)} /></span>
            <span class="name">
              {renaming === id
                ? <input autoFocus value={layer.name ?? id} onPointerDown={(e) => e.stopPropagation()}
                  onBlur={(e) => { const v = (e.target as HTMLInputElement).value.trim(); setRenaming(null); if (v && v !== (layer.name ?? id)) commit(t('common.rename'), [{ op: 'add', path: `${lp(id)}/name`, value: v }]); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setRenaming(null); }} />
                : layerName(id, layer)}
            </span>
            {layer.note && <button class="icon-btn xs layer-note-mark" title={layer.note} aria-label={t('tidy.editNote')} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); openLayerNote(id, e); }}><Icon name="chat" size={12} /></button>}
            <span class="badge" title={layer.clip ? t('panel.clippedByName', { name: layer.clip }) : undefined}>{layer.clip && <Icon name="safe" size={12} />}</span>
            <span class={`row-actions${hidden || layer.locked ? ' always' : ''}`}>
              <button class={`icon-btn xs row-lock${layer.locked ? ' on' : ''}`} title={layer.locked ? t('panel.unlock') : t('panel.lock')} aria-pressed={!!layer.locked} onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => { e.stopPropagation(); commit(t('panel.lock'), lockOps(S.doc.peek(), S.compId.peek(), [id])); }}>
                <Icon name={layer.locked ? 'lock' : 'unlock'} />
              </button>
              <button class={`icon-btn xs${hidden ? ' on' : ''}`} title={hidden ? t('common.show') : t('common.hide')} onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => { e.stopPropagation(); commit(hidden ? t('common.show') : t('common.hide'), hidden ? [{ op: 'remove', path: `${lp(id)}/visible` }] : [{ op: 'add', path: `${lp(id)}/visible`, value: false }]); }}>
                <Icon name={hidden ? 'eyeOff' : 'eye'} />
              </button>
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ── assets ───────────────────────────────────────────────────
/** what the resources' Import button offers: every file a project takes */
// subtitles made elsewhere too: they become a video's transcript (plan N10)
const IMPORTABLE = `${acceptOf('image', 'font', 'audio', 'video', 'model', 'module', 'json', 'lut', 'document', 'table', 'track')},${SUBTITLE_EXTENSIONS.map((e) => `.${e}`).join(',')},.zip`;
const ASSET_ICON: Record<string, string> = { image: 'image', font: 'text', audio: 'audio', video: 'film', module: 'code', json: 'code', model: 'box' };
const ASSET_LABEL: Record<string, string> = { image: m('panel.images'), font: m('panel.fonts'), audio: m('panel.sounds'), video: m('panel.videos'), module: m('panel.code'), json: m('panel.data'), model: m('panel.models'), lut: m('panel.luts') };

/** the asset a file becomes, by the one table of formats (media-formats.ts in @tramme/project); null for a document or a file no asset holds */
function typeOfFile(name: string): Asset['type'] | null {
  const kind = formatOf(name)?.kind;
  return !kind || kind === 'document' || kind === 'table' || kind === 'track' ? null : kind;
}

/** videos and sounds neither a browser nor the editor's player reads (AVI, WMV…): refused, with what to do instead */
const unsupported = (name: string) => {
  const ext = extensionOf(name);
  if (VIDEO_ELSEWHERE.includes(ext)) return t('panel.videoConvertName', { name, command: `ffmpeg -i "${name}" -c:v libx264 -pix_fmt yuv420p -c:a aac "${name.replace(/\.[^.]+$/, '')}.mp4"` });
  if (AUDIO_ELSEWHERE.includes(ext)) return t('panel.audioConvertName', { name, command: `ffmpeg -i "${name}" "${name.replace(/\.[^.]+$/, '')}.wav"` });
  if (PICTURES_CONVERTED.includes(ext)) return t('panel.pictureUnreadName', { name });
  if (PICTURES_ELSEWHERE.includes(ext)) return t('panel.psdName', { name });
  return t('panel.unsupportedFormatName', { name });
};

/** merge an imported document (Lottie) into this one: its compositions and assets, ids made unique */
async function importLottie(f: File, project: FileProject) {
  const { doc: src, files, warnings } = fromLottie(JSON.parse(await f.text()));
  requireFileProject(project);
  // the animation's embedded images become files of the project
  if (files.length) {
    const taken = await takenPaths(), moved = new Map<string, string>();
    const folder = `assets/${safeName(f.name.replace(/(\.lottie)?\.json$/i, ''))}`;
    for (const file of files) moved.set(file.path, await upload(taken, `${folder}/${safeName(file.path.split('/').pop()!)}`, file.data));
    requireFileProject(project);
    for (const a of Object.values(src.assets)) a.src = moved.get(a.src) ?? a.src;
  }
  const doc = S.doc.peek();
  requireFileProject(project);
  const ops: Op[] = [];
  const assetIds = new Map<string, string>(), compIds = new Map<string, string>();
  const takenA: Record<string, unknown> = { ...doc.assets }, takenC: Record<string, unknown> = { ...doc.compositions };
  for (const id of Object.keys(src.assets)) { const n = freshId(takenA, id); takenA[n] = 1; assetIds.set(id, n); }
  for (const id of Object.keys(src.compositions)) { const n = freshId(takenC, id === 'main' ? 'lottie' : id); takenC[n] = 1; compIds.set(id, n); }
  for (const [id, a] of Object.entries(src.assets)) ops.push({ op: 'add', path: pointer('assets', assetIds.get(id)!), value: a });
  for (const [id, c] of Object.entries(src.compositions)) {
    const copy = JSON.parse(JSON.stringify(c)) as typeof c;
    for (const l of Object.values(copy.layers)) {
      if (l.type === 'comp' && typeof l.props?.comp === 'string') l.props.comp = compIds.get(l.props.comp) ?? l.props.comp;
      if (l.type === 'image' && typeof l.props?.image === 'string') l.props.image = assetIds.get(l.props.image) ?? l.props.image;
    }
    if (id === 'main') copy.name = f.name.replace(/\.json$/i, '');
    ops.push({ op: 'add', path: pointer('compositions', compIds.get(id)!), value: copy });
  }
  if (commit(t('panel.importName', { name: f.name }), ops)) {
    S.compId.value = compIds.get('main')!;
    select([]);
    toast(warnings.length ? t('panel.lottieImportedWithN', { n: warnings.length, list: warnings.slice(0, 3).join(' ; ') }) : t('panel.lottieImported'), 'info', 8000);
  }
}

/** files or whole folders (a folder chosen or dropped keeps its paths) into the project */
/** files brought in; `video`: the video clip they were dropped on (a subtitle file goes with it, plan N10) */
export async function importFiles(picked: FileList | File[] | Picked[], opts: { video?: string } = {}): Promise<string[]> {
  const placed: string[] = [];
  const project = fileProject();
  const doc = S.doc.peek();
  const ops = [];
  const taken: Record<string, unknown> = { ...doc.assets };
  let paths: Set<string> | null = null;
  // a scene in a .zip opens into its folder (plan N17.4)
  const items = (await openSceneZips(Array.from(picked as ArrayLike<File | Picked>, (x) => (x instanceof File ? pickedOf([x])[0] : x))))
    .filter((it) => !it.path.split('/').some((part) => part.startsWith('.')));
  // a folder holding a scene.json is a web scene: it comes in whole under scenes/<id>/
  const { scenes, rest } = sceneFoldersOf(items);
  if (scenes.length) {
    try {
      paths ??= await takenPaths();
      const target = paths;
      const { written, refused, skipped } = await writeSceneFolders(scenes, target, (path, f) => upload(target, path, f).then(() => requireFileProject(project)));
      if (written.length) { bumpScene(); toast(t('panel.scenesImported', { list: written.join(', ') }), 'info', 9000); }
      if (refused.length) toast(t('panel.scenesRefused', { list: refused.join(', ') }), 'error', 9000);
      if (skipped.length) toast(t('panel.sceneFilesSkipped', { list: skipped.slice(0, 5).join(', ') }), 'info', 9000);
    } catch (e) { toast(t('panel.couldNotImportName', { name: scenes.map((s) => s.name).join(', '), error: (e as Error).message }), 'error'); }
    if (!sameFileProject(project)) return [];
  }
  const files = rest.map((it) => it.file);
  // numbered drawings (oeil_01.png, oeil_02.png…) go together in a folder of their own
  const images = Array.from(files).filter((f) => typeOfFile(f.name) === 'image');
  const stem = images.length > 1 ? commonStem(images.map((f) => f.name)) : null;
  const folder = stem ? `assets/${safeName(stem)}` : 'assets';
  // a file already in the project (or twice in this import) is answered with its asset, nothing written
  const added = new Map<string, string>(), already: string[] = [], documents: string[] = [], tables: File[] = [];
  for (let f of Array.from(files)) {
    if (!sameFileProject(project)) return [];
    // subtitles made elsewhere: the transcript of a video, not an asset (plan N10)
    if (isSubtitleFile(f.name)) { await attachSubtitles(f, opts.video); continue; }
    // a PDF or markdown document is material for the assistant, not an asset a layer shows:
    // it joins the project's sources, where the Direction tab lists it and the sources tool reads it
    if (kindOf(f) === 'document') {
      try {
        paths ??= await takenPaths();
        await upload(paths, `${SOURCES_DIR}${safeName(f.name)}`, f);
        requireFileProject(project);
        documents.push(f.name);
      } catch (e) { toast(t('panel.couldNotImportName', { name: f.name, error: (e as Error).message }), 'error'); if (!sameFileProject(project)) return []; }
      continue;
    }
    // a table: read in a preview first, where its reading can be set right (plan P1)
    if (formatOf(f.name)?.kind === 'table') { tables.push(f); continue; }
    // a route (GPX, KML, GeoJSON): read into the lines a map draws, its original kept beside (plan P7.3)
    if (formatOf(f.name)?.kind === 'track') { const id = await importTrack(f); if (id) placed.push(id); continue; }
    if (/\.json$/i.test(f.name)) {
      try { await importLottie(f, project); } catch (e) { toast(t('panel.couldNotImportLottie', { error: (e as Error).message }), 'error'); }
      continue;
    }
    // a name that says nothing a project takes: the file read by its first bytes, kept under its container's extension (plan N1)
    f = await knownName(f);
    let type = typeOfFile(f.name);
    if (!type) { toast(unsupported(f.name), 'error'); continue; }
    // an animated picture plays as a video without sound, at each frame's own pace, its transparency kept (plan N2)
    const animated = type === 'image' ? await animatedPicture(f).catch(() => null) : null;
    if (animated && typeof ImageDecoder !== 'undefined') type = 'video';
    // a font: its own family name, and only when its licence lets it travel in a project (plan I4)
    let named: string | null = null;
    if (type === 'font') {
      const n = fontNames(await f.arrayBuffer());
      if (n && !embeddable(n.fsType)) { toast(t('fontPicker.restricted', { name: f.name }), 'error', 10000); continue; }
      named = n?.family ?? null;
    }
    // a video or a sound this browser cannot decode: refused now, with what to do, not imported to fail later (plan C17)
    if ((type === 'video' && !animated) || type === 'audio') {
      const verdict = await checkMedia(f, type);
      if (verdict && 'refuse' in verdict) { toast(verdict.refuse, 'error', 12000); continue; }
      if (verdict) toast(verdict.warn, 'info', 10000);
    }
    let src: string, hash: string;
    try {
      hash = await contentHash(f);
      requireFileProject(project);
      const have = assetWithHash(doc, hash) ?? added.get(hash);
      if (have) { already.push(t('panel.nameIsAsset', { name: f.name, asset: have })); placed.push(have); continue; }
      paths ??= await takenPaths();
      src = await upload(paths, `${type === 'image' ? folder : 'assets'}/${safeName(f.name)}`, f);
      requireFileProject(project);
    } catch (e) { toast(t('panel.couldNotImportName', { name: f.name, error: (e as Error).message }), 'error'); if (!sameFileProject(project)) return []; continue; }
    const id = freshId(taken, f.name.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-'));
    taken[id] = 1;
    added.set(hash, id);
    placed.push(id);
    const asset: Asset = { type, src, name: f.name.replace(/\.[^.]+$/, ''), hash };
    if (type === 'font') asset.family = named ?? asset.name;
    ops.push({ op: 'add' as const, path: pointer('assets', id), value: asset });
    if (animated && type === 'video') toast(t('panel.animatedPlays', { name: f.name }), 'info', 8000);
  }
  if (!sameFileProject(project)) return [];
  if (ops.length && commit(ops.length > 1 ? t('panel.importNFiles', { n: ops.length }) : t('panel.importName', { name: (ops[0].value as Asset).name ?? '' }), ops) && stem) {
    toast(t('panel.nDrawingsInFolder', { n: images.length, folder }), 'info', 9000);
  }
  if (already.length) toast(t('panel.alreadyInProject', { list: already.join(', ') }), 'info', 8000);
  if (documents.length) toast(t('panel.documentsAsMaterial', { list: documents.join(', ') }), 'info', 8000);
  if (tables.length) await askTables(tables);
  // a video this machine decodes slower than it plays: a proxy offered (measured on a second of it)
  for (const o of ops) {
    const a = o.value as Asset, f = Array.from(files).find((x) => x.name.replace(/\.[^.]+$/, '') === a.name);
    if (a.type === 'video' && f) void import('../proxy-auto.ts').then(({ proxyIfSlow }) => proxyIfSlow(project, o.path.split('/').pop()!, f, f.name));
  }
  return placed;
}

function Compositions() {
  const doc = viewDoc.value, active = S.compId.value;
  const create = () => {
    const c = doc.compositions[active];
    const id = freshId(doc.compositions, 'comp');
    if (commit(t('panel.newComposition'), [{ op: 'add', path: pointer('compositions', id), value: { name: t('panel.compositionN', { n: Object.keys(doc.compositions).length + 1 }), width: c.width, height: c.height, fps: c.fps, duration: c.duration, background: null, layers: {}, order: [] } }])) {
      S.compId.value = id; select([]);
    }
  };
  const createSequence = () => {
    const c = doc.compositions[active];
    const id = freshId(doc.compositions, 'sequence');
    const tracks = [{ id: 'V1', kind: 'video', magnetic: true }, { id: 'A1', kind: 'audio' }];
    if (commit(t('panel.newSequence'), [{ op: 'add', path: pointer('compositions', id), value: { name: t('panel.sequenceN', { n: Object.keys(doc.compositions).length + 1 }), kind: 'sequence', width: c.width, height: c.height, fps: c.fps, duration: c.duration, background: null, tracks, layers: {}, order: [] } }])) {
      S.compId.value = id; select([]);
    }
  };
  const menu = (e: MouseEvent | { clientX: number; clientY: number }, id: string) => {
    if ('preventDefault' in e) e.preventDefault();
    const c = doc.compositions[id];
    openMenu(e, [
      { label: t('common.open'), icon: 'comp', onClick: () => { S.compId.value = id; select([]); } },
      { label: t('panel.insertAsLayer'), icon: 'plus', disabled: id === active, onClick: () => insertLayer({ type: 'comp', name: c.name, transform: { position: [doc.compositions[active].width / 2, doc.compositions[active].height / 2] }, props: { comp: id } }, id) },
      { label: t('panel.mainComposition'), icon: doc.root === id ? 'check' : 'film', disabled: doc.root === id, onClick: () => commit(t('panel.mainComposition'), [{ op: 'replace', path: '/root', value: id }]) },
      // a component goes to the library shared by the projects
      ...(c.params && id !== doc.root ? [{ label: t('panel.keepInLibrary'), icon: 'download' as const, onClick: () => { const cmd = listCommands(S.registry.peek()).find((x) => x.name === 'component-keep'); if (cmd) void runCommand(cmd, { component: id }); } }] : []),
      'sep',
      { label: t('common.delete'), icon: 'trash', disabled: doc.root === id, onClick: () => { if (commit(t('panel.deleteName2', { name: c.name }), [{ op: 'remove', path: pointer('compositions', id) }])) { if (active === id) S.compId.value = doc.root; } } },
    ]);
  };
  return (
    <div>
      <div class="section-label" style={{ display: 'flex', alignItems: 'center' }}>{t('panel.compositions')}<span style={{ flex: 1 }} /><button class="icon-btn xs" title={t('panel.newComposition')} onClick={(e) => openMenu(e.currentTarget.getBoundingClientRect(), [{ label: t('panel.newComposition'), icon: 'comp', onClick: create }, { label: t('panel.newSequence'), icon: 'film', onClick: createSequence }])}><Icon name="plus" /></button></div>
      {Object.entries(doc.compositions).map(([id, c]) => (
        <div key={id} class={`list-row${id === active ? ' on' : ''}`} onClick={() => { S.compId.value = id; select([]); }} draggable onDragStart={(e) => { e.dataTransfer?.setData(COMP_MIME, id); if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copy'; }}
          onPointerDown={(e) => longPress(e, (pos) => menu(pos, id))} onContextMenu={(e) => menu(e, id)}>
          <span class="thumb"><Icon name={doc.root === id ? 'film' : c.params ? 'sliders' : 'comp'} /></span>
          <span class="name" title={c.params ? t('panel.componentWith', { params: Object.keys(c.params).join(', ') }) : undefined}>{c.name}</span>
          <span class="meta mono">{c.params ? `${t('panel.component')} · ` : ''}{c.width}×{c.height} · {c.duration} s</span>
        </div>
      ))}
    </div>
  );
}

/** a sequence layer playing every drawing of a folder, at the size of the composition */
function animateFolder(folder: string) {
  const doc = S.doc.peek(), compId = S.compId.peek(), c = doc.compositions[compId];
  const frames = imagesIn(doc, folder);
  if (!frames.length) return;
  const name = folder.split('/').pop() || t('panel.sequence');
  insertLayer(newLayer(doc, compId, S.registry.peek().node('sequence'), { name, props: { frames, size: [c.width, c.height], hold: c.fps >= 48 ? 4 : 2 } }), frames[0]);
}

function Assets() {
  const doc = viewDoc.value;
  const [over, setOver] = useState(false);
  const [filter, setFilter] = useState<AssetFilter>({});
  const spoken = useSpoken(doc, !!filter.text);
  const input = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const relink = useRef<HTMLInputElement>(null);
  const offline = S.offline.value;
  // a copy of a shipped pack older than the editor's: offered its update, the way an installed plugin's copy is
  const [loadedUpdates, setLoadedUpdates] = useState<{ project: FileProject; list: PackUpdate[] } | null>(null);
  const updates = loadedUpdates && sameFileProject(loadedUpdates.project) ? loadedUpdates.list : [];
  const projectId = S.project.value?.id, docUrl = S.docUrl.value;
  // read again only when the modules or their recorded versions change, not on every edit; a read overtaken by a newer one is dropped
  const modulesKey = JSON.stringify([Object.entries(doc.assets).filter(([, a]) => a.type === 'module').map(([id, a]) => [id, a.src]), doc.meta.installedCopies ?? null]);
  useEffect(() => {
    const project = fileProject();
    let live = true;
    void (async () => {
      try {
        const packs = await shippedPacks();
        if (!live || !sameFileProject(project)) return;
        const versions: Record<string, string> = {};
        for (const a of Object.values(doc.assets)) {
          if (a.type !== 'module' || !packBySrc(packs, a.src)) continue;
          try { versions[a.src!] = manifestOf((await api.readText(project.id, a.src!))?.text ?? '', a.src!).version; } catch { /* unread: no offer */ }
          if (!live || !sameFileProject(project)) return;
        }
        if (live && sameFileProject(project)) setLoadedUpdates({ project, list: packUpdates(doc, packs, versions) });
      } catch { /* no packs: no offers */ }
    })();
    return () => { live = false; };
  }, [modulesKey, projectId, docUrl]);
  const byType = new Map<string, [string, Asset][]>();
  const shown = filterAssets(doc, filter, spoken);
  for (const e of shown) { if (!byType.has(e[1].type)) byType.set(e[1].type, []); byType.get(e[1].type)!.push(e); }
  const url = (id: string) => { try { return preview.renderer?.assets.url(id) ?? ''; } catch { return ''; } };
  const assetMenu = (e: MouseEvent | { clientX: number; clientY: number }, id: string, a: Asset) => {
    if ('preventDefault' in e) e.preventDefault();
    openMenu(e, [
      ...(a.type === 'image' || a.type === 'audio' || a.type === 'video' || a.type === 'model' ? [{ label: t('panel.createALayer'), icon: 'plus' as const, onClick: () => use(id, a) }] : []),
      { label: t('panel.moveToBin'), icon: 'folder' as const, onClick: () => openMenu(e, [
        ...binsOf(doc).filter((b) => b !== a.bin).map((b): MenuItem => ({ label: b, icon: 'folder', onClick: () => commit(t('panel.moveToBin'), setBinOps(S.doc.peek(), [id], b)) })),
        { label: t('panel.newBin'), icon: 'plus', onClick: () => { naming.value = { kind: 'bin', ids: [id], project: fileProject() }; } },
        ...(a.bin ? [{ label: t('panel.takeOutOfBin'), icon: 'x' as const, onClick: () => commit(t('panel.takeOutOfBin'), setBinOps(S.doc.peek(), [id], '')) }] : []),
      ]) },
      { label: t('panel.addTag'), icon: 'marker' as const, onClick: () => { naming.value = { kind: 'tag', ids: [id], project: fileProject() }; } },
      ...(a.tags ?? []).map((tag): MenuItem => ({ label: `#${tag} ×`, onClick: () => commit(t('panel.addTag'), removeTagOps(S.doc.peek(), [id], tag)) })),
      ...(a.type === 'json' && !id.startsWith('fillers-') ? [{ label: t('grid.editData'), icon: 'grid' as const, onClick: () => { void openDataGrid(id).catch((x) => toast((x as Error).message, 'error')); } }] : []),
      // a table read from an address: read it again now, on the person's word (plan P12)
      ...(a.type === 'json' && a.live ? [{ label: t('tables.refresh', { host: hostOf(a.live.url) }), detail: t('tables.readAt', { host: hostOf(a.live.url), time: new Date(a.live.at).toLocaleString() }), icon: 'search' as const, onClick: () => { void refreshLiveTable(id); } }] : []),
      ...(a.type === 'json' && id.startsWith('fillers-') ? [{ label: t('fillers.review'), icon: 'cutTail' as const, onClick: () => { fillerCuts.value = id; } }] : []),
      ...(a.type === 'audio' || a.type === 'video' ? [{ label: t('source.openInSource'), icon: 'film' as const, onClick: () => { sourceOpen.value = id; } }] : []),
      ...(S.offline.peek().includes(id) ? [{ label: t('panel.relinkFile'), icon: 'search' as const, onClick: () => relink.current?.click() }] : []),
      ...(a.type === 'audio' || a.type === 'video' || a.type === 'image' ? [{ label: t('panel.newSequenceFromMedia'), icon: 'film' as const, onClick: () => { void newSequenceFromAsset(id); } }] : []),
      ...(a.type === 'audio' || a.type === 'video' ? [transcribeItem(id)] : []),
      ...(a.type === 'image' ? [{ label: t('panel.animateTheFolderN', { n: imagesIn(doc, folderOf(a.src)).length }), icon: 'film' as const, onClick: () => animateFolder(folderOf(a.src)) }] : []),
      ...(a.type === 'audio' || a.type === 'video' || a.type === 'image' ? [
        { label: t('mediaUse.whereUsed'), icon: 'search' as const, onClick: () => {
          const uses = assetUses(S.doc.peek(), id);
          if (!uses.length) { toast(t('mediaUse.usedNowhere', { name: a.name || id })); return; }
          openMenu(e, uses.map((u): MenuItem => ({ label: `${S.doc.peek().compositions[u.compId]?.name ?? u.compId} · ${u.name}`, onClick: () => { S.compId.value = u.compId; select([u.layerId]); } })));
        } },
        { label: t('mediaUse.reload'), icon: 'film' as const, onClick: () => { void reloadMedia([id]); } },
      ] : []),
      { label: t('panel.removeFromProject'), icon: 'trash', onClick: () => commit(t('common.removeName', { name: a.name || id }), [{ op: 'remove', path: pointer('assets', id) }]) },
    ]);
  };
  const use = (id: string, a: Asset) => { void layerFromAsset(id, a); };
  return (
    <div class={`panel-body${over ? ' drop' : ''}`} style={over ? { boxShadow: 'inset 0 0 0 2px var(--accent-line)' } : undefined}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); if (e.dataTransfer?.files.length) void droppedOf(e.dataTransfer).then(importFiles); }}>
      <Compositions />
      <input ref={relink} type="file" multiple hidden onChange={(e) => { const f = (e.target as HTMLInputElement).files; if (f) void relinkFiles([...f]); (e.target as HTMLInputElement).value = ''; }} />
      {offline.length > 0 && <div class="missing-note"><Icon name="alert" size={13} /><span>{t('panel.mediaMissing', { n: offline.length })}</span><button class="btn sm" onClick={() => relink.current?.click()}>{t('panel.relinkMissing')}</button></div>}
      {Object.keys(doc.assets).length > 0 && <MediaBar doc={doc} filter={filter} onChange={setFilter} />}
      {Object.keys(doc.assets).length > 0 && shown.length === 0 && <div class="faint tree-none">{t('panel.noMediaMatches')}</div>}
      <input ref={input} type="file" multiple hidden accept={IMPORTABLE} onChange={(e) => { const f = (e.target as HTMLInputElement).files; if (f) importFiles(f); (e.target as HTMLInputElement).value = ''; }} />
      <input ref={folderInput} type="file" multiple hidden {...{ webkitdirectory: true }} onChange={(e) => { const f = (e.target as HTMLInputElement).files; if (f) importFiles(pickedOf(f)); (e.target as HTMLInputElement).value = ''; }} />
      {byType.size === 0 && <div class="empty"><Icon name="folder" />{t('panel.noAssetsDropFiles')}<button class="btn sm" onClick={() => input.current?.click()}><Icon name="plus" />{t('panel.import')}</button><button class="btn sm ghost" onClick={() => folderInput.current?.click()}><Icon name="folder" />{t('panel.importFolder')}</button><button class="btn sm ghost" data-table-from-link title={t('tables.linkHint')} onClick={() => { tableLinkAsked.value = true; }}><Icon name="link" />{t('tables.fromLink')}</button></div>}
      {[...byType].map(([type, list]) => (
        <div key={type}>
          <div class="section-label" style={type === 'module' ? { display: 'flex', alignItems: 'center' } : undefined}>
            {ASSET_LABEL[type] ? t(ASSET_LABEL[type]) : type}
            {type === 'module' && <span style={{ flex: 1 }} />}
            {type === 'module' && <button class="icon-btn xs" title={t('panel.addPack')} onClick={(e) => packMenu(e, addPack)}><Icon name="plus" /></button>}
          </div>
          {list.map(([id, a]) => (
            <div key={id} class={`list-row${chosenAsset.value === id ? ' on' : ''}`} title={a.src} draggable onDragStart={(e) => { e.dataTransfer?.setData(ASSET_MIME, id); if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copy'; }} onClick={() => { chosenAsset.value = id; }} onDblClick={() => use(id, a)}
              onPointerDown={(e) => longPress(e, (pos) => assetMenu(pos, id, a))} onContextMenu={(e) => assetMenu(e, id, a)}>
              <span class="thumb" style={a.type === 'image' ? { backgroundImage: `url("${url(id)}")`, backgroundSize: 'contain', backgroundColor: 'var(--media)' } : undefined}>
                {a.type !== 'image' && (a.type === 'font' ? <span style={{ fontFamily: `"${a.family}"`, color: 'var(--text)', fontSize: 13 }}>Aa</span> : <Icon name={ASSET_ICON[a.type]} />)}
              </span>
              <span class="name" style={offline.includes(id) ? { color: 'var(--danger, var(--text-3))' } : undefined}>{a.name || id}</span>
              {offline.includes(id) && <span class="offline-badge" title={t('panel.fileMissing')}><Icon name="alert" size={12} /></span>}
              {updates.filter((u) => u.assetId === id).map((u) => (
                <button key={u.to} class="btn sm" title={t('panel.packOlderHere', { from: u.from, to: u.to })}
                  onClick={() => takeUpdate(u).catch((x) => toast(t('panel.couldNotUpdatePack', { error: (x as Error).message }), 'error', 9000))}>
                  {t('panel.updateTo', { version: u.to })}
                </button>
              ))}
              {a.type === 'audio' || a.type === 'video' ? <TranscribeButton asset={id} small /> : <span class="meta mono">{id}</span>}
            </div>
          ))}
        </div>
      ))}
      {byType.size > 0 && <div style={{ padding: 10, display: 'flex', flexWrap: 'wrap', gap: 4 }}><button class="btn sm ghost" onClick={() => input.current?.click()}><Icon name="plus" />{t('panel.importFiles')}</button><button class="btn sm ghost" onClick={() => folderInput.current?.click()}><Icon name="folder" />{t('panel.importFolder')}</button>
        <button class="btn sm ghost" data-table-from-link title={t('tables.linkHint')} onClick={() => { tableLinkAsked.value = true; }}><Icon name="link" />{t('tables.fromLink')}</button>
        <button class="btn sm ghost" data-gather title={t('mediaUse.gatherHint')} onClick={() => { void gatherProject().catch((x) => toast((x as Error).message, 'error')); }}><Icon name="trash" />{t('mediaUse.gather')}</button></div>}
      {byType.size === 0 && <div style={{ padding: 10 }}><button class="btn sm ghost" onClick={(e) => packMenu(e, addPack)}><Icon name="plus" />{t('panel.addPack')}</button></div>}
    </div>
  );
}

/** the shipped packs, one click each: the file enters the project, the document loads it */
async function addPack(p: PackEntry) {
  const project = fileProject();
  const text = await fetch(`/plugins/${p.file}`).then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.text();
  });
  requireFileProject(project);
  const path = await upload(await takenPaths(), `plugins/${p.file}`, new Blob([text], { type: 'text/javascript; charset=utf-8' }));
  requireFileProject(project);
  const doc = S.doc.peek();
  const id = freshId(doc.assets, p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'));
  const ops: Op[] = [{ op: 'add', path: pointer('assets', id), value: { type: 'module', src: path, name: p.name } }];
  if (doc.plugins?.length) ops.push({ op: 'add', path: '/plugins/-', value: id });
  else ops.push({ op: 'add', path: '/plugins', value: [id] });
  commit(t('panel.packAdded', { name: p.name }), ops);
}

/** the shipped version put in the open project in place of its older copy (asked, never applied alone), its version recorded as an installed plugin's copy keeps its own */
async function takeUpdate(u: PackUpdate) {
  const project = fileProject();
  const text = await fetch(`/plugins/${u.file}`).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); });
  requireFileProject(project);
  await api.write(project.id, u.src, new Blob([text], { type: 'text/javascript; charset=utf-8' }), { type: 'text/javascript; charset=utf-8' });
  requireFileProject(project);
  const doc = S.doc.peek(), copies = { ...copiesIn(doc), [packIdOf(u.file)]: u.to };
  const ops: Op[] = [{ op: doc.meta.installedCopies === undefined ? 'add' : 'replace', path: '/meta/installedCopies', value: copies }];
  if (commit(t('panel.packUpdated', { name: u.name, version: u.to }), ops)) await preview.reload([u.assetId]);
}

async function packMenu(e: MouseEvent, add: (p: PackEntry) => Promise<void>) {
  const packs = await shippedPacks();
  openMenu(e, packs.length
    ? packs.map((p): MenuItem => ({ label: p.name, icon: 'plus', onClick: () => add(p).catch((x) => toast(t('panel.couldNotAddPack', { error: (x as Error).message }), 'error', 9000)) }))
    : [{ label: t('panel.noPacks'), disabled: true, onClick: () => {} }]);
}

// ── tokens ───────────────────────────────────────────────────
function EaseThumb({ v }: { v: unknown }) {
  const b = Array.isArray(v) ? v as number[] : [0, 0, 1, 1];
  const P = (x: number, y: number) => `${3 + x * 20},${23 - y * 20}`;
  return <svg class="ease-thumb" viewBox="0 0 26 26"><path d={`M${P(0, 0)} C${P(b[0], b[1])} ${P(b[2], b[3])} ${P(1, 1)}`} /></svg>;
}

function Tokens() {
  const doc = viewDoc.value;
  const colors = Object.entries(doc.tokens).filter(([, t]) => t.type === 'color');
  const eases = Object.entries(doc.tokens).filter(([, t]) => t.type === 'ease');
  const others = Object.entries(doc.tokens).filter(([, t]) => t.type !== 'color' && t.type !== 'ease');
  const [editing, setEditing] = useState<string | null>(null);
  const addColor = () => {
    const id = freshId(doc.tokens, 'color');
    commit(t('panel.newToken'), [{ op: 'add', path: pointer('tokens', id), value: { type: 'color', value: '#2EC4B6' } }]);
    setEditing(id);
  };
  const tokenMenu = (e: MouseEvent | { clientX: number; clientY: number }, name: string) => {
    if ('preventDefault' in e) e.preventDefault();
    openMenu(e, [
    { label: t('panel.edit'), icon: 'palette', onClick: () => setEditing(name) },
    { label: t('common.delete'), icon: 'trash', onClick: () => commit(t('panel.deleteName3', { name }), [{ op: 'remove', path: pointer('tokens', name) }]) },
  ]); };
  return (
    <div class="panel-body">
      <div class="section-label" style={{ display: 'flex', alignItems: 'center' }}>{t('panel.colors')}<span style={{ flex: 1 }} /><button class="icon-btn xs" title={t('panel.newColor')} onClick={addColor}><Icon name="plus" /></button></div>
      {colors.length === 0 && <div class="faint" style={{ padding: '0 10px 8px' }}>{t('panel.noBrandColors')}</div>}
      <div class="token-grid">
        {colors.map(([name, t]) => (
          <div class="token" key={name} title={t.description ?? ''} onPointerDown={(e) => longPress(e, (pos) => tokenMenu(pos, name))} onContextMenu={(e) => tokenMenu(e, name)} onDblClick={() => setEditing(name)}>
            <Swatch color={resolveColor(`@${name}`, doc.tokens)} onClick={() => setEditing(editing === name ? null : name)} />
            <div style={{ minWidth: 0 }}><div class="tname">{name}</div><div class="tval">{String(t.value)}</div></div>
          </div>
        ))}
      </div>
      {editing && doc.tokens[editing] && (
        <div style={{ display: 'flex', gap: 4, padding: '0 10px 10px', alignItems: 'center' }}>
          <span class="mono faint" style={{ width: 80, overflow: 'hidden', textOverflow: 'ellipsis' }}>@{editing}</span>
          <ColorField value={String(doc.tokens[editing].value)} tokens={{}} onCommit={(v) => commit(`@${editing}`, [{ op: 'replace', path: pointer('tokens', editing, 'value'), value: v }])} />
          <button class="icon-btn sm" onClick={() => setEditing(null)}><Icon name="check" /></button>
        </div>
      )}
      <div class="section-label">{t('common.curves')}</div>
      {eases.length === 0 && <div class="faint" style={{ padding: '0 10px 8px' }}>{t('panel.noNamedCurves')}</div>}
      <div class="token-grid">
        {eases.map(([name, t]) => (
          <div class="token" key={name} title={t.description ?? ''} onPointerDown={(e) => longPress(e, (pos) => tokenMenu(pos, name))} onContextMenu={(e) => tokenMenu(e, name)}>
            <EaseThumb v={t.value} />
            <div style={{ minWidth: 0 }}><div class="tname">{name}</div><div class="tval">{Array.isArray(t.value) ? (t.value as number[]).join(' ') : String(t.value)}</div></div>
          </div>
        ))}
      </div>
      {others.length > 0 && <>
        <div class="section-label">{t('panel.others')}</div>
        {others.map(([name, tok]) => (
          <div class="list-row" key={name}>
            <span class="name mono">@{name}</span>
            <div style={{ width: 110 }}><TextInput value={JSON.stringify(tok.value)} mono onCommit={(v) => { try { commit(`@${name}`, [{ op: 'replace', path: pointer('tokens', name, 'value'), value: JSON.parse(v) }]); } catch { toast(t('panel.invalidJsonValue'), 'error'); } }} /></div>
          </div>
        ))}
      </>}
    </div>
  );
}

/**
 * The phone's Effects tab (App.tsx), as a video app's: the sections as a row of tabs that scrolls, the
 * chosen one's layers and ready-made layers as tiles, a search across all of them. A tile adds its layer
 * and shows the picture, where it now is.
 */
/** fold or unfold every group at once: shown when the composition has groups */
export function FoldButtons() {
  if (!Object.values(comp.value.layers).some((l) => l.children)) return null;
  return (
    <>
      <button class="icon-btn xs" title={t('panel.foldAll')} onClick={() => foldAll(true)}><Icon name="foldAll" /></button>
      <button class="icon-btn xs" title={t('panel.unfoldAll')} onClick={() => foldAll(false)}><Icon name="unfoldAll" /></button>
    </>
  );
}

export function LeftPanel() {
  const current = tab.value;
  // a narrow panel keeps the tabs' icons alone rather than pushing the + out (atelier.css, "left-head")
  const head = useFit<HTMLDivElement>(3);
  return (
    <>
      <div class="panel-head left-head" ref={head}>
        <Seg value={current} role="tablist"
          options={[
            { value: 'fill', label: t('fill.title'), icon: 'edit', tour: 'left-tab-fill' },
            { value: 'layers', label: t('common.layers'), icon: 'layers', tour: 'left-tab-layers' },
            { value: 'assets', label: t('panel.assets'), icon: 'folder', tour: 'left-tab-assets' },
            { value: 'tokens', label: t('panel.tokens'), icon: 'palette', tour: 'left-tab-tokens' },
            { value: 'library', label: t('shelf.title'), icon: 'grid4', tour: 'left-tab-library' },
            { value: 'texts', label: t('texts.title'), icon: 'text', tour: 'left-tab-texts' },
          ]}
          onChange={(v) => { tab.value = v as 'fill' | 'layers' | 'assets' | 'tokens' | 'library' | 'texts'; }} />
        <span class="grow" />
        {current === 'layers' && <button class="icon-btn sm" title={t('panel.addALayer')} onClick={(e) => addLayerMenu(e)}><Icon name="plus" /></button>}
      </div>
      {current === 'layers' && <div class="panel-body" onClick={(e) => { if (e.target === e.currentTarget) select([]); }}><CompTrail /><LayerTree /></div>}
      {current === 'texts' && <div class="panel-body"><TextsPanel /></div>}
      {current === 'fill' && <div class="panel-body"><FillPanel /></div>}
      {current === 'assets' && <Assets />}
      {current === 'tokens' && <Tokens />}
      {current === 'library' && <ShelfPanel />}
    </>
  );
}

/** the colour labels of the chosen layers: one of the palette, or none (plan L9) */
function labelMenu(at: { clientX: number; clientY: number }) {
  const c = comp.peek(), ids = S.selection.peek().filter((id) => c.layers[id]), now = c.layers[ids[0]]?.color;
  const set = (v: string | undefined) => commit(t('tidy.colour'), layersFieldOps(comp.peek(), S.compId.peek(), ids, 'color', v));
  openMenu(at, [
    { section: t('tidy.colour') },
    ...LABEL_COLOURS.map((col, i) => ({ label: t(LABEL_COLOUR_NAMES[i]), check: now === col, onClick: () => set(col) })),
    ...(ids.some((id) => c.layers[id].color) ? ['sep' as const, { label: t('tidy.noColour'), onClick: () => set(undefined) }] : []),
  ]);
}

/** the discreet layers hidden from the list and the timeline, or shown again; there only when the composition has one */
export function ShyButton() {
  if (!hasShy(comp.value)) return null;
  const on = S.hideShy.value;
  return <button class={`icon-btn xs shy-btn${on ? ' on' : ''}`} aria-pressed={on} title={on ? t('tidy.showShy') : t('tidy.hideShy')} aria-label={on ? t('tidy.showShy') : t('tidy.hideShy')} onClick={() => { S.hideShy.value = !on; }}><Icon name={on ? 'eyeOff' : 'eye'} /></button>;
}

/** the kinds of layers the tree can be narrowed to, one at a time (plan L9) */
function FilterButton() {
  const on = kindFilter.value;
  const name: Record<LayerFilter, string> = { animated: t('tidy.filterAnimated'), text: t('tidy.filterText'), hidden: t('tidy.filterHidden'), problem: t('tidy.filterProblem') };
  return (
    <button class={`icon-btn xs layer-filter${on ? ' on' : ''}`} data-filter={on ?? ''} aria-pressed={!!on} title={on ? `${t('tidy.filter')} · ${name[on]}` : t('tidy.filter')} aria-label={t('tidy.filter')}
      onClick={(e) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); openMenu({ clientX: r.left, clientY: r.bottom + 2 }, [
        { section: t('tidy.filter') },
        { label: t('tidy.filterAll'), check: !on, onClick: () => { kindFilter.value = null; } },
        ...LAYER_FILTERS.map((f) => ({ label: name[f], check: on === f, onClick: () => { kindFilter.value = f; } })),
      ]); }}>
      <Icon name="search" />{on && <span class="filter-dot" />}
    </button>
  );
}

/** while the "with a problem" filter is on: the checks run a moment after each change, the layers they name kept */
function useProblems(on: boolean) {
  const doc = S.doc.value, compId = S.compId.value;
  useEffect(() => {
    if (!on) return;
    let live = true;
    const timer = setTimeout(() => {
      const ctx = { doc, registry: S.registry.peek(), compId, time: 0, selection: [] } as unknown as ToolContext;
      void qualityChecksOf(ctx, compId, assetData).then((issues) => {
        if (live) problems.value = new Set(issues.filter((i) => i.severity === 'warning').flatMap((i) => i.layers ?? []));
      }).catch(() => { if (live) problems.value = new Set(); });
    }, 400);
    return () => { live = false; clearTimeout(timer); };
  }, [on, doc, compId]);
}
