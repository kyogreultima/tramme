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
    const bounds = L.node.bounds?.(L.props, host) ?? (L.node.render.canvas2d ? { x: 0, y: 0, w: c.width, h: c.height } : null);
    if (!bounds) return null;
    return { matrix: parent.multiply(localMatrix(L.transform)), parent, bounds, layer: L };
  } catch { return null; }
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
