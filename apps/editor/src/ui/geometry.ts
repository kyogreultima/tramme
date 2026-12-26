// Where a layer is on the picture (plan C23): its world matrix and its own box at a time, as the
// viewport draws its handles and the layer menu aligns it. Shared by both.

import { DEFAULT_PERSPECTIVE, isTilted, staticValue, tiltQuad, type Composition, type EvaluatedLayer, type Rect, type Vec2 } from '@tramme/core';
import { localMatrix } from '@tramme/render';
import { parentOf } from '../model.ts';
import { preview } from '../preview.ts';

export interface Geo { matrix: DOMMatrix; parent: DOMMatrix; bounds: Rect; layer: EvaluatedLayer }

/** world matrix and local bounds of a layer at time t */
export function geometry(layerAt: (id: string) => EvaluatedLayer | null, c: Composition, id: string, t: number): Geo | null {
  if (!preview.renderer) return null;
  let parent = new DOMMatrix();
  const chain: string[] = [];
  for (let p = parentOf(c, id); p; p = parentOf(c, p)) chain.unshift(p);
  try {
    for (const p of chain) {
      const layer = layerAt(p);
      if (!layer) return null;
      parent = parent.multiply(localMatrix(layer.transform));
    }
    const L = layerAt(id);
    if (!L) return null;
    const host = preview.renderer.hostFactory({ t, frame: Math.round(t * c.fps) })(id);
    const matrix = parent.multiply(localMatrix(L.transform));
    // a group: the box around its children, in its own space (plan K5), so it can be chosen, moved, scaled and turned in the picture
    const bounds = L.node.bounds?.(L.props, host) ?? (L.node.render.canvas2d ? { x: 0, y: 0, w: c.width, h: c.height } : childrenBox(layerAt, c, id, t, matrix));
    if (!bounds) return null;
    return { matrix, parent, bounds, layer: L };
  } catch { return null; }
}

/** the box around a group's children, in the group's space: none when it has none drawn */
function childrenBox(layerAt: (id: string) => EvaluatedLayer | null, c: Composition, id: string, t: number, matrix: DOMMatrix): Rect | null {
  const kids = c.layers[id]?.children ?? [];
  if (!kids.length) return null;
  const inv = matrix.inverse(), xs: number[] = [], ys: number[] = [];
  for (const k of kids) {
    if (c.layers[k]?.visible === false) continue;
    const g = geometry(layerAt, c, k, t);
    if (!g) continue;
    for (const p of outline(g, c)) { const q = inv.transformPoint(new DOMPoint(p[0], p[1])); xs.push(q.x); ys.push(q.y); }
  }
  if (!xs.length) return null;
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

export const corners = (b: Rect): Vec2[] => [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]];
export const apply = (m: DOMMatrix, [x, y]: Vec2): Vec2 => { const p = m.transformPoint(new DOMPoint(x, y)); return [p.x, p.y]; };
export const poly = (pts: Vec2[]) => pts.map((p) => p.join(',')).join(' ');

/** where a layer's box lands on the stage: through its 2D matrix, or its projected quad when it is turned around x or y */
export function outline(g: Geo, c: Composition): Vec2[] {
  if (isTilted(g.layer.transform)) {
    const q = tiltQuad(g.bounds, g.layer.transform, [g.parent.a, g.parent.b, g.parent.c, g.parent.d, g.parent.e, g.parent.f], Number(staticValue(c.camera?.perspective)) || DEFAULT_PERSPECTIVE);
    if (q) return q;
  }
  return corners(g.bounds).map((p) => apply(g.matrix, p));
}


/** the box a layer covers on the picture, through its parents (its outline's extent); null when it draws nothing of its own */
export function worldBox(layerAt: (id: string) => EvaluatedLayer | null, c: Composition, id: string, t: number): Rect | null {
  const g = geometry(layerAt, c, id, t);
  if (!g) return null;
  const pts = outline(g, c), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

/** the box several layers cover on the picture together (plan K13), or undefined when none draws */
export function boxOfLayers(layerAt: (id: string) => EvaluatedLayer | null, c: Composition, ids: string[], t: number): Rect | undefined {
  const boxes = ids.map((id) => worldBox(layerAt, c, id, t)).filter((b): b is Rect => !!b);
  if (!boxes.length) return undefined;
  const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
}
