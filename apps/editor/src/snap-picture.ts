// Snapping in the picture (plan K2): a box moved or resized lands on the frame's edges and middle, on the other
// layers' edges and middles, on the safe zones and guides, at equal gaps between its neighbours, at the width or
// height of another layer; a turn lands on 15°. The targets are worked out once, when the gesture starts, so a move
// among hundreds of layers only compares numbers. Lengths are in the composition's pixels; the threshold is the
// screen's 6 px divided by the zoom.

export interface Box { x: number; y: number; w: number; h: number }
/** a line drawn while a box sits on a target: vertical at x (from y0 to y1) or horizontal at y (from x0 to x1) */
export interface SnapLine { axis: 'x' | 'y'; at: number; from: number; to: number }
/** an equal gap shown: the space between two boxes, its length written on it */
export interface SnapGap { axis: 'x' | 'y'; from: number; to: number; at: number; length: number }

/** what boxes snap to: the values on each axis (edges and middles), and the boxes themselves (for gaps and sizes) */
export interface SnapTargets { xs: { v: number; from: number; to: number }[]; ys: { v: number; from: number; to: number }[]; boxes: Box[] }

/** the screen's distance below which a box snaps (plan K2), in screen pixels */
export const SNAP_PX = 6;

/** the targets of a gesture: the frame (edges and middle), the other layers' boxes, the safe zones' and guides' lines */
export function snapTargets(frame: { width: number; height: number }, boxes: Box[], lines: { xs?: number[]; ys?: number[] } = {}, areas: Box[] = []): SnapTargets {
  const xs: SnapTargets['xs'] = [], ys: SnapTargets['ys'] = [];
  const add = (b: Box) => {
    for (const v of [b.x, b.x + b.w / 2, b.x + b.w]) xs.push({ v, from: b.y, to: b.y + b.h });
    for (const v of [b.y, b.y + b.h / 2, b.y + b.h]) ys.push({ v, from: b.x, to: b.x + b.w });
  };
  add({ x: 0, y: 0, w: frame.width, h: frame.height });
  for (const b of boxes) add(b);
  for (const a of areas) {
    xs.push({ v: a.x, from: a.y, to: a.y + a.h }, { v: a.x + a.w, from: a.y, to: a.y + a.h });
    ys.push({ v: a.y, from: a.x, to: a.x + a.w }, { v: a.y + a.h, from: a.x, to: a.x + a.w });
  }
  for (const v of lines.xs ?? []) xs.push({ v, from: 0, to: frame.height });
  for (const v of lines.ys ?? []) ys.push({ v, from: 0, to: frame.width });
  return { xs, ys, boxes };
}

/** the nearest target of one axis to any of a box's three values (start, middle, end), within `tol` */
function nearest(values: number[], targets: { v: number }[], tol: number): { d: number; v: number } | null {
  let best: { d: number; v: number } | null = null;
  for (const t of targets) for (const v of values) {
    const d = t.v - v;
    if (Math.abs(d) <= tol && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, v: t.v };
  }
  return best;
}

/** where an equal gap puts the box on one axis: between its nearest neighbours before and after it that share its band */
function equalGap(b: Box, boxes: Box[], axis: 'x' | 'y', tol: number): { d: number; gaps: SnapGap[] } | null {
  const [p, s, q, t] = axis === 'x' ? ['x', 'w', 'y', 'h'] as const : ['y', 'h', 'x', 'w'] as const;
  const band = boxes.filter((o) => o[q] < b[q] + b[t] && o[q] + o[t] > b[q]);
  const before = band.filter((o) => o[p] + o[s] <= b[p] + tol).sort((m, n) => (n[p] + n[s]) - (m[p] + m[s]))[0];
  const after = band.filter((o) => o[p] >= b[p] + b[s] - tol).sort((m, n) => m[p] - n[p])[0];
  if (!before || !after) return null;
  const room = after[p] - (before[p] + before[s]) - b[s];
  if (room < 0) return null;
  const want = before[p] + before[s] + room / 2, d = want - b[p];
  if (Math.abs(d) > tol) return null;
  const mid = (o: Box) => o[q] + o[t] / 2, at = (mid(before) + mid(after) + 2 * (b[q] + b[t] / 2)) / 4;
  return { d, gaps: [{ axis, from: before[p] + before[s], to: want, at, length: room / 2 }, { axis, from: want + b[s], to: after[p], at, length: room / 2 }] };
}

/**
 * A box moved by (dx, dy) as it lands: the move corrected so that its nearest edge or middle sits on a target of each
 * axis within `tol` (an equal gap between its neighbours counts when nearer), and the lines and gaps to draw.
 */
