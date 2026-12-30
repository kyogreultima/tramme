// Three variants of a layer (plan R6.2): the assistant proposes them as new layers named after it (`<id>~v1`,
// `<id>~v2`, ...); the editor shows them side by side and one is kept in the layer's place, under its id and name
// (the others never enter the film).

import { applyOps, pointer, removeLayer, type Op, type TrammeDoc } from '@tramme/core';
import { restOps } from './proposal-parts.ts';
import { takeLayer } from './version-compare.ts';

export interface VariantSet { of: string; name: string; variants: string[] }
const VARIANT = /^(.+)~v(\d+)$/;

/** the layers of `compId` whose variants the proposal adds, with them in their order */
export function variantSets(before: TrammeDoc, after: TrammeDoc, compId: string): VariantSet[] {
  const a = before.compositions[compId], b = after.compositions[compId];
  if (!a || !b) return [];
  const sets = new Map<string, string[]>();
  for (const id of Object.keys(b.layers)) {
    const m = VARIANT.exec(id);
    if (!m || a.layers[id] || !a.layers[m[1]]) continue;
    sets.set(m[1], [...(sets.get(m[1]) ?? []), id]);
  }
  return [...sets].filter(([, v]) => v.length > 1).map(([of, v]) => ({ of, name: a.layers[of].name ?? of, variants: v.sort((x, y) => Number(VARIANT.exec(x)![2]) - Number(VARIANT.exec(y)![2])) }));
}

/** where a layer sits: its group's children, or the composition's order */
function slot(doc: TrammeDoc, compId: string, id: string): string {
  const c = doc.compositions[compId];
  const parent = Object.entries(c.layers).find(([, l]) => l.children?.includes(id));
  return parent ? pointer('compositions', compId, 'layers', parent[0], 'children', String(parent[1].children!.indexOf(id))) : pointer('compositions', compId, 'order', String(c.order.indexOf(id)));
}

/**
 * The changes that keep variant `vid` in the place of layer `of`: what else the proposal does to the project (its
 * colours, its media) and the variant with what it holds, then put under the layer's id and name; the layers the
 * original held that the variant does not are taken out.
 */
export function keepVariantOps(doc: TrammeDoc, after: TrammeDoc, compId: string, of: string, vid: string, ops: Op[]): Op[] {
  const was = doc.compositions[compId]?.layers[of];
  if (!was || !after.compositions[compId]?.layers[vid]) return [];
  const added = new Set(Object.keys(after.compositions[compId].layers).filter((id) => !doc.compositions[compId].layers[id]));
  const out: Op[] = [];
  let d = doc;
  const step = (more: Op[]) => { d = applyOps(d, more).doc; out.push(...more); };
  step(restOps(ops, compId, added));
  step(takeLayer(d, after, compId, vid));
  const value = { ...d.compositions[compId].layers[vid], name: was.name ?? of };
  step([{ op: 'remove', path: slot(d, compId, vid) }, { op: 'remove', path: pointer('compositions', compId, 'layers', vid) }]);
  step([{ op: 'replace', path: pointer('compositions', compId, 'layers', of), value }]);
  for (const child of was.children ?? []) if (!value.children?.includes(child) && d.compositions[compId].layers[child]) step(removeLayer(d, compId, child));
  return out;
}
