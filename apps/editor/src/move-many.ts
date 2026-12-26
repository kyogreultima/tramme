// Several layers moved together (plan C13): one drag in the composition's space, each layer's own
// position moved by that drag as seen from its parent (a rotated or scaled group turns the move).
// Several layers scaled and turned together (plan K1): a common box, its corners scaling all of them
// from the opposite corner (or its centre), a turn around its centre (or each around its own anchor).

import { propPath, type Op, type TrammeDoc, type Vec2 } from '@tramme/core';
import { editAtOps } from './model.ts';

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

export type Align = 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom';

type Rect = { x: number; y: number; w: number; h: number };
const around = (boxes: Rect[]): Rect => commonBox(boxes.map((b) => [[b.x, b.y], [b.x + b.w, b.y + b.h]]));

/**
 * The moves that align layers (plan C23), in the composition's space: one layer to the frame,
 * several to the box around them all. `boxes`: where each covers the picture.
 */
export function alignMoves(boxes: Rect[], how: Align, frame: { width: number; height: number }): Vec2[] {
  return alignToMoves(boxes, how, boxes.length === 1 ? { x: 0, y: 0, w: frame.width, h: frame.height } : around(boxes));
}

/** what layers align to (plan K4): the box around them (the frame for one layer), the frame, the safe zone, or the key layer (the first chosen) */
export type AlignTo = 'selection' | 'frame' | 'safe' | 'key';
export function alignTarget(boxes: Rect[], to: AlignTo, frame: { width: number; height: number }, safe: Rect): Rect {
  const whole = { x: 0, y: 0, w: frame.width, h: frame.height };
  if (to === 'frame' || (to === 'selection' && boxes.length < 2) || (to === 'key' && boxes.length < 2)) return whole;
  if (to === 'safe') return safe;
  if (to === 'key') return boxes[0];
  return around(boxes);
}

/** the moves that put each box's edge or middle on the target's */
export function alignToMoves(boxes: Rect[], how: Align, to: Rect): Vec2[] {
  const r1 = (v: number) => Math.round(v * 10) / 10;
  return boxes.map((b) => {
    switch (how) {
      case 'left': return [r1(to.x - b.x), 0];
      case 'right': return [r1(to.x + to.w - (b.x + b.w)), 0];
      case 'hcenter': return [r1(to.x + to.w / 2 - (b.x + b.w / 2)), 0];
      case 'top': return [0, r1(to.y - b.y)];
      case 'bottom': return [0, r1(to.y + to.h - (b.y + b.h))];
      default: return [0, r1(to.y + to.h / 2 - (b.y + b.h / 2))];
    }
  });
}

/**
 * The moves that space boxes evenly on an axis (plan K4): the first and the last stay, the gaps between all of them
 * become equal; with a target (the frame, the safe zone), the boxes spread from its start to its end. Fewer than three
 * boxes and no target: nothing moves.
 */
export function distributeMoves(boxes: Rect[], axis: 'x' | 'y', to?: Rect): Vec2[] {
  const [p, s] = axis === 'x' ? ['x', 'w'] as const : ['y', 'h'] as const;
  const out: Vec2[] = boxes.map(() => [0, 0]);
  if (boxes.length < (to ? 1 : 3)) return out;
  const order = boxes.map((b, i) => i).sort((a, b) => boxes[a][p] - boxes[b][p]);
  const start = to ? to[p] : boxes[order[0]][p], end = to ? to[p] + to[s] : boxes[order.at(-1)!][p] + boxes[order.at(-1)!][s];
  const total = boxes.reduce((n, b) => n + b[s], 0), gap = (end - start - total) / Math.max(1, boxes.length - 1);
  let at = start;
  for (const i of order) {
    const d = Math.round((at - boxes[i][p]) * 10) / 10;
    out[i] = axis === 'x' ? [d, 0] : [0, d];
    at += boxes[i][s] + gap;
  }
  return out;
}

/**
 * The scales that give boxes the same width or height (plan K4): that of the target (the key layer, the frame), each
 * layer's own scale grown by the ratio; its proportions kept when `even`.
 */
export function sameSizeScales(boxes: Rect[], scales: Vec2[], axis: 'w' | 'h', target: number, even = false): Vec2[] {
  return boxes.map((b, i) => {
    const k = b[axis] > 1e-6 ? target / b[axis] : 1, [sx, sy] = scales[i];
    const r = (v: number) => Math.round(v * 1000) / 1000;
    if (even) return [r(sx * k), r(sy * k)];
    return axis === 'w' ? [r(sx * k), sy] : [sx, r(sy * k)];
  });
}

/** a point of a parent's space in the composition's */
export const applyAffine = ([a, b, c, d, e, f]: Affine, [x, y]: Vec2): Vec2 => [a * x + c * y + e, b * x + d * y + f];

/** a point of the composition in a parent's space (none when the parent flattens everything: the point stays) */
export function intoParent(parent: Affine, p: Vec2): Vec2 {
  const [, , , , e, f] = parent;
  return deltaInOr(parent, [p[0] - e, p[1] - f]);
}
const deltaInOr = (m: Affine, v: Vec2): Vec2 => { const [a, b, c, d] = m; return Math.abs(a * d - b * c) < 1e-12 ? v : deltaIn(m, v); };

