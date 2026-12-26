// What the layer menu does (plan C23), as operations on the document, apart from the interface:
// group and ungroup, lock, the stacking order, reset the transform, replace the media (copy and
// paste are the timeline's own, timeline/shortcuts.ts). Each is one set of operations, one undo.

import { addLayer, isLocked, moveLayer, parentOf, pointer, removeLayer, applyOps, subtree, type Composition, type Layer, type Op, type TrammeDoc } from '@tramme/core';
import { freshId, topLayers } from './model.ts';

/** the stack a layer sits in: its parent's children, or the composition's order at the root */
const stackOf = (c: Composition, parent: string | undefined) => (parent ? c.layers[parent].children ?? [] : c.order);
const holder = (compId: string, parent: string | undefined) => (parent ? pointer('compositions', compId, 'layers', parent, 'children') : pointer('compositions', compId, 'order'));

/** the selected layers (one parent) put into a new group, where the highest of them was; null when they have different parents */
export function groupOps(doc: TrammeDoc, compId: string, ids: string[], name: string): { ops: Op[]; group: string } | null {
  const c = doc.compositions[compId], tops = topLayers(c, ids);
  if (!tops.length) return null;
  const parent = parentOf(c, tops[0]) ?? undefined;
  if (tops.some((id) => (parentOf(c, id) ?? undefined) !== parent)) return null;
  const stack = stackOf(c, parent), ordered = stack.filter((id) => tops.includes(id));
  const group = freshId(c.layers, 'group');
  // the group takes the place of the highest one; the others above it come down into it
  const at = stack.indexOf(ordered.at(-1)!) - (ordered.length - 1);
  const ops: Op[] = [];
  let cur = doc;
  for (const id of ordered) { const o = removeLayer(cur, compId, id).filter((x) => x.path.startsWith(holder(compId, parent))); ops.push(...o); cur = applyOps(cur, o).doc; }
  const add = addLayer(cur, compId, group, { type: 'group', name, children: ordered }, { parent, index: at });
  ops.push(...add);
  return { ops, group };
}

/** a group's layers put back in its place, the group gone; null when the group moves, fades or changes them (they would move) */
export function ungroupOps(doc: TrammeDoc, compId: string, id: string): { ops: Op[]; children: string[] } | null {
  const c = doc.compositions[compId], g = c.layers[id];
  if (!g || g.type !== 'group' || !g.children) return null;
  const tr = g.transform ?? {};
  if (Object.keys(tr).length || g.effects?.length || g.masks?.length || g.blend || g.clip || g.in !== undefined || g.out !== undefined) return null;
  const parent = parentOf(c, id) ?? undefined, at = stackOf(c, parent).indexOf(id);
  const children = [...g.children];
  const ops: Op[] = [{ op: 'remove', path: `${holder(compId, parent)}/${at}` }, { op: 'remove', path: pointer('compositions', compId, 'layers', id) }];
  children.forEach((ch, i) => ops.push({ op: 'add', path: `${holder(compId, parent)}/${at + i}`, value: ch }));
  return { ops, children };
}

/** the selected layers locked, or unlocked when they all are */
export function lockOps(doc: TrammeDoc, compId: string, ids: string[]): Op[] {
  const c = doc.compositions[compId], list = ids.filter((id) => c.layers[id]);
  const all = list.every((id) => c.layers[id].locked);
  return list.map((id) => (all ? { op: 'remove' as const, path: pointer('compositions', compId, 'layers', id, 'locked') } : { op: 'add' as const, path: pointer('compositions', compId, 'layers', id, 'locked'), value: true }));
}

/** the layer locked itself, or inside a locked group (plan K9) */
export function layerLocked(c: Composition, id: string): string | null {
  for (let at: string | null = id; at; at = parentOf(c, at)) if (c.layers[at]?.locked) return at;
  return null;
}

/** why these layers can't be changed: the first locked one, by itself or in a locked group, or on a locked track */
export function lockReason(c: Composition, ids: string[]): { kind: 'layer'; id: string } | { kind: 'track' } | null {
  for (const id of ids) { const at = layerLocked(c, id); if (at) return { kind: 'layer', id: at }; }
  return ids.some((id) => isLocked(c, id)) ? { kind: 'track' } : null;
}

/** every layer of the composition unlocked */
export function unlockAllOps(doc: TrammeDoc, compId: string): Op[] {
  const c = doc.compositions[compId];
  return Object.keys(c.layers).filter((id) => c.layers[id].locked).map((id) => ({ op: 'remove' as const, path: pointer('compositions', compId, 'layers', id, 'locked') }));
}

