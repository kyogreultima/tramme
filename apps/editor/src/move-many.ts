// Several layers moved together (plan C13): one drag in the composition's space, each layer's own
// position moved by that drag as seen from its parent (a rotated or scaled group turns the move).

import type { Vec2 } from '@tramme/core';

/** a 2D affine matrix [a, b, c, d, e, f], as DOMMatrix and canvas give it: x' = a x + c y + e, y' = b x + d y + f */
export type Affine = [number, number, number, number, number, number];

/** a move of the composition (dx, dy) as seen in a parent's space: the inverse of its linear part */
export function deltaIn(parent: Affine, [dx, dy]: Vec2): Vec2 {
  const [a, b, c, d] = parent, det = a * d - b * c;
  if (Math.abs(det) < 1e-12) return [0, 0];
  return [(d * dx - c * dy) / det, (-b * dx + a * dy) / det];
}

/**
 * Where each layer goes when the pointer has moved from `p0` to `p` (composition space): its start
 * position plus the move seen from its parent, kept on one axis with Shift (the composition's axis
 * that moved most), rounded to a tenth of a pixel as a single move is.
 */
export function movedPositions(layers: { pos0: Vec2; parent: Affine }[], p0: Vec2, p: Vec2, oneAxis = false): Vec2[] {
  let dx = p[0] - p0[0], dy = p[1] - p0[1];
  if (oneAxis) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
  return layers.map(({ pos0, parent }) => {
    const [ex, ey] = deltaIn(parent, [dx, dy]);
    return [Math.round((pos0[0] + ex) * 10) / 10, Math.round((pos0[1] + ey) * 10) / 10];
  });
}
