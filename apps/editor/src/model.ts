// Pure helpers over the document for the editor: tree order, parents,
// keyframes, time formatting, and the ops of common edits.

import { addLayer, frameTimecode, timecodeFrame, animatedProps, backdropOf, carriedStart, colourOf, contrastRatio, luminance, readableColor, type NodeType, getAt, keysOf, parentOf, propKind, pointer, propPath, rawProp, setKeyframe, setProp, joinProp, shiftLayerOps, snap, splitLayerOps, splitProp, staticValue, subtree, trimInOps, type AudioEffect, type Composition, type Registry, type TrammeDoc, type Keyframe, type Layer, type Op, type Prop } from '@tramme/core';
import { locale, t } from './i18n/index.ts';
import { chainText } from './effect-chain.ts';

// the time helpers live in core (packages/core/src/timing.ts); the editor keeps importing them from here
export { animatedProps, carriedStart, keysOf, parentOf, propPath, rawProp, shiftLayerOps, shiftProp, snap, splitLayerOps, subtree, trimInOps } from '@tramme/core';

export interface TreeItem { id: string; layer: Layer; depth: number; parent: string | null }

/** layers top first (the order of a layer list), with their depth */
export function flatTree(comp: Composition, collapsed: Set<string> = new Set()): TreeItem[] {
  const out: TreeItem[] = [];
  const walk = (ids: string[], depth: number, parent: string | null) => {
    for (let i = ids.length - 1; i >= 0; i--) {
      const id = ids[i], layer = comp.layers[id];
      if (!layer) continue;
      out.push({ id, layer, depth, parent });
      if (layer.children && !collapsed.has(id)) walk(layer.children, depth + 1, id);
    }
  };
  walk(comp.order, 0, null);
  return out;
}

/** the list that holds a layer (the composition's order or a group's children) and its path in the composition */
export function siblingsOf(comp: Composition, id: string): { path: string[]; list: string[] } {
  if (comp.order.includes(id)) return { path: ['order'], list: comp.order };
  const p = parentOf(comp, id);
  if (!p) throw new Error(`${id} is not in the composition's tree`);
  return { path: ['layers', p, 'children'], list: comp.layers[p].children! };
}

/** where the last layer of the composition ends: its duration when a layer runs to the end (no out point) */
export function contentEnd(comp: Composition): number {
  let end = 0;
  for (const id of comp.order) {
    const l = comp.layers[id];
    if (!l) continue;
    if (l.out === undefined) return comp.duration;
    end = Math.max(end, l.out);
  }
  return Math.min(end, comp.duration);
}

/** the composition lengthened to `end` when it is shorter: what is added or stretched past its end is seen and played whole */
export function fitCompOps(doc: TrammeDoc, compId: string, end: number): Op[] {
  if (!(Number.isFinite(end) && end > doc.compositions[compId].duration)) return [];
  return [{ op: 'replace', path: pointer('compositions', compId, 'duration'), value: +end.toFixed(4) }];
}

/**
 * A layer showing a picture or a video of the project, the same from wherever it comes (the
 * library, a clip inserted, a stock or generated picture, an imported video, a short): centred in
 * the frame and of its size unless told, a picture contained, a video covering the frame.
 */
export function mediaLayer(frame: { width: number; height: number }, kind: 'image' | 'video', asset: string, o: { name?: string; in?: number; out?: number; size?: [number, number]; fit?: 'cover' | 'contain' } = {}): Layer {
  return {
    type: kind, ...(o.name !== undefined ? { name: o.name } : {}), ...(o.in !== undefined ? { in: o.in } : {}), ...(o.out !== undefined ? { out: o.out } : {}),
    transform: { position: [frame.width / 2, frame.height / 2] },
    props: { [kind]: asset, size: o.size ?? [frame.width, frame.height], fit: o.fit ?? (kind === 'image' ? 'contain' : 'cover') },
  };
}

/** a media layer as long as its file from where it starts, and the composition lengthened to hold it; a file of unknown length leaves both as they are */
export function wholeFile(doc: TrammeDoc, compId: string, layer: Layer, fileDuration: number): { layer: Layer; ops: Op[] } {
  if (!(fileDuration > 0)) return { layer, ops: [] };
  const at = layer.in ?? 0, out = +(at + fileDuration).toFixed(4);
  return { layer: { ...layer, in: at, out }, ops: fitCompOps(doc, compId, out) };
}

/**
 * A media layer's end moved to `at` seconds of its file (the right handle of
 * its cut): at least a frame, at most the file's end; stretched past the
 * composition's end, the composition lengthens with it.
 */