export function snapMove(start: Box, [dx, dy]: [number, number], targets: SnapTargets, tol: number): { delta: [number, number]; lines: SnapLine[]; gaps: SnapGap[] } {
  const b = { ...start, x: start.x + dx, y: start.y + dy };
  const nx = nearest([b.x, b.x + b.w / 2, b.x + b.w], targets.xs, tol), ny = nearest([b.y, b.y + b.h / 2, b.y + b.h], targets.ys, tol);
  const gx = equalGap(b, targets.boxes, 'x', tol), gy = equalGap(b, targets.boxes, 'y', tol);
  let ddx = 0, ddy = 0;
  const gaps: SnapGap[] = [];
  if (gx && (!nx || Math.abs(gx.d) < Math.abs(nx.d))) { ddx = gx.d; gaps.push(...gx.gaps); } else if (nx) ddx = nx.d;
  if (gy && (!ny || Math.abs(gy.d) < Math.abs(ny.d))) { ddy = gy.d; gaps.push(...gy.gaps); } else if (ny) ddy = ny.d;
  const at = { ...b, x: b.x + ddx, y: b.y + ddy };
  return { delta: [dx + ddx, dy + ddy], lines: linesOn(at, targets, 0.01), gaps };
}

/** the lines a box sits on: every target its edges or middles meet, drawn from the target's span to the box's */
export function linesOn(b: Box, targets: SnapTargets, tol = 0.01): SnapLine[] {
  const out: SnapLine[] = [];
  for (const t of targets.xs) if ([b.x, b.x + b.w / 2, b.x + b.w].some((v) => Math.abs(v - t.v) <= tol)) out.push({ axis: 'x', at: t.v, from: Math.min(t.from, b.y), to: Math.max(t.to, b.y + b.h) });
  for (const t of targets.ys) if ([b.y, b.y + b.h / 2, b.y + b.h].some((v) => Math.abs(v - t.v) <= tol)) out.push({ axis: 'y', at: t.v, from: Math.min(t.from, b.x), to: Math.max(t.to, b.x + b.w) });
  // one line per place
  const seen = new Set<string>();
  return out.filter((l) => { const k = `${l.axis}${Math.round(l.at * 10)}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

/**
 * A box resized from a fixed point as it lands: its moving edges on targets (edges and middles of the frame and the
 * others) or at the width or height of another box, within `tol`. `edges` says which edges move: -1 the start, 1 the
 * end, 0 neither. Gives the corrected box.
 */
export function snapResize(b: Box, edges: [-1 | 0 | 1, -1 | 0 | 1], targets: SnapTargets, tol: number): { box: Box; lines: SnapLine[] } {
  const out = { ...b };
  const axis = (i: 0 | 1) => {
    const e = edges[i];
    if (!e) return;
    const [p, s] = i === 0 ? ['x', 'w'] as const : ['y', 'h'] as const, list = i === 0 ? targets.xs : targets.ys;
    const edge = e > 0 ? out[p] + out[s] : out[p];
    const n = nearest([edge], list, tol);
    const size = targets.boxes.map((o) => o[s]).filter((v) => Math.abs(v - out[s]) <= tol).sort((m, k) => Math.abs(m - out[s]) - Math.abs(k - out[s]))[0];
    const dEdge = n ? n.d : Infinity, dSize = size !== undefined ? (size - out[s]) * e : Infinity;
    const d = Math.abs(dEdge) <= Math.abs(dSize) ? dEdge : dSize;
    if (!Number.isFinite(d)) return;
    if (e > 0) out[s] += d; else { out[p] += d; out[s] -= d; }
  };
  axis(0); axis(1);
  return { box: out, lines: linesOn(out, targets, 0.01) };
}

/** a turn as it lands: on a multiple of 15° when within `tol` degrees of one */
export function snapAngle(deg: number, tol = 2): number {
  const near = Math.round(deg / 15) * 15;
  return Math.abs(near - deg) <= tol ? near : deg;
}

/** a point dragged (a corner) as it lands: on the nearest target of each axis within `tol` */
export function snapPoint([x, y]: [number, number], targets: SnapTargets, tol: number): { point: [number, number]; lines: SnapLine[] } {
  const nx = nearest([x], targets.xs, tol), ny = nearest([y], targets.ys, tol);
  const p: [number, number] = [x + (nx?.d ?? 0), y + (ny?.d ?? 0)];
  return { point: p, lines: linesOn({ x: p[0], y: p[1], w: 0, h: 0 }, targets, 0.01) };
}

/**
 * The corner of a box resized from `pivot` (the opposite corner or the middle) dragged to `p`, as it lands: the box's
 * moving edges on targets or at another layer's width or height. Gives the corrected point.
 */
export function snapCorner(pivot: [number, number], p: [number, number], targets: SnapTargets, tol: number, fromCentre = false): { point: [number, number]; lines: SnapLine[] } {
  const sx = p[0] >= pivot[0] ? 1 : -1, sy = p[1] >= pivot[1] ? 1 : -1;
  const hw = Math.abs(p[0] - pivot[0]), hh = Math.abs(p[1] - pivot[1]);
  const b: Box = fromCentre ? { x: pivot[0] - hw, y: pivot[1] - hh, w: hw * 2, h: hh * 2 } : { x: Math.min(pivot[0], p[0]), y: Math.min(pivot[1], p[1]), w: hw, h: hh };
  const r = snapResize(b, [sx, sy] as [1 | -1, 1 | -1], targets, tol);
  const point: [number, number] = [sx > 0 ? r.box.x + r.box.w : r.box.x, sy > 0 ? r.box.y + r.box.h : r.box.y];
  return { point, lines: r.lines };
}
