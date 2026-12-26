// Two layers joined by an arrow or a line whose ends follow them (plan J1.3): the new layer above the higher of the
// two, in their group, its ends held to them (the startLayer and endLayer props, laid by core's linkEnds).

import { addLayer, parentOf, staticValue, type Op, type TrammeDoc, type Vec2 } from '@tramme/core';
import { freshId } from './model.ts';

/** whether two layers can be joined: two layers of the same group */
export function canLink(doc: TrammeDoc, compId: string, ids: string[]): boolean {
  const c = doc.compositions[compId];
  return ids.length === 2 && ids[0] !== ids[1] && ids.every((id) => !!c?.layers[id]) && parentOf(c, ids[0]) === parentOf(c, ids[1]);
}

/** the ops that join `from` to `to` with an arrow or a line, and the new layer's id */
export function linkLayersOps(doc: TrammeDoc, compId: string, [from, to]: string[], type: 'shape.arrow' | 'shape.line', name: string): { ops: Op[]; id: string } {
  const c = doc.compositions[compId], parent = parentOf(c, from);
  const list = parent ? c.layers[parent].children ?? [] : c.order;
  const id = freshId(c.layers, type === 'shape.arrow' ? 'arrow' : 'line');
  // placed between the two, so its own handles and box sit where it is drawn
  const pos = (x: string): Vec2 => { const v = staticValue(c.layers[x].transform?.position); return Array.isArray(v) ? v as Vec2 : [0, 0]; };
  const [a, b] = [pos(from), pos(to)];
  const index = Math.max(list.indexOf(from), list.indexOf(to)) + 1;
  return { id, ops: addLayer(doc, compId, id, { type, name, ...(c.layers[from].in !== undefined ? { in: c.layers[from].in } : {}), transform: { position: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }, props: { startLayer: from, endLayer: to } }, { parent: parent ?? undefined, index }) };
}