export function cutEndOps(doc: TrammeDoc, compId: string, id: string, at: number, fileDuration: number, fps: number): Op[] {
  const c = doc.compositions[compId], l = c.layers[id];
  const li = l.in ?? 0, lo = l.out ?? c.duration;
  const start = Math.max(0, Number(staticValue(l.props?.start) ?? 0) || 0);
  const out = +(li + Math.max(start + 1 / fps, Math.min(fileDuration, at)) - start).toFixed(4);
  return out === lo ? [] : [{ op: 'add', path: `${pointer('compositions', compId, 'layers', id)}/out`, value: out }, ...fitCompOps(doc, compId, out)];
}

/** the name of the group the sounds are kept in */
export const SOUND_GROUP = 'Sound';

/** the group the sounds are kept in, at the root: named Sound, or holding sounds only */
export const soundGroupOf = (comp: Composition): string | undefined => comp.order.find((id) => {
  const l = comp.layers[id];
  return l?.type === 'group' && (l.name === SOUND_GROUP || (!!l.children?.length && l.children.every((k) => comp.layers[k]?.type === 'audio')));
});

/** the layers of a set not inside another one of the set: those that carry the others along */
export const topLayers = (comp: Composition, ids: string[]) => ids.filter((id) => comp.layers[id] && !ids.some((o) => o !== id && subtree(comp, o).includes(id)));

export const layerName = (id: string, l: Layer) => l.name || id;

/** a text cut to at most max characters, an ellipsis marking the cut */
/** a file's text with `find`, which must occur exactly once, replaced: a small change without writing the whole file again */
export function replaceOnce(body: string, find: string, replace: string, path: string): string {
  if (!find) throw new Error('find is the text to replace, copied exactly from the file');
  const count = body.split(find).length - 1;
  if (count !== 1) throw new Error(`${path}: the text to find occurs ${count} times; it must occur exactly once`);
  return body.replace(find, () => replace);
}

/** a frame's size brought to `side` pixels on its longest side, never enlarged: a portrait picture costs the model what a landscape one does */
export function fitLongest(width: number, height: number, side: number): [number, number] {
  const k = Math.min(1, side / Math.max(width, height));
  return [Math.max(1, Math.round(width * k)), Math.max(1, Math.round(height * k))];
}

export const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** a name fit for ids and paths: ascii letters without accents, digits, _ and dashes */
export const slug = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');

// ── time ─────────────────────────────────────────────────────
const p2 = (n: number) => String(n).padStart(2, '0');
/** timecodes at 29.97 and 59.94 drop frame numbers to follow the clock, as the settings say (plan N3) */
let dropFrame = true;
export const setDropFrame = (on: boolean) => { dropFrame = on; };

/** MM:SS:FF, minutes, seconds and frames counted at the nominal rate; MM:SS;FF where frame numbers are dropped */
export function timecode(t: number, fps: number, drop = dropFrame): string {
  const tc = frameTimecode(Math.round(t * fps), fps, drop);
  return `${p2(tc.h * 60 + tc.m)}:${p2(tc.s)}${tc.drop ? ';' : ':'}${p2(tc.f)}`;
}
/** short label for rulers: '2 s' on whole seconds, '2:15' (seconds:frames) otherwise */
export function rulerLabel(t: number, fps: number): string {
  const tc = frameTimecode(Math.round(t * fps), fps), s = tc.h * 3600 + tc.m * 60 + tc.s;
  return tc.f ? `${s}:${p2(tc.f)}` : `${s} s`;
}

/** parse '8.5' (seconds), '255f' (frames), '08:15' (seconds:frames) or '00:08:15' (minutes:seconds:frames) */
export function parseTime(text: string, fps: number): number | null {
  const s = text.trim().replace(',', '.');
  if (/^\d+f$/i.test(s)) return parseInt(s, 10) / fps;
  if (/^\d+(\.\d+)?s?$/.test(s)) return parseFloat(s);
  // timecode, its frames counted at the nominal rate; a ';' before the frames means frame numbers dropped (plan N3)
  const drop = s.includes(';'), parts = s.split(/[:;]/).map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return null;
  if (parts.length === 2) return timecodeFrame({ h: 0, m: 0, s: parts[0], f: parts[1] }, fps) / fps;
  if (parts.length === 3) return timecodeFrame({ h: 0, m: parts[0], s: parts[1], f: parts[2] }, fps, drop) / fps;
  return null;
}

export const fmtSeconds = (s: number) => `${locale === 'fr' ? s.toFixed(2).replace('.', ',') : s.toFixed(2)} s`;

/** edit a property at time t: a key at t when it is animated, the static value otherwise */
export function editPropOps(doc: TrammeDoc, compId: string, id: string, name: string, value: unknown, t: number): Op[] {
  const fps = doc.compositions[compId].fps;
  const cur = rawProp(doc, compId, id, name);
  if (keysOf(cur)) return setKeyframe(doc, compId, id, name, snap(t, fps), value);
  return setProp(doc, compId, id, name, value as Prop);
}

const r4 = (x: number) => +x.toFixed(4);

