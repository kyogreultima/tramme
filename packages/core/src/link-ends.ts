// Where a link between two boxes leaves and arrives (plan J1.3): by the side of each box that faces the other, at
// its middle; across the wider gap, measured against the boxes' sizes. The diagrams' pack lays its free links by the
// same rule (its routeEdge in free mode); a line or an arrow held to two layers follows it too.

import type { Vec2 } from './types.ts';

/** a box: its top left corner and its size (a point is a box of no size) */
export interface LinkBox { x: number; y: number; w: number; h: number }

export const pointBox = ([x, y]: Vec2): LinkBox => ({ x, y, w: 0, h: 0 });

/** the two ends of a link from box `a` to box `b`, then each pulled `gap` px back towards the other */
export function linkEnds(a: LinkBox, b: LinkBox, gap = 0): [Vec2, Vec2] {
  const dx = b.x + b.w / 2 - (a.x + a.w / 2), dy = b.y + b.h / 2 - (a.y + a.h / 2);
  const horizontal = Math.abs(dx) / Math.max(1, a.w + b.w) >= Math.abs(dy) / Math.max(1, a.h + b.h);
  const forward = horizontal ? dx >= 0 : dy >= 0;
  const sideA = horizontal ? (forward ? 'r' : 'l') : forward ? 'b' : 't';
  const sideB = horizontal ? (forward ? 'l' : 'r') : forward ? 't' : 'b';
  const at = (n: LinkBox, side: string): Vec2 => [n.x + (side === 'l' ? 0 : side === 'r' ? n.w : n.w / 2), n.y + (side === 't' ? 0 : side === 'b' ? n.h : n.h / 2)];
  const p0 = at(a, sideA), p1 = at(b, sideB);
  if (!(gap > 0)) return [p0, p1];
  const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
  if (len <= gap * 2) return [p0, p1];
  const ux = (p1[0] - p0[0]) / len, uy = (p1[1] - p0[1]) / len;
  return [[p0[0] + ux * gap, p0[1] + uy * gap], [p1[0] - ux * gap, p1[1] - uy * gap]];
}
