// "Turn into…" (plan J8): a shape keyed into another one, the basic shapes or another shape of the project. The layer
// becomes a path where it is not one (its paint and stroke kept), keyed with its own outline now and the other's a
// little later; the core makes the two outlines alike as it plays (path-morph.ts).

import { applyOps, Evaluator, setKeyframe, shapeOutline, type Op, type PathValue, type Registry, type TrammeDoc } from '@tramme/core';
import { isShapeLayer } from './shape-ops.ts';

/** how long the change takes, in seconds */
export const MORPH_SECONDS = 0.6;

/** the shapes another can turn into: their kind, or a layer of the project */
export type MorphTarget = { kind: 'node'; type: string; title: string } | { kind: 'layer'; id: string };

/** whether the layer can be turned into another shape (a shape drawn from an outline, not a group of them) */
export const canMorph = (doc: TrammeDoc, compId: string, id: string, reg: Registry): boolean => {
  const l = doc.compositions[compId]?.layers[id];
  return !!l && l.type !== 'shape.boolean' && isShapeLayer(reg, l.type);
};

/** the basic shapes: the rectangle, the ellipse, the shapes drawn from an outline (their kinds) */
export const basicShapes = (reg: Registry): string[] => ['shape.rect', 'shape.ellipse', ...reg.listNodes().filter((n) => n.outline && !n.shapeChildren && n.category === 'Shapes').map((n) => n.type)]
  .filter((x, k, all) => reg.hasNode(x) && all.indexOf(x) === k);

/** the basic shapes and the project's other shapes in this composition */
export function morphTargets(doc: TrammeDoc, compId: string, id: string, reg: Registry): MorphTarget[] {
  const basics = basicShapes(reg).map((type): MorphTarget => ({ kind: 'node', type, title: reg.node(type).title }));
  const c = doc.compositions[compId];
  const layers = Object.keys(c?.layers ?? {}).filter((x) => x !== id && canMorph(doc, compId, x, reg)).map((x): MorphTarget => ({ kind: 'layer', id: x }));
  return [...basics, ...layers];
}

/** an outline's box */
function boxOf(pv: PathValue): { cx: number; cy: number; w: number; h: number } {
  const pts = [pv, ...(pv.contours ?? [])].flatMap((c) => c.v);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
}

/** the target's outline in the layer's own space: a basic shape at the layer's size, another layer's outline as it is now (around its own middle) */
function targetOutline(doc: TrammeDoc, compId: string, reg: Registry, t: number, target: MorphTarget, size: [number, number]): PathValue | null {
  if (target.kind === 'node') {
    const node = reg.node(target.type), props = Object.fromEntries(Object.entries(node.props).map(([k, d]) => [k, d.default]));
    return shapeOutline(reg, target.type, { ...props, size });
  }
  const L = new Evaluator(doc, reg).layerAt(target.id, t, compId);
  return shapeOutline(reg, L.layer.type, L.props);
}

/** the layer keyed from its outline now into the target's, MORPH_SECONDS later: a path from now on */
export function morphOps(doc: TrammeDoc, compId: string, id: string, reg: Registry, t: number, target: MorphTarget): Op[] | null {
  if (!canMorph(doc, compId, id, reg)) return null;
  const c = doc.compositions[compId], l = c.layers[id];
  const L = new Evaluator(doc, reg).layerAt(id, t, compId);
  const from = shapeOutline(reg, l.type, L.props);
  if (!from?.v.length) return null;
  const box = boxOf(from), to = targetOutline(doc, compId, reg, t, target, [Math.max(1, Math.round(box.w)), Math.max(1, Math.round(box.h))]);
  if (!to?.v.length) return null;
  const ops: Op[] = [];
  let cur = doc;
  // not a path yet: made one, its paint, stroke and trim kept (what a path has too), its outline as it is now
  if (l.type !== 'shape.path') {
    const path = reg.node('shape.path').props, kept = Object.fromEntries(Object.entries(l.props ?? {}).filter(([k]) => k in path && k !== 'path'));
    const made: Op[] = [
      { op: 'replace', path: `/compositions/${compId}/layers/${id}/type`, value: 'shape.path' },
      { op: l.props ? 'replace' : 'add', path: `/compositions/${compId}/layers/${id}/props`, value: { ...kept, path: from } },
    ];
    ops.push(...made); cur = applyOps(cur, made).doc;
  }
  const end = Math.min(c.duration, t + MORPH_SECONDS);
  for (const [at, v] of [[t, from], [end, to]] as const) { const k = setKeyframe(cur, compId, id, 'path', at, v, at === t ? [0.65, 0, 0.35, 1] : undefined); ops.push(...k); cur = applyOps(cur, k).doc; }
  return ops;
}