/**
 * A cross-fade between a layer and the closest one under it: opacity keys on
 * both, over the time they share (half of it at most, `d` seconds around its
 * centre). Null when nothing to fade into (no other layer, one that holds the
 * other in time, or an opacity already animated — it is never touched).
 */
export function crossfadeOps(doc: TrammeDoc, compId: string, id: string, d: number): { ops: Op[]; under: string } | null {
  const c = doc.compositions[compId], l = c.layers[id];
  if (!l || l.children) return null;
  const i = c.order.indexOf(id);
  if (i < 0) return null;
  const tin = l.in ?? 0, tout = l.out ?? c.duration;
  // the under layer: the closest later one in order, by shared time (a plain neighbour when none overlaps)
  let under: string | null = null, best = -Infinity;
  for (let j = i + 1; j < c.order.length; j++) {
    const o = c.layers[c.order[j]];
    if (!o || o.children) continue;
    const oin = o.in ?? 0, oout = o.out ?? c.duration;
    const shared = Math.min(tout, oout) - Math.max(tin, oin);
    const score = shared > 0 ? shared : -1 / (1 + Math.min(Math.abs(oout - tin), Math.abs(tout - oin)));
    if (score > best) { best = score; under = c.order[j]; }
  }
  if (!under) return null;
  const o = c.layers[under], oin = o.in ?? 0, oout = o.out ?? c.duration;
  // a static opacity only: an animated one, an expression or a link are never touched
  const topRaw = l.transform?.opacity, underRaw = o.transform?.opacity;
  const topV = staticValue(topRaw), underV = staticValue(underRaw);
  if ((topRaw !== undefined && typeof topV !== 'number') || (underRaw !== undefined && typeof underV !== 'number')) return null;
  const overlap = Math.min(tout, oout) - Math.max(tin, oin);
  const half = 0.5 / c.fps;
  if (overlap <= half) return null;
  const w = Math.min(d * 2, overlap) / 2, m = (Math.max(tin, oin) + Math.min(tout, oout)) / 2;
  const a0 = r4(snap(m - w, c.fps)), a1 = r4(snap(m + w, c.fps));
  const top = typeof topV === 'number' ? topV : 1, low = typeof underV === 'number' ? underV : 1;
  // the one that starts and ends first gives way: it fades out while the other fades in; when one holds the
  // other, either would vanish for the part it plays alone (hidden before the fade in, or after the fade out)
  const topLeaves = tin <= oin && tout <= oout, underLeaves = oin <= tin && oout <= tout;
  if (!topLeaves && !underLeaves) return null;
  const ops: Op[] = [
    transformOp(compId, id, l, 'opacity', { $k: topLeaves ? [{ t: a0, v: top }, { t: a1, v: 0 }] : [{ t: a0, v: 0 }, { t: a1, v: top }] }),
    transformOp(compId, under, o, 'opacity', { $k: topLeaves ? [{ t: a0, v: 0 }, { t: a1, v: low }] : [{ t: a0, v: low }, { t: a1, v: 0 }] }),
  ];
  return { ops, under };
}

/** a transform that follows another layer's, property by property (its depth too when it has one): a map or a cut-out stays exactly over its source */
export function linkedTransform(source: string, l: Layer): Record<string, { $link: string }> {
  return Object.fromEntries(['anchor', 'position', 'scale', 'rotation', 'opacity', ...(l.transform?.depth !== undefined ? ['depth'] : [])].map((k) => [k, { $link: `${source}.transform.${k}` }]));
}

/** sets one transform property of a layer: the transform written whole when the layer has none yet (an add under it would find no path) */
export function transformOp(compId: string, id: string, l: Layer, key: string, value: unknown): Op {
  return l.transform === undefined
    ? { op: 'add', path: pointer('compositions', compId, 'layers', id, 'transform'), value: { [key]: value } }
    : { op: 'add', path: pointer('compositions', compId, 'layers', id, 'transform', key), value };
}

/** an asset a tool made beside a media (a depth map, a cut-out mask or picture): never a default pick; its file says so even when its id was cut to 64 characters */
export const isToolAsset = (id: string, a?: { src?: string }): boolean =>
  /^(depth|cutout)-/.test(id) || /-cut$/.test(id) || /^assets\/(depth|cutout)\//.test(a?.src ?? '');

/** the prop that holds a media layer's own asset */
const MEDIA_PROP: Record<string, string> = { video: 'video', audio: 'audio', image: 'image', 'model.3d': 'source' };

/** the transcript asset the tools read: the edit's one when there is one */
export function transcriptOfDoc(doc: TrammeDoc): string | undefined {
  const ids = Object.keys(doc.assets).filter((id) => doc.assets[id].type === 'json' && id.startsWith('transcription-'));
  return ids.find((id) => id.endsWith('-edit')) ?? ids[0];
}