/** the chosen layers hidden, or shown again when all of them are hidden */
export function hideOps(doc: TrammeDoc, compId: string, ids: string[]): Op[] {
  const c = doc.compositions[compId], list = ids.filter((id) => c.layers[id]);
  const all = list.every((id) => c.layers[id].visible === false);
  return list.map((id) => (all ? { op: 'remove' as const, path: pointer('compositions', compId, 'layers', id, 'visible') } : { op: 'add' as const, path: pointer('compositions', compId, 'layers', id, 'visible'), value: false }));
}

/**
 * The document the preview draws with only these layers (plan K9): the others of the composition hidden, their groups
 * and what is inside them kept. The document itself is never changed.
 */
export function isolatedDoc(doc: TrammeDoc, compId: string, ids: string[]): TrammeDoc {
  const c = doc.compositions[compId];
  if (!c || !ids.some((id) => c.layers[id])) return doc;
  const keep = new Set<string>();
  for (const id of ids.filter((x) => c.layers[x])) {
    subtree(c, id).forEach((x) => keep.add(x));
    for (let at = parentOf(c, id); at; at = parentOf(c, at)) keep.add(at);
  }
  const layers: Composition['layers'] = {};
  for (const [id, l] of Object.entries(c.layers)) layers[id] = keep.has(id) ? l : { ...l, visible: false };
  return { ...doc, compositions: { ...doc.compositions, [compId]: { ...c, layers } } };
}

export type Arrange = 'forward' | 'backward' | 'front' | 'back';

/** the selected layers moved in their own stack: one step up or down, or to its top or bottom, their order among themselves kept */
export function arrangeOps(doc: TrammeDoc, compId: string, ids: string[], how: Arrange): Op[] {
  const c = doc.compositions[compId], tops = topLayers(c, ids), ops: Op[] = [];
  let cur = doc;
  const parents = [...new Set(tops.map((id) => parentOf(c, id) ?? ''))];
  for (const p of parents) {
    const parent = p || undefined, stack = [...stackOf(cur.compositions[compId], parent)];
    const mine = stack.filter((id) => tops.includes(id));
    let next: string[];
    if (how === 'front') next = [...stack.filter((id) => !mine.includes(id)), ...mine];
    else if (how === 'back') next = [...mine, ...stack.filter((id) => !mine.includes(id))];
    else {
      next = [...stack];
      const order = how === 'forward' ? [...mine].reverse() : mine;
      for (const id of order) {
        const i = next.indexOf(id), j = how === 'forward' ? i + 1 : i - 1;
        if (j < 0 || j >= next.length || mine.includes(next[j])) continue;
        [next[i], next[j]] = [next[j], next[i]];
      }
    }
    if (next.every((id, i) => id === stack[i])) continue;
    for (const [i, id] of next.entries()) {
      if (cur.compositions[compId] && stackOf(cur.compositions[compId], parent)[i] === id) continue;
      const o = moveLayer(cur, compId, id, { parent, index: i });
      ops.push(...o); cur = applyOps(cur, o).doc;
    }
  }
  return ops;
}

/** the transform made plain again (no scale, turn, slant, anchor or fade), the place kept */
export function resetTransformOps(doc: TrammeDoc, compId: string, ids: string[]): Op[] {
  const c = doc.compositions[compId], ops: Op[] = [];
  for (const id of ids) {
    const l = c.layers[id];
    if (!l?.transform) continue;
    const kept = l.transform.position === undefined ? {} : { position: structuredClone(l.transform.position) };
    ops.push({ op: 'add', path: pointer('compositions', compId, 'layers', id, 'transform'), value: kept });
  }
  return ops;
}

/** the medium a layer shows: its prop and the asset type it takes (an image, a video, a sound), or null */
export function mediaPropOf(l: Layer): { prop: 'image' | 'video' | 'audio'; type: 'image' | 'video' | 'audio' } | null {
  for (const k of ['image', 'video', 'audio'] as const) if (l.type === k && typeof l.props?.[k] === 'string') return { prop: k, type: k };
  return null;
}

/** another asset of the same kind in the layer's place; its timing, transform and effects stay */
export function replaceMediaOps(doc: TrammeDoc, compId: string, id: string, asset: string): Op[] {
  const l = doc.compositions[compId].layers[id], m = l && mediaPropOf(l);
  if (!m || doc.assets[asset]?.type !== m.type) return [];
  return [{ op: 'add', path: pointer('compositions', compId, 'layers', id, 'props', m.prop), value: asset }];
}
