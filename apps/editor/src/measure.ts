// Measuring in the picture (plan K19): with Alt held, the gaps between the chosen layers and the layer under the pointer
// (or the frame), the pointer's place in the composition, and a position copied from one layer and pasted on others.

import type { Composition, Op, Rect, Registry, TrammeDoc, Vec2 } from '@tramme/core';
import { editAtOps, propPath } from './model.ts';

export interface Gap { from: Vec2; to: Vec2; length: number; axis: 'x' | 'y' }

const mid = (a: number, b: number) => (a + b) / 2;

/** one axis: the gaps between a and b along it, drawn at `across` (the middle of where they face each other) */
function along(a0: number, a1: number, b0: number, b1: number, across: number, axis: 'x' | 'y'): Gap[] {
  const at = (from: number, to: number): Gap => ({ axis, length: Math.abs(to - from), from: axis === 'x' ? [from, across] : [across, from], to: axis === 'x' ? [to, across] : [across, to] });
  // apart: the one gap between them
  if (b0 >= a1) return [at(a1, b0)];
  if (a0 >= b1) return [at(b1, a0)];
  // one inside the other: the gaps between their edges, on both sides
  if ((b0 <= a0 && b1 >= a1) || (a0 <= b0 && a1 >= b1)) return [at(Math.min(a0, b0), Math.max(a0, b0)), at(Math.min(a1, b1), Math.max(a1, b1))].filter((g) => g.length > 0);
  // overlapping without one holding the other: nothing to measure along this axis
  return [];
}

/** the gaps from box a (the chosen layers) to box b (the layer under the pointer, or the frame), each with its length */
export function measureGaps(a: Rect, b: Rect): Gap[] {
  const ax1 = a.x + a.w, ay1 = a.y + a.h, bx1 = b.x + b.w, by1 = b.y + b.h;
  // drawn across the middle of where they face each other, or of the chosen box when they do not
  const y = Math.max(a.y, b.y) < Math.min(ay1, by1) ? mid(Math.max(a.y, b.y), Math.min(ay1, by1)) : mid(a.y, ay1);
  const x = Math.max(a.x, b.x) < Math.min(ax1, bx1) ? mid(Math.max(a.x, b.x), Math.min(ax1, bx1)) : mid(a.x, ax1);
  // one above the other: only the gap between them, not their edges along the other axis (and the same side by side)
  const apartX = b.x >= ax1 || a.x >= bx1, apartY = b.y >= ay1 || a.y >= by1;
  return [...(apartY && !apartX ? [] : along(a.x, ax1, b.x, bx1, y, 'x')), ...(apartX && !apartY ? [] : along(a.y, ay1, b.y, by1, x, 'y'))];
}

/** the frame of a composition as a box */
export const frameRect = (c: Pick<Composition, 'width' | 'height'>): Rect => ({ x: 0, y: 0, w: c.width, h: c.height });

/** a position copied from a layer, for pasting on others (the session's; the system clipboard gets it as text too) */
export const copiedPosition: { value: Vec2 | null } = { value: null };

/** "x, y" as the clipboard carries it, and back */
export const positionText = (p: Vec2) => `${Math.round(p[0] * 100) / 100}, ${Math.round(p[1] * 100) / 100}`;
export function parsePosition(text: string): Vec2 | null {
  const m = /^\s*\[?\s*(-?\d+(?:[.,]\d+)?)\s*[,;\s]\s*(-?\d+(?:[.,]\d+)?)\s*\]?\s*$/.exec(text);
  return m ? [Number(m[1].replace(',', '.')), Number(m[2].replace(',', '.'))] : null;
}

/** a position pasted on layers: a key at the time given where it is animated, the value outright where it is not */
export function pastePositionOps(doc: TrammeDoc, compId: string, ids: string[], p: Vec2, t: number): Op[] {
  const c = doc.compositions[compId];
  return ids.filter((id) => c?.layers[id]).flatMap((id) => editAtOps(doc, propPath(compId, id, 'transform.position'), [p[0], p[1]], t, c.fps));
}

/** the colour property a picked colour goes to: the layer's fill or colour (a paint takes a plain colour too), else its first colour */
export function colourPropOf(reg: Registry, type: string): string | null {
  if (!reg.hasNode(type)) return null;
  const props = Object.entries(reg.node(type).props).filter(([, d]) => d.type === 'color' || d.type === 'paint');
  return (props.find(([n]) => n === 'fill' || n === 'color') ?? props[0])?.[0] ?? null;
}

/** a picked colour given to layers: each its fill or colour, at the time given where it is animated */
export function colourOps(doc: TrammeDoc, compId: string, ids: readonly string[], hex: string, t: number, reg: Registry): Op[] {
  const c = doc.compositions[compId];
  return ids.flatMap((id) => {
    const l = c?.layers[id], name = l && colourPropOf(reg, l.type);
    return name ? editAtOps(doc, propPath(compId, id, name), hex, t, c.fps) : [];
  });
}