/** the media assets of the selected layers (the layer's own picture, video, sound or model): a selection is a choice, a tool's own file included */
export function mediaAssetsOf(doc: TrammeDoc, compId: string, selection: readonly string[], kinds: readonly string[]): string[] {
  const c = doc.compositions[compId], out: string[] = [];
  for (const id of selection) {
    const l = c.layers[id], prop = l && MEDIA_PROP[l.type];
    if (!prop) continue;
    const a = staticValue(l.props?.[prop]);
    if (typeof a === 'string' && doc.assets[a] && kinds.includes(doc.assets[a].type) && !out.includes(a)) out.push(a);
  }
  return out;
}

/** a fresh id: base, base2, base3... */
/** the ops that add a layer above the first selected one (in its parent; inside it when it is a container), or at the top of the root: its id too */
export function insertOps(doc: TrammeDoc, compId: string, selection: readonly string[], reg: Pick<Registry, 'node' | 'hasNode'>, layer: Layer, base?: string): { id: string; ops: Op[] } {
  const c = doc.compositions[compId];
  const id = freshId(c.layers, base ?? layer.type.split('.').pop()!);
  const sel = selection[0];
  let place: { parent?: string; index?: number } = {};
  if (sel && c.layers[sel]) {
    if (c.layers[sel].children && reg.hasNode(c.layers[sel].type) && reg.node(c.layers[sel].type).container) place = { parent: sel };
    else {
      const parent = parentOf(c, sel) ?? undefined;
      const arr = parent ? c.layers[parent].children! : c.order;
      place = { parent, index: arr.indexOf(sel) + 1 };
    }
  }
  return { id, ops: addLayer(doc, compId, id, layer, place) };
}

export function freshId(taken: Record<string, unknown>, base: string): string {
  const clean = base.replace(/[^A-Za-z0-9_-]/g, '') || 'layer';
  if (!taken[clean]) return clean;
  for (let i = 2; ; i++) if (!taken[`${clean}${i}`]) return `${clean}${i}`;
}

/** a short description of an op, for proposal cards */
export function describeOp(doc: TrammeDoc, op: Op): string {
  const parts = op.path.split('/').slice(1).map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~'));
  if (parts[0] === 'compositions' && parts[2] === 'tracks' && parts[4] === 'effects') {
    const track = doc.compositions[parts[1]]?.tracks?.[Number(parts[3])];
    return `${track?.name ?? track?.id ?? parts[3]} · ${t('audioEffects.chain')}: ${chainText('value' in op ? op.value as AudioEffect[] : [], (kind) => t(kind))}`;
  }
  const short = (v: unknown) => { const s = JSON.stringify(v); return s.length > 48 ? s.slice(0, 46) + '…' : s; };
  if (parts[0] === 'compositions' && parts[2] === 'layers' && parts[3]) {
    const l = doc.compositions[parts[1]]?.layers[parts[3]];
    const name = l?.name || parts[3];
    const rest = parts.slice(4).join('.');
    if (op.op === 'add' && parts.length === 4) return t('editor.newLayerNameType', { name: (op.value as Layer)?.name || parts[3], type: (op.value as Layer)?.type });
    if (op.op === 'remove' && parts.length === 4) return t('editor.deleteName', { name });
    const v = 'value' in op ? ` = ${short(op.value)}` : '';
    return `${name} · ${rest || t('editor.layer')}${v}`;
  }
  if (parts[0] === 'compositions' && parts[2] === 'order') return t('editor.layerOrder');
  // the files and plugins of the project: named, their JSON is no use to the reader
  if (parts[0] === 'assets' && parts[1]) {
    const name = (parts.length === 2 && op.op === 'add' ? (op.value as { name?: string })?.name : doc.assets[parts[1]]?.name) || parts[1];
    return parts.length > 2 || op.op === 'replace' ? t('editor.fileChanged', { name }) : op.op === 'add' ? t('editor.fileAdded', { name }) : t('editor.fileRemoved', { name });
  }
  if (parts[0] === 'plugins') {
    // the list once the op is applied: the whole list set, or one id added or removed
    const cur = doc.plugins ?? [], i = parts[1] === '-' ? cur.length : Number(parts[1]), value = 'value' in op ? op.value : undefined;
    const ids = parts.length === 1 ? (op.op === 'remove' ? [] : (value as string[]) ?? [])
      : op.op === 'remove' ? cur.filter((_, j) => j !== i)
      : op.op === 'add' ? [...cur.slice(0, i), String(value), ...cur.slice(i)]
      : cur.map((id, j) => (j === i ? String(value) : id));
    return ids.length ? t('editor.pluginsOn', { names: ids.map((id) => doc.assets[id]?.name || id).join(', ') }) : t('editor.noPlugin');
  }
  const v = 'value' in op ? ` = ${short(op.value)}` : '';
  return `${parts.join('.')}${v}`;
}

