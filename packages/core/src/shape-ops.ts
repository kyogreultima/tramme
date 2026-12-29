// Operations between shapes (plan J4): union, subtraction, intersection, exclusion and division of shapes, worked
// on their flattened outlines with polygon-clipping (MIT). A boolean group draws its children's shapes combined,
// the children still there to edit and animate; applied, the result becomes one path, or one per piece.

import polygonClipping, { type MultiPolygon, type Polygon, type Ring } from 'polygon-clipping';
import { drawnPathOf, ellipseOutline } from './arrow-heads.ts';
import { rectCornersOutline, type CornerProps } from './corners.ts';
import { applyMat, layerMatrix } from './math.ts';
import { flattenPath } from './path.ts';
import type { PathValue, Registry } from './registry.ts';
import type { Vec2 } from './types.ts';


export type ShapeOp = 'union' | 'subtract' | 'intersect' | 'exclude' | 'divide';
export const SHAPE_OPS: readonly ShapeOp[] = ['union', 'subtract', 'intersect', 'exclude', 'divide'];

/** a layer's own shape as a path, in its local space, when it is a shape (a rectangle, an ellipse, a path, an outlined node) */
export function shapeOutline(reg: Registry, type: string, props: Record<string, unknown>): PathValue | null {
  // changed by its path modifiers (plan J6): as it is drawn
  if (props.$outline) return props.$outline as PathValue;
  if (type === 'shape.rect') return rectCornersOutline(props as unknown as CornerProps);
  if (type === 'shape.ellipse') return ellipseOutline(props.size as Vec2);
  if (type === 'shape.path') return drawnPathOf(props as never);
  if (!reg.hasNode(type)) return null;
  const node = reg.node(type);
  return node.outline ? node.outline(props as never) : null;
}

/** whether a layer of this type has an outline its path modifiers can change (plan J6): the shapes */
export const takesPathMods = (reg: Registry, type: string): boolean =>
  type === 'shape.rect' || type === 'shape.ellipse' || type === 'shape.path' || (reg.hasNode(type) && !!reg.node(type).outline);

/** a path moved by a layer's transform (its points and tangents) */
export function movedPath(pv: PathValue, transform: Parameters<typeof layerMatrix>[0]): PathValue {
  const m = layerMatrix(transform), lin = [m[0], m[1], m[2], m[3], 0, 0] as typeof m;
  const one = (c: PathValue): PathValue => ({ ...c, v: c.v.map((p) => applyMat(m, p)), i: c.i?.map((t) => applyMat(lin, t)), o: c.o?.map((t) => applyMat(lin, t)), contours: undefined });
  return { ...one(pv), contours: pv.contours?.map(one) };
}

/** a path's area as polygons: its contours flattened, combined by even-odd (a hole is a hole whichever way it runs) */
function areaOf(pv: PathValue): MultiPolygon {
  const rings = [pv, ...(pv.contours ?? [])].filter((c) => c.closed !== false && c.v.length >= 3).map((c) => closeRing(flattenPath({ ...c, closed: true, contours: undefined }, 12)));
  if (!rings.length) return [];
  return rings.slice(1).reduce<MultiPolygon>((acc, r) => polygonClipping.xor(acc, [[r]]), [[rings[0]]]);
}
const closeRing = (pts: Vec2[]): Ring => {
  const r = pts.map(([x, y]) => [x, y] as [number, number]);
  if (r.length && (r[0][0] !== r[r.length - 1][0] || r[0][1] !== r[r.length - 1][1])) r.push([r[0][0], r[0][1]]);
  return r;
};

/** polygons back as a path: each ring a contour, straight between its points */
export function areaPath(area: MultiPolygon): PathValue | null {
  const rings = area.flatMap((poly: Polygon) => poly).map((ring) => ring.slice(0, -1).map(([x, y]) => [Math.round(x * 100) / 100 + 0, Math.round(y * 100) / 100 + 0] as Vec2)).filter((r) => r.length >= 3);
  if (!rings.length) return null;
  return { v: rings[0], closed: true, contours: rings.slice(1).map((v) => ({ v, closed: true })) };
}

/** the pieces shapes cut each other into: each region covered by the same shapes, apart */
function divided(areas: MultiPolygon[]): MultiPolygon[] {
  let pieces: MultiPolygon[] = [];
  for (const a of areas) {
    const next: MultiPolygon[] = [];
    for (const p of pieces) { next.push(polygonClipping.intersection(p, a), polygonClipping.difference(p, a)); }
    const left = pieces.length ? polygonClipping.difference(a, ...pieces) : a;
    next.push(left);
    pieces = next.filter((x) => x.length);
  }
  return pieces.flatMap((m) => m.map((poly) => [poly] as MultiPolygon));
}

/**
 * Shapes combined: the union of them all, the first less the rest, what they all share, what an odd number of them
 * covers, or the pieces they cut each other into. Returns one path (its pieces as contours) and the pieces apart.
 */
export function combineShapes(paths: PathValue[], op: ShapeOp): { path: PathValue | null; pieces: PathValue[] } {
  const areas = paths.map(areaOf).filter((a) => a.length);
  if (!areas.length) return { path: null, pieces: [] };
  let result: MultiPolygon[];
  if (op === 'divide') result = divided(areas);
  else {
    const [first, ...rest] = areas;
    const one = !rest.length ? first
      : op === 'union' ? polygonClipping.union(first, ...rest)
        : op === 'subtract' ? polygonClipping.difference(first, ...rest)
          : op === 'intersect' ? polygonClipping.intersection(first, ...rest)
            : polygonClipping.xor(first, ...rest);
    result = one.map((poly) => [poly] as MultiPolygon);
  }
  const pieces = result.map(areaPath).filter((x): x is PathValue => !!x);
  return { path: areaPath(result.flat()), pieces };
}
