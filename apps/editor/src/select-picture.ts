// Choosing layers in the picture (plan K5): a rectangle dragged over the empty picture chooses what it crosses (dragged
// right to left) or what it holds whole (left to right); clicks choose at the level of the group the person is in;
// "similar" layers are those of the same kind, colour or font.

import { parentOf, staticValue, type Composition, type TrammeDoc, type Vec2 } from '@tramme/core';

export interface Outlined { id: string; pts: Vec2[] }
type Rect = { x: number; y: number; w: number; h: number };

/** the rectangle between two points, whichever way it was dragged */
export const rectBetween = (a: Vec2, b: Vec2): Rect => ({ x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]) });

const inRect = (r: Rect, [x, y]: Vec2) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

/** two segments cross */
function segmentsCross(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const o = (p: Vec2, q: Vec2, r: Vec2) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
}

/** a point inside a polygon (even-odd) */
export function insidePolygon(pts: Vec2[], [x, y]: Vec2): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** a layer's outline (a turned quad) touches the rectangle: a corner of one inside the other, or two sides crossing */
export function touches(r: Rect, pts: Vec2[]): boolean {
  if (pts.some((p) => inRect(r, p))) return true;
  const rc: Vec2[] = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
  if (rc.some((p) => insidePolygon(pts, p))) return true;
  for (let i = 0; i < pts.length; i++) for (let j = 0; j < 4; j++) if (segmentsCross(pts[i], pts[(i + 1) % pts.length], rc[j], rc[(j + 1) % 4])) return true;
  return false;
}

/**
 * What a rectangle dragged from `a` to `b` chooses: dragged left to right, the layers it holds whole; right to left,
 * those it touches. A rectangle smaller than 3 px chooses nothing.
 */
export function marqueeHits(items: Outlined[], a: Vec2, b: Vec2): string[] {
  const r = rectBetween(a, b);
  if (r.w < 3 && r.h < 3) return [];
  const whole = b[0] >= a[0];
  return items.filter(({ pts }) => (whole ? pts.every((p) => inRect(r, p)) : touches(r, pts))).map((x) => x.id);
}

/**
 * The layer a click at a leaf chooses, at the level of the group the person is in (plan K5): its outermost group when
 * in no group, the child of the entered group on the way to it, else (the leaf outside the entered group) its outermost
 * group again, with `left` true.
 */
export function atLevel(c: Composition, leaf: string, entered: string | null): { id: string; left: boolean } {
  const chain = [leaf];
  for (let p = parentOf(c, leaf); p; p = parentOf(c, p)) chain.push(p);
  if (entered) {
    const i = chain.indexOf(entered);
    if (i > 0) return { id: chain[i - 1], left: false };
    return { id: chain.at(-1)!, left: true };
  }
  return { id: chain.at(-1)!, left: false };
}

/** the group entered by a double click on a leaf, from what is chosen: the chosen group holding it, and the child of it on the way */
export function enterGroup(c: Composition, leaf: string, entered: string | null): { entered: string; choose: string } | null {
  const { id } = atLevel(c, leaf, entered);
  if (!c.layers[id]?.children?.length || id === leaf) return null;
  return { entered: id, choose: atLevel(c, leaf, id).id };
}

export type Similar = 'type' | 'color' | 'font';
/** the colour a layer shows most: its fill, its text colour or its own colour */
const colourOf = (l: Composition['layers'][string]) => {
  const p = (l.props ?? {}) as Record<string, unknown>;
  const v = staticValue(p.fill as never) ?? staticValue(p.color as never);
  return typeof v === 'string' ? v.toLowerCase() : null;
};
/** the layers like this one (plan K5): of the same kind, colour or font, in the composition shown, unlocked and shown */
export function similarLayers(doc: TrammeDoc, compId: string, id: string, by: Similar): string[] {
  const c = doc.compositions[compId], l = c.layers[id];
  if (!l) return [];
  const key = (x: Composition['layers'][string]) => (by === 'type' ? x.type : by === 'color' ? colourOf(x) : ((x.props ?? {}) as { font?: unknown }).font ?? null);
  const want = key(l);
  if (want === null || want === undefined) return [id];
  return Object.keys(c.layers).filter((k) => !c.layers[k].locked && c.layers[k].visible !== false && key(c.layers[k]) === want);
}