// ── generic edits by JSON Pointer (layer props, composition settings, effects) ──
/** set a value at path, creating the missing parent objects */
export function setAtOps(doc: TrammeDoc, path: string, value: unknown): Op[] {
  const parts = path.split('/').slice(1);
  for (let i = 1; i < parts.length; i++) {
    const parent = '/' + parts.slice(0, i).join('/');
    if (getAt(doc, parent) === undefined) {
      // build the missing branch in one op
      let v: unknown = value;
      for (let j = parts.length - 1; j >= i; j--) v = { [parts[j].replace(/~1/g, '/').replace(/~0/g, '~')]: v };
      return [{ op: 'add', path: parent, value: v }];
    }
  }
  return [{ op: 'add', path, value }];
}

const isWrapped = (p: unknown): p is { $v: unknown; $mod?: unknown[] } => !!p && typeof p === 'object' && !Array.isArray(p) && '$v' in p;
const modsKept = (p: unknown) => (p && typeof p === 'object' && Array.isArray((p as { $mod?: unknown[] }).$mod) ? { $mod: (p as { $mod: unknown[] }).$mod } : {});

/** a key at time t (replacing the one within half a frame), making the property animated if it was not */
export function keyAtOps(doc: TrammeDoc, path: string, t: number, v: unknown, fps: number): Op[] {
  const cur = getAt(doc, path) as Prop | undefined;
  const keys = keysOf(cur);
  if (!keys) return setAtOps(doc, path, { $k: [{ t, v }], ...modsKept(cur) });
  const half = 0.5 / fps;
  const same = keys.findIndex((k) => Math.abs(k.t - t) < half);
  if (same >= 0) return [{ op: 'replace', path: `${path}/$k/${same}`, value: { ...keys[same], v } }];
  const at = keys.findIndex((k) => k.t > t);
  return [{ op: 'add', path: `${path}/$k/${at < 0 ? '-' : at}`, value: { t, v } }];
}

/** the record button (plan L5): while it is on, a change to a layer's property sets a key at the time, animated or not */
export const autoKey = { on: false };

/** where a layer's property lives in the document, by its name as the picture and the inspector give it: its own
 * ('fill'), a mask's ('masks.<id>.path', by the mask's place in the list) or an effect's ('effects.<id>.<setting>') */
export function layerPropPointer(doc: TrammeDoc, compId: string, id: string, name: string): string {
  const inList = /^(effects|masks)\.([^.]+)\.(.+)$/.exec(name);
  if (!inList) return propPath(compId, id, name);
  const [, list, item, prop] = inList, layer = doc.compositions[compId]?.layers[id];
  const i = ((list === 'masks' ? layer?.masks : layer?.effects) ?? []).findIndex((x) => x.id === item);
  return pointer('compositions', compId, 'layers', id, list, i, 'props', prop);
}

/** edit at time t: a key when animated (or while recording), the static value otherwise (expressions and links are replaced) */
export function editAtOps(doc: TrammeDoc, path: string, v: unknown, t: number, fps: number): Op[] {
  const cur = getAt(doc, path) as Prop | undefined;
  // a point whose axes move on their own (plan L13): each axis written as its own property
  if (cur !== undefined && propKind(cur) === 'split' && Array.isArray(v)) return [0, 1].flatMap((i): Op[] => {
    const ap = `${path}/$xy/${i}`, axis = getAt(doc, ap) as Prop | undefined;
    // a fixed axis is an item of the pair: replaced in place, never added beside it
    if (!keysOf(axis) && !autoKey.on && (axis === undefined || propKind(axis) === 'static') && !isWrapped(axis)) return axis === v[i] ? [] : [{ op: 'replace', path: ap, value: v[i] }];
    return editAtOps(doc, ap, v[i], t, fps);
  });
  if (keysOf(cur)) return keyAtOps(doc, path, snap(t, fps), v, fps);
  if (autoKey.on && path.includes('/layers/') && (cur === undefined || propKind(cur) === 'static')) return keyAtOps(doc, path, snap(t, fps), v, fps);
  if (isWrapped(cur)) return [{ op: 'replace', path: `${path}/$v`, value: v }];
  return setAtOps(doc, path, v);
}

/** a point's axes split apart, or joined again, the motion unchanged (plan L13); nothing when it cannot be */
export function separateOps(doc: TrammeDoc, path: string, fps: number): Op[] {
  const cur = getAt(doc, path) as Prop | undefined, next = cur === undefined ? null : splitProp(cur, fps, doc.tokens);
  return next && next !== cur ? [{ op: 'replace', path, value: next }] : [];
}
export function joinOps(doc: TrammeDoc, path: string, fps: number): Op[] {
  const cur = getAt(doc, path) as Prop | undefined, next = cur === undefined ? null : joinProp(cur, fps, doc.tokens);
  return next !== null && next !== cur ? [{ op: 'replace', path, value: next }] : [];
}
/** the property a row of the timeline stands for: an axis row (`position:x`) belongs to its point */
export const pointName = (name: string) => name.replace(/:(x|y)$/, '');

