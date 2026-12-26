// Operations between shapes from the editor (plan J4): chosen shapes put into a boolean group that combines them,
// live; a boolean group applied, its result made one path, or one per piece for a division.

import { addLayer, combineShapes, Evaluator, movedPath, parentOf, removeLayer, shapeOutline, staticValue, applyOps, type Op, type PathValue, type Registry, type ShapeOp, type TrammeDoc } from '@tramme/core';
import { groupOps } from './layer-ops.ts';
import { freshId } from './model.ts';

/** whether a layer is a shape that can be combined */
export const isShapeLayer = (reg: Registry, type: string): boolean =>
  type === 'shape.rect' || type === 'shape.ellipse' || type === 'shape.path' || (reg.hasNode(type) && !!reg.node(type).outline && !reg.node(type).shapeChildren) || type === 'shape.boolean';

/** whether these layers can be combined: two shapes or more, of one group */
export function canCombine(doc: TrammeDoc, compId: string, ids: string[], reg: Registry): boolean {
  const c = doc.compositions[compId];
  return ids.length >= 2 && ids.every((id) => c?.layers[id] && isShapeLayer(reg, c.layers[id].type)) && new Set(ids.map((id) => parentOf(c, id))).size === 1;
}

const PAINT_KEYS = ['fill', 'stroke', 'strokeWidth'] as const;

/** the chosen shapes put into a boolean group doing `op`, painted as the top one was */
export function combineOps(doc: TrammeDoc, compId: string, ids: string[], op: ShapeOp, name: string): { ops: Op[]; id: string } | null {
  const made = groupOps(doc, compId, ids, name);
  if (!made) return null;
  const c = doc.compositions[compId], parent = parentOf(c, ids[0]);
  const stack = parent ? c.layers[parent].children ?? [] : c.order;
  const top = [...stack].reverse().find((x) => ids.includes(x))!;
  const paint = Object.fromEntries(PAINT_KEYS.map((k) => [k, staticValue(c.layers[top].props?.[k])]).filter(([, v]) => v !== undefined));
  const ops = made.ops.map((o) => (o.op === 'add' && o.path.endsWith(`/layers/${made.group}`) ? { ...o, value: { ...(o.value as object), type: 'shape.boolean', props: { op, ...paint } } } : o));
  return { ops, id: made.group };
}

/** a boolean group made one path where it stands now, or one path per piece for a division */
export function applyCombineOps(doc: TrammeDoc, compId: string, id: string, reg: Registry, t: number, name: (k: number) => string): { ops: Op[]; ids: string[] } | null {
  const c = doc.compositions[compId], l = c.layers[id];
  if (!l || l.type !== 'shape.boolean') return null;
  const L = new Evaluator(doc, reg).layerAt(id, t, compId);
  const paths = L.children.map((ch) => { const o = shapeOutline(reg, ch.layer.type, ch.props); return o ? movedPath(o, ch.transform) : null; }).filter((x): x is PathValue => !!x);
  const { path, pieces } = combineShapes(paths, (L.props.op as ShapeOp) ?? 'union');
  const results = L.props.op === 'divide' ? pieces : path ? [path] : [];
  const parent = parentOf(c, id) ?? undefined, stack = parent ? c.layers[parent].children ?? [] : c.order, at = stack.indexOf(id);
  const keep = Object.fromEntries(Object.entries(l.props ?? {}).filter(([k]) => k !== 'op'));
  const ops: Op[] = removeLayer(doc, compId, id);
  let cur = applyOps(doc, ops).doc;
  const ids: string[] = [];
  results.forEach((pv, k) => {
    const nid = freshId(cur.compositions[compId].layers, 'path');
    const add = addLayer(cur, compId, nid, { type: 'shape.path', name: name(k), ...(l.transform ? { transform: l.transform } : {}), ...(l.in !== undefined ? { in: l.in } : {}), ...(l.out !== undefined ? { out: l.out } : {}), props: { ...keep, path: pv } }, { parent, index: at + k });
    ops.push(...add); cur = applyOps(cur, add).doc; ids.push(nid);
  });
  return { ops, ids };
}