/** what a layer is when a gesture on several starts: its position (where its anchor sits, in its parent's space), turn, scale, and its parent's matrix */
export interface Placed { pos0: Vec2; rot0: number; scale0: Vec2; parent: Affine }

const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
/** the parent's own turn in degrees, and -1 when it mirrors (a turn then reads the other way inside it) */
const parentTurn = ([a, b, c, d]: Affine) => ({ deg: (Math.atan2(b, a) * 180) / Math.PI, sign: a * d - b * c < 0 ? -1 : 1 });

/** the box around every outline of the gesture, in the composition's space */
export function commonBox(outlines: Vec2[][]): { x: number; y: number; w: number; h: number } {
  const xs = outlines.flat().map((p) => p[0]), ys = outlines.flat().map((p) => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/**
 * Several layers turned by `deg` degrees: around `pivot` (the common centre: each anchor goes round it and the layer
 * turns with it), or each around its own anchor (`own`, with Alt). A parent that mirrors turns the other way, so every
 * layer turns the same way in the picture.
 */
export function turnedAbout(layers: Placed[], pivot: Vec2, deg: number, own = false): { position: Vec2; rotation: number }[] {
  const a = (deg * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  return layers.map((l) => {
    const rotation = r2(l.rot0 + deg * parentTurn(l.parent).sign);
    if (own) return { position: l.pos0, rotation };
    const [wx, wy] = applyAffine(l.parent, l.pos0), dx = wx - pivot[0], dy = wy - pivot[1];
    const to: Vec2 = [pivot[0] + dx * cos - dy * sin, pivot[1] + dx * sin + dy * cos];
    const [px, py] = intoParent(l.parent, to);
    return { position: [r2(px), r2(py)], rotation };
  });
}

/**
 * Several layers scaled by [sx, sy] of the composition from `pivot`: each anchor moved away from it by that much, and
 * each layer's own scale grown along its axes as far as the picture's axes stretch them (a layer turned 90° takes the
 * height's factor on its width). Never below a hundredth.
 */
export function scaledAbout(layers: Placed[], pivot: Vec2, [sx, sy]: Vec2): { position: Vec2; scale: Vec2 }[] {
  return layers.map((l) => {
    const [wx, wy] = applyAffine(l.parent, l.pos0);
    const [px, py] = intoParent(l.parent, [pivot[0] + (wx - pivot[0]) * sx, pivot[1] + (wy - pivot[1]) * sy]);
    const th = ((parentTurn(l.parent).deg + l.rot0) * Math.PI) / 180, c = Math.cos(th), s = Math.sin(th);
    const fx = Math.max(0.01, Math.hypot(sx * c, sy * s)), fy = Math.max(0.01, Math.hypot(sx * s, sy * c));
    return { position: [r2(px), r2(py)], scale: [r3(l.scale0[0] * fx), r3(l.scale0[1] * fy)] };
  });
}

/**
 * The scale a corner of the common box gives when dragged to `p`: from the opposite corner, or from the box's centre
 * (`fromCentre`, Alt), the same on both axes with Shift (the axis that grew most); never flat.
 */
export function cornerScale(box: { x: number; y: number; w: number; h: number }, corner: 0 | 1 | 2 | 3, p: Vec2, fromCentre = false, even = false): { pivot: Vec2; scale: Vec2 } {
  const pts: Vec2[] = [[box.x, box.y], [box.x + box.w, box.y], [box.x + box.w, box.y + box.h], [box.x, box.y + box.h]];
  const at = pts[corner], pivot: Vec2 = fromCentre ? [box.x + box.w / 2, box.y + box.h / 2] : pts[(corner + 2) % 4];
  const k = (i: 0 | 1) => { const d = at[i] - pivot[i]; return Math.abs(d) < 1e-6 ? 1 : (p[i] - pivot[i]) / d; };
  let sx = k(0), sy = k(1);
  if (even) { const m = Math.abs(sx) > Math.abs(sy) ? sx : sy; sx = m; sy = m; }
  const floor = (v: number) => (Math.abs(v) < 0.01 ? 0.01 * (Math.sign(v) || 1) : v);
  return { pivot, scale: [floor(sx), floor(sy)] };
}

/**
 * The operations of a gesture on several layers, one change: each transform property written as a single layer's
 * gesture writes it (a key at the time shown when it is animated, its value otherwise).
 */
export function transformManyOps(doc: TrammeDoc, compId: string, changes: { id: string; position?: Vec2; rotation?: number; scale?: Vec2 }[], time: number): Op[] {
  const fps = doc.compositions[compId]?.fps ?? 30;
  return changes.flatMap(({ id, ...props }) => (Object.entries(props) as [string, unknown][]).filter(([, v]) => v !== undefined).flatMap(([k, v]) => editAtOps(doc, propPath(compId, id, `transform.${k}`), v, time, fps)));
}