/** a static value, keeping the modifier stack */
export function fixedOps(doc: TrammeDoc, path: string, v: unknown): Op[] {
  const kept = modsKept(getAt(doc, path));
  return setAtOps(doc, path, '$mod' in kept ? { $v: v, ...kept } : v);
}

/** add a modifier at the end of the property's stack */
export function addModifierOps(doc: TrammeDoc, path: string, mod: Record<string, unknown>, current: unknown): Op[] {
  const cur = getAt(doc, path);
  if (cur === undefined || cur === null || typeof cur !== 'object' || Array.isArray(cur)) return setAtOps(doc, path, { $v: cur ?? current, $mod: [mod] });
  if (Array.isArray((cur as { $mod?: unknown }).$mod)) return [{ op: 'add', path: `${path}/$mod/-`, value: mod }];
  return [{ op: 'add', path: `${path}/$mod`, value: [mod] }];
}

/** remove modifier i; a { $v } left without modifiers goes back to the raw value */
export function removeModifierOps(doc: TrammeDoc, path: string, i: number): Op[] {
  const cur = getAt(doc, path) as { $v?: unknown; $mod: unknown[] };
  if (cur.$mod.length > 1) return [{ op: 'remove', path: `${path}/$mod/${i}` }];
  if (isWrapped(cur)) return [{ op: 'replace', path, value: cur.$v }];
  return [{ op: 'remove', path: `${path}/$mod` }];
}

/** remove one key; the last key leaves its value as a static property */
export function removeKeyOps(doc: TrammeDoc, path: string, index: number): Op[] {
  const keys = keysOf(getAt(doc, path))!;
  if (keys.length <= 1) return [{ op: 'replace', path, value: keys[0].v }];
  return [{ op: 'remove', path: `${path}/$k/${index}` }];
}

export function keyIndexAt(keys: Keyframe[] | null, t: number, fps: number): number {
  if (!keys) return -1;
  const half = 0.5 / fps;
  return keys.findIndex((k) => Math.abs(k.t - t) < half);
}

// ── relative dates ───────────────────────────────────────────
const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
export function ago(iso: string): string {
  const s = (Date.parse(iso) - Date.now()) / 1000;
  if (s > -45) return t('editor.justNow');
  if (s > -3600) return rtf.format(Math.round(s / 60), 'minute');
  if (s > -86400) return rtf.format(Math.round(s / 3600), 'hour');
  if (s > -7 * 86400) return rtf.format(Math.round(s / 86400), 'day');
  return new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: new Date(iso).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}

// ── drawings ─────────────────────────────────────────────────
const natural = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });
/** folder of an asset src ('assets/oeil/01.png' gives 'assets/oeil') */
export const folderOf = (src: string) => (src.includes('/') ? src.slice(0, src.lastIndexOf('/')) : '');
/** image assets of a folder, in natural name order (2 before 10) */
export function imagesIn(doc: TrammeDoc, folder: string): string[] {
  return Object.entries(doc.assets).filter(([, a]) => a.type === 'image' && folderOf(a.src) === folder)
    .sort((a, b) => natural.compare(a[1].src, b[1].src)).map(([id]) => id);
}
/** the shared name of numbered files ('oeil_01.png', 'oeil_02.png' give 'oeil'), or null */
export function commonStem(names: string[]): string | null {
  const stems = names.map((n) => n.replace(/\.[^.]+$/, '').replace(/[-_ .]*\d+$/, '').toLowerCase());
  return stems.length > 1 && stems[0] && stems.every((s) => s === stems[0]) ? stems[0] : null;
}

// ── new layers ───────────────────────────────────────────────

function firstAsset(doc: TrammeDoc, type: string) {
  return Object.entries(doc.assets).find(([, a]) => a.type === type)?.[0] ?? null;
}

export { backdropOf };

/**
 * The colours a new layer takes so that it shows on the composition's background: the
 * project's accent (a fill) and text colour (type), else the first colour of the project that
 * stands out (3:1 for a shape, 4.5:1 for type), else white or near-black, whichever reads.
 */
export function layerColors(doc: TrammeDoc, compId: string): { fill: string; ink: string } {
  return { fill: readableColor(doc, compId, ['accent'], 3, '#2EC4B6'), ink: readableColor(doc, compId, ['text'], 4.5, '#111111') };
}

/** the settings that carry a layer's own ink: a colour there that does not show on the background is replaced at add */
const INK_PROPS = new Set(['color', 'stroke', 'ink']);

