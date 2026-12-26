// Copying and pasting layers (plan K13): what a copy keeps (the layers chosen with what they hold, where they sat,
// the box they made in the picture), and the layers a paste adds: fresh ids, their links followed, at the same place
// or about a point, at the playhead or at their own times.

import { applyOps, parentOf, pointer, shiftLayerValues, type Layer, type Op, type Registry, type TrammeDoc, type Vec2 } from '@tramme/core';
import { copiedTrees, topLayers } from './model.ts';

/** what a copy keeps: the layers chosen (tops) with everything they hold, their parents, and the box they made */
export interface Fragment {
  tramme: 'layers/1';
  compId: string;
  tops: string[];
  /** each top's group in the composition it was copied from (none: the composition itself) */
  parents: Record<string, string | null>;
  layers: Record<string, Layer>;
  /** the box the tops made in the picture when copied (composition px), when known */
  box?: { x: number; y: number; w: number; h: number };
}

/** the chosen layers as a fragment: the tops of the selection with what they hold; a link shared with a layer left behind is dropped */
export function fragmentOf(doc: TrammeDoc, compId: string, ids: string[], box?: Fragment['box']): Fragment | null {
  const c = doc.compositions[compId];
  const tops = topLayers(c, ids.filter((id) => c.layers[id]));
  if (!tops.length) return null;
  const layers: Record<string, Layer> = {};
  const walk = (id: string) => { layers[id] = structuredClone(c.layers[id]); for (const k of c.layers[id].children ?? []) if (c.layers[k]) walk(k); };
  tops.forEach(walk);
  for (const l of Object.values(layers)) if (l.link && Object.entries(c.layers).some(([id, x]) => x.link === l.link && !layers[id])) delete l.link;
  return { tramme: 'layers/1', compId, tops, parents: Object.fromEntries(tops.map((id) => [id, parentOf(c, id)])), layers, ...(box ? { box } : {}) };
}

/** a layer moved by d in its parent's space: its position, still or keyed */
function movedBy(l: Layer, d: Vec2): Layer {
  if (!d[0] && !d[1]) return l;
  // no position of its own: at the origin, where it is moved from
  const p = (l.transform?.position ?? [0, 0]) as unknown;
  const add = (v: unknown) => (Array.isArray(v) && v.length >= 2 ? [+(v[0] + d[0]).toFixed(3), +(v[1] + d[1]).toFixed(3), ...v.slice(2)] : v);
  let next: unknown = p;
  if (Array.isArray(p)) next = add(p);
  else if (typeof p === 'object' && p && Array.isArray((p as { $k?: unknown[] }).$k)) next = { ...(p as object), $k: (p as { $k: { v: unknown }[] }).$k.map((k) => ({ ...k, v: add(k.v) })) };
  else if (typeof p === 'object' && p && '$v' in (p as object)) next = { ...(p as object), $v: add((p as { $v: unknown }).$v) };
  return { ...l, transform: { ...l.transform, position: next as never } };
}

export interface PasteHow {
  /** the playhead: the earliest pasted layer starts there (none: the layers keep their own times) */
  time?: number;
  /** a point of the picture the fragment's box is centred on (none: the same place) */
  at?: Vec2;
}

/**
 * The layers a fragment adds to a composition: copies under fresh ids, each top in its own group when the fragment
 * comes from this composition and the group is still there, else on top of the stack; moved to the playhead and
 * about a point as asked. Answers the copies of the tops.
 */
export function pasteFragmentOps(doc: TrammeDoc, compId: string, f: Fragment, reg: Pick<Registry, 'hasNode' | 'node' | 'hasEffect' | 'effect'>, how: PasteHow = {}): { ops: Op[]; copies: string[] } {
  const c = doc.compositions[compId];
  const { mapping, layers } = copiedTrees({ layers: f.layers }, f.tops, c, reg);
  const all = Object.values(f.layers), earliest = Math.min(...f.tops.map((id) => f.layers[id].in ?? 0));
  const dt = how.time === undefined || !all.length ? 0 : how.time - earliest;
  const parentHere = (top: string) => { const p = f.parents[top]; return f.compId === compId && p && c.layers[p]?.children ? p : null; };
  // about a point: the box's middle there, for the tops that sit at the composition's level
  const d: Vec2 = how.at && f.box ? [how.at[0] - (f.box.x + f.box.w / 2), how.at[1] - (f.box.y + f.box.h / 2)] : [0, 0];
  const topsNew = new Set(f.tops.map((id) => mapping.get(id)!));
  const ops: Op[] = [];
  for (const [nid, l0] of layers) {
    let l = dt ? shiftLayerValues(l0, dt) : l0;
    // its in and out points moved with its keys (a layer from the start starts at the playhead)
    if (dt) l = { ...l, in: +((l0.in ?? 0) + dt).toFixed(6), ...(l0.out !== undefined ? { out: +(l0.out + dt).toFixed(6) } : {}) };
    const old = [...mapping].find(([, n]) => n === nid)![0];
    if (topsNew.has(nid) && !parentHere(old)) l = movedBy(l, d);
    ops.push({ op: 'add', path: pointer('compositions', compId, 'layers', nid), value: l });
  }
  let cur = applyOps(doc, ops).doc;
  for (const top of f.tops) {
    const p = parentHere(top), container = p ? pointer('compositions', compId, 'layers', p, 'children') : pointer('compositions', compId, 'order');
    const o: Op = { op: 'add', path: `${container}/-`, value: mapping.get(top)! };
    ops.push(o);
    cur = applyOps(cur, [o]).doc;
  }
  // the composition long enough for what was pasted
  const end = Math.max(0, ...layers.filter(([, l]) => l.out !== undefined).map(([, l]) => l.out! + dt));
  if (end > cur.compositions[compId].duration + 1e-9 && how.time !== undefined) ops.push({ op: 'replace', path: pointer('compositions', compId, 'duration'), value: +end.toFixed(6) });
  return { ops, copies: f.tops.map((id) => mapping.get(id)!) };
}
