// "Put in a shape" (plan J10): an image or a video seen through a shape. A shape the size of its frame is made where
// it stands, hidden, and clips it (a hidden layer still cuts another); the two are grouped, so they move together.

import { addLayer, applyOps, Evaluator, type Op, type Registry, type Transform, type TrammeDoc, type Vec2 } from '@tramme/core';
import { groupOps } from './layer-ops.ts';
import { freshId, parentOf } from './model.ts';

/** whether the layer is a picture or a film not yet cut by another */
export const canPutInShape = (doc: TrammeDoc, compId: string, id: string): boolean => {
  const l = doc.compositions[compId]?.layers[id];
  return !!l && (l.type === 'image' || l.type === 'video') && !l.clip;
};

/** the shape made (of `type`, at the frame's size, where the picture stands), the picture clipped by it, both grouped */
export function putInShapeOps(doc: TrammeDoc, compId: string, id: string, reg: Registry, type: string, t: number, names: { shape: string; group: string }): { ops: Op[]; group: string } | null {
  if (!canPutInShape(doc, compId, id) || !reg.hasNode(type)) return null;
  const c = doc.compositions[compId], l = c.layers[id];
  let box: { x: number; y: number; w: number; h: number } | null = null;
  try { const L = new Evaluator(doc, reg).layerAt(id, t, compId); box = L.node.bounds?.(L.props, {} as never) ?? null; } catch { box = null; }
  if (!box || box.w <= 0 || box.h <= 0) return null;
  const node = reg.node(type), defaults = Object.fromEntries(Object.entries(node.props).map(([k, d]) => [k, d.default]));
  const shape = freshId(c.layers, 'shape'), parent = parentOf(c, id) ?? undefined;
  const stack = parent ? c.layers[parent].children ?? [] : c.order;
  // the shape just above the picture, in the same place (its middle on the frame's), its size the frame's
  const mid: Vec2 = [box.x + box.w / 2, box.y + box.h / 2];
  const transform: Transform = { ...(l.transform ?? {}), ...(mid[0] || mid[1] ? { anchor: [-mid[0], -mid[1]] as Vec2 } : {}) };
  const add = addLayer(doc, compId, shape, { type, name: names.shape, visible: false, transform, props: { ...('size' in defaults ? { size: [Math.round(box.w), Math.round(box.h)] } : {}) } }, { parent, index: stack.indexOf(id) + 1 });
  const ops: Op[] = [...add, { op: 'add', path: `/compositions/${compId}/layers/${id}/clip`, value: shape }];
  const cur = applyOps(doc, ops).doc;
  const grouped = groupOps(cur, compId, [id, shape], names.group);
  if (!grouped) return null;
  return { ops: [...ops, ...grouped.ops], group: grouped.group };
}