/**
 * A new layer's settings made to fit the composition it lands in (plan C7): an ink colour that would
 * not show on its background (a fixed near-black on a dark project, a token the project lacks) taken
 * from the project's text colour, an interface theme matching the background, and the lengths the node
 * declares (`sized`) scaled with the frame. Changes `props` in place and answers it.
 */
export function fitOnAdd(doc: TrammeDoc, compId: string, node: NodeType, props: Record<string, unknown>): Record<string, unknown> {
  const c = doc.compositions[compId], back = backdropOf(doc, compId);
  let ink: string | null = null;
  for (const [k, def] of Object.entries(node.props)) {
    const v = k in props ? props[k] : def.default;
    if ((def.type === 'color' || def.type === 'paint') && INK_PROPS.has(k) && typeof v === 'string') {
      const seen = colourOf(doc, v);
      if (!seen || contrastRatio(seen, back) < 3) props[k] = ink ??= layerColors(doc, compId).ink;
    }
    if (k === 'theme' && def.type === 'enum' && !(k in props) && def.options?.includes('dark') && def.options.includes('light')) props.theme = luminance(back) < 0.2 ? 'dark' : 'light';
  }
  if (node.sized && node.sized.at > 0) {
    const f = Math.min(c.width, c.height) / node.sized.at;
    for (const k of node.sized.props) {
      const def = node.props[k], v = k in props ? props[k] : def?.default;
      const scaled = (x: number) => Math.min(def.max ?? Infinity, Math.max(def.min ?? -Infinity, Math.round(x * f * 100) / 100));
      if (def && typeof v === 'number') props[k] = scaled(v);
      else if (def && Array.isArray(v) && v.every((x) => typeof x === 'number')) props[k] = v.map(scaled);
    }
  }
  return props;
}

/** a new layer of a node type, centred, with sensible defaults, in colours that show on the background */
export function newLayer(doc: TrammeDoc, compId: string, node: NodeType, extra: Partial<Layer> = {}): Layer {
  const c = doc.compositions[compId];
  const center: [number, number] = [c.width / 2, c.height / 2];
  const u = Math.min(c.width, c.height);
  const { fill: color, ink } = layerColors(doc, compId);
  const props: Record<string, unknown> = {};
  switch (node.type) {
    case 'shape.rect': Object.assign(props, { size: [Math.round(u * 0.4), Math.round(u * 0.4)], fill: color }); break;
    case 'shape.ellipse': Object.assign(props, { size: [Math.round(u * 0.4), Math.round(u * 0.4)], fill: color }); break;
    case 'shape.path': Object.assign(props, { fill: color }); break;
    case 'text': case 'text.counter': case 'text.number': {
      const font = firstAsset(doc, 'font');
      Object.assign(props, { size: Math.round(u * 0.09), weight: 700, align: 'center', color: ink, ...(font ? { font } : {}) });
      if (node.type === 'text') props.text = t('panel.text');
      break;
    }
    case 'image': { const img = firstAsset(doc, 'image'); Object.assign(props, { size: [Math.round(u * 0.6), Math.round(u * 0.6)], fit: 'contain', ...(img ? { image: img } : {}) }); break; }
    case 'audio': { const a = firstAsset(doc, 'audio'); if (a) props.audio = a; break; }
    case 'video': { const v = firstAsset(doc, 'video'); Object.assign(props, { size: [c.width, c.height], fit: 'cover', ...(v ? { video: v } : {}) }); break; }
    case 'model.3d': { const m3 = firstAsset(doc, 'model'); Object.assign(props, { height: Math.round(u * 0.6), ...(m3 ? { source: m3 } : {}) }); break; }
  }
  // the node's own example, where its defaults draw nothing (plan C6): a copy, so layers never share it
  if (node.added && typeof node.added === 'object') Object.assign(props, structuredClone(node.added));
  fitOnAdd(doc, compId, node, props);
  const positioned = node.type !== 'group' && node.type !== 'code' && node.type !== 'audio';
  return {
    type: node.type, name: t(node.title),
    ...(positioned ? { transform: { position: center } } : {}),
    ...(node.container ? { children: [] } : {}),
    ...(Object.keys(props).length ? { props } : {}),
    ...extra,
  };
}

/**
 * Layers copied with what they hold, under fresh ids among `into`'s layers (plan C12, K13): each copy's children,
 * clip, layer settings (a matte, a transition's `from`), distribution points and links follow the copies when what
 * they name is copied too; a link shared with a layer left behind is dropped. `from` holds the layers copied (a
 * composition, or a fragment of one); the tops are renamed by `copyName` when given.
 */
