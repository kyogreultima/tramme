// Two versions side by side (plan S8.2): the layers of an older version that the film no longer has, or has changed,
// and one of them taken back into the film as it is now, with what it needs (its media, its composition) and nothing else.

import { pointer, type Layer, type Op, type TrammeDoc } from '@tramme/core';

/** a layer of the older version the film now lacks (`gone`) or holds otherwise (`changed`) */
export interface LayerDiff { id: string; name: string; state: 'gone' | 'changed' }

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** the composition of `now` where a layer of `old`'s composition `compId` goes back: the same one, or the main one */
export const targetComp = (now: TrammeDoc, compId: string) => (now.compositions[compId] ? compId : now.root);

/** the layers of the older version's composition that differ from the film now, in the older version's order */
export function changedLayers(now: TrammeDoc, old: TrammeDoc, compId = old.root): LayerDiff[] {
  const from = old.compositions[compId], to = now.compositions[targetComp(now, compId)];
  if (!from) return [];
  const out: LayerDiff[] = [];
  for (const id of from.order) {
    const layer = from.layers[id];
    if (!layer) continue;
    const here = to.layers[id];
    if (!here) out.push({ id, name: layer.name ?? id, state: 'gone' });
    else if (!same(here, layer)) out.push({ id, name: layer.name ?? id, state: 'changed' });
  }
  return out;
}

/** every string held by a value, however deep (a layer's props name its media and its composition by id) */
function strings(v: unknown, out: Set<string> = new Set()): Set<string> {
  if (typeof v === 'string') out.add(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => strings(x, out));
  return out;
}

/**
 * The changes that take layer `id` of the older version's composition `compId` back into the film: the layer put
 * in place of the one that bears its id, or added where it stood in the older order; the layers of a group it holds,
 * the media and compositions it names that the film no longer has, added with it (a nested composition's own needs
 * too); a clipping layer the film no longer has let go, so the layer stands on its own.
 */
export function takeLayer(now: TrammeDoc, old: TrammeDoc, compId: string, id: string): Op[] {
  const from = old.compositions[compId];
  if (!from?.layers[id]) return [];
  const comp = targetComp(now, compId), to = now.compositions[comp];
  // the layers already placed in the film: at the top, or in a group (other than the one taken back)
  const placed = new Set([...to.order, ...Object.entries(to.layers).flatMap(([lid, l]) => (lid === id ? [] : l.children ?? []))]);
  const layers = new Map<string, Layer>(), assets = new Set<string>(), comps = new Set<string>();
  const need = (v: unknown) => {
    for (const s of strings(v)) {
      if (old.assets[s] && !now.assets[s]) assets.add(s);
      else if (old.compositions[s] && !now.compositions[s] && !comps.has(s)) { comps.add(s); need(old.compositions[s]); }
    }
  };
  // the layer, and the layers of a group it holds that the film lacks (the ones the film has elsewhere stay there)
  const bring = (lid: string) => {
    const layer = from.layers[lid];
    const children = layer.children?.filter((c) => from.layers[c] && (!to.layers[c] || !placed.has(c)));
    children?.filter((c) => !to.layers[c]).forEach(bring);
    layers.set(lid, { ...layer, ...(children ? { children } : {}) });
  };
  bring(id);
  for (const [lid, layer] of layers) {
    need({ ...layer, children: undefined, clip: undefined });
    // a clipping layer neither in the film nor brought with it: let go
    if (layer.clip && !to.layers[layer.clip] && !layers.has(layer.clip)) layers.set(lid, (({ clip: _clip, ...rest }) => rest)(layer));
  }
  const ops: Op[] = [];
  for (const a of assets) ops.push({ op: 'add', path: pointer('assets', a), value: old.assets[a] });
  for (const c of comps) ops.push({ op: 'add', path: pointer('compositions', c), value: old.compositions[c] });
  for (const [lid, layer] of [...layers].reverse()) {
    if (lid !== id) ops.push({ op: 'add', path: pointer('compositions', comp, 'layers', lid), value: layer });
  }
  const value = layers.get(id)!;
  if (to.layers[id]) ops.push({ op: 'replace', path: pointer('compositions', comp, 'layers', id), value });
  else {
    ops.push({ op: 'add', path: pointer('compositions', comp, 'layers', id), value });
    // where it stood: after the nearest layer before it in the older order that the film still has
    const before = from.order.slice(0, from.order.indexOf(id)).reverse().find((x) => to.order.includes(x));
    const at = before === undefined ? 0 : to.order.indexOf(before) + 1;
    ops.push({ op: 'add', path: pointer('compositions', comp, 'order', at >= to.order.length ? '-' : String(at)), value: id });
  }
  return ops;
}