export function copiedTrees(from: Pick<Composition, 'layers'>, tops: string[], into: Pick<Composition, 'layers'>, reg: Pick<Registry, 'hasNode' | 'node' | 'hasEffect' | 'effect'>, copyName?: (name: string) => string): { mapping: Map<string, string>; layers: [string, Layer][] } {
  const tree = (id: string): string[] => [id, ...(from.layers[id]?.children ?? []).filter((k) => from.layers[k]).flatMap(tree)];
  const taken: Record<string, unknown> = { ...into.layers };
  const mapping = new Map<string, string>();
  for (const top of tops) for (const lid of tree(top)) { const nid = freshId(taken, lid); taken[nid] = 1; mapping.set(lid, nid); }
  const links = new Map<string, string>(), takenLinks = new Set([...Object.values(into.layers), ...Object.values(from.layers)].map((l) => l.link).filter(Boolean));
  const linkOf = (link: string) => {
    if (!links.has(link)) { let n = 2; while (takenLinks.has(`${link}-${n}`)) n++; takenLinks.add(`${link}-${n}`); links.set(link, `${link}-${n}`); }
    return links.get(link)!;
  };
  // a link is copied only when every layer that shares it is copied too
  const copiedLink = (link: string) => Object.entries(from.layers).every(([id, l]) => l.link !== link || mapping.has(id));
  const remap = (v: unknown) => (typeof v === 'string' && mapping.has(v) ? mapping.get(v) : v);
  const layerProps = (schema: Record<string, { type: string }> | undefined, props: Record<string, unknown> | undefined) => {
    if (!schema || !props) return;
    for (const [k, d] of Object.entries(schema)) if (d.type === 'layer' && k in props) props[k] = remap(props[k]);
  };
  const layers: [string, Layer][] = [];
  for (const [lid, nid] of mapping) {
    const l = structuredClone(from.layers[lid]);
    if (l.children) l.children = l.children.filter((ch) => mapping.has(ch)).map((ch) => mapping.get(ch)!);
    if (l.clip) l.clip = remap(l.clip) as string;
    if (l.link) { if (copiedLink(l.link)) l.link = linkOf(l.link); else delete l.link; }
    if (l.distribute?.layout?.type === 'points') l.distribute.layout.layer = remap(l.distribute.layout.layer) as string;
    if (reg.hasNode(l.type)) layerProps(reg.node(l.type).props, l.props as Record<string, unknown>);
    for (const fx of l.effects ?? []) if (reg.hasEffect(fx.type)) layerProps(reg.effect(fx.type).props, fx.props as Record<string, unknown>);
    if (copyName && tops.includes(lid)) l.name = copyName(layerName(lid, from.layers[lid]));
    layers.push([nid, l]);
  }
  return { mapping, layers };
}

/**
 * Every selected layer copied at once (plan C12): each top layer of the selection with what it holds,
 * its copy just above it in the same stack, the stacking order kept; the links between the layers
 * copied follow the copies (a clip, a matte or another layer setting, a transition's `from`, a
 * distribution's points, a video and its sound linked again to each other), links to a layer left
 * behind stay. One set of operations, so one step to undo; answers the copies of the top layers.
 */
export function duplicateOps(doc: TrammeDoc, compId: string, ids: string[], reg: Pick<Registry, 'hasNode' | 'node' | 'hasEffect' | 'effect'>, copyName: (name: string) => string): { ops: Op[]; copies: string[] } {
  const c = doc.compositions[compId];
  const tops = topLayers(c, ids);
  const { mapping, layers } = copiedTrees(c, tops, c, reg, copyName);
  const ops: Op[] = layers.map(([nid, l]) => ({ op: 'add' as const, path: pointer('compositions', compId, 'layers', nid), value: l }));
  // each copy just above its layer: the stacks as they become, so the indices stay right
  const stacks = new Map<string, string[]>();
  const stackOf = (parent: string | undefined) => { const key = parent ?? ''; if (!stacks.has(key)) stacks.set(key, [...(parent ? c.layers[parent].children! : c.order)]); return stacks.get(key)!; };
  for (const top of tops) {
    const parent = parentOf(c, top) ?? undefined, arr = stackOf(parent), at = arr.indexOf(top) + 1;
    arr.splice(at, 0, mapping.get(top)!);
    const container = parent ? pointer('compositions', compId, 'layers', parent, 'children') : pointer('compositions', compId, 'order');
    ops.push({ op: 'add', path: `${container}/${at}`, value: mapping.get(top)! });
  }
  return { ops, copies: tops.map((id) => mapping.get(id)!) };
}

/** a marker added at a time (the playhead, a click on the ruler), named by its rank: the markers kept in order */
export function addMarkerOps(c: Composition, compId: string, at: number, name: (n: number) => string): Op[] {
  const list = [...(c.markers ?? [])].sort((a, b) => a.t - b.t);
  const id = freshId(Object.fromEntries(list.map((x) => [x.id, 1])), 'marker');
  return [{ op: 'add', path: pointer('compositions', compId, 'markers'), value: [...list, { id, t: at, label: name(list.length + 1) }].sort((a, b) => a.t - b.t) }];
}
