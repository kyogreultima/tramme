// Text on a path (plan I6): a line of text that follows a circle, an arc or a drawn path. Each piece (a letter, or
// a word where letters join) keeps the place the whole line gives it, measured once, and is set on the path at that
// distance, turned along it or kept upright. A pure function of the pieces and the path, so the preview, the SVG
// and the checks put each letter in the same place.

import { pathRuns } from './path.ts';
import type { Host, PathValue } from './registry.ts';
import type { Vec2 } from './types.ts';

/** a circle's control points: a quarter of a turn per cubic */
const KAPPA = 0.5522847498;

/**
 * A circle of radius r around (0, 0), as a closed path that starts at its bottom and runs clockwise through its left,
 * its top and its right: its middle is its top, where a text on it is centred by default.
 */
export function circlePath(r: number, inside = false): PathValue {
  const k = r * KAPPA;
  // inside: from its top anticlockwise, so its middle is its bottom, read left to right inside the circle
  if (inside) return { v: [[0, -r], [-r, 0], [0, r], [r, 0]], i: [[k, 0], [0, -k], [-k, 0], [0, k]], o: [[-k, 0], [0, k], [k, 0], [0, -k]], closed: true };
  return { v: [[0, r], [-r, 0], [0, -r], [r, 0]], i: [[k, 0], [0, k], [-k, 0], [0, -k]], o: [[-k, 0], [0, -k], [k, 0], [0, k]], closed: true };
}

/**
 * An arc of radius r around (0, 0), `angle` degrees wide, centred on its top, from its left end to its right end;
 * inside: the same arc at the bottom, read left to right inside it (a smile)
 */
export function arcPath(r: number, angle: number, inside = false): PathValue {
  const span = (Math.max(1, Math.min(360, angle)) * Math.PI) / 180, n = Math.max(1, Math.ceil(span / (Math.PI / 2)));
  const step = span / n, k = (4 / 3) * Math.tan(step / 4) * r;
  const v: Vec2[] = [], i: Vec2[] = [], o: Vec2[] = [];
  for (let j = 0; j <= n; j++) {
    // from -90° - span/2 (left of the top) clockwise
    // over the top clockwise, or under the bottom anticlockwise
    const dir = inside ? -1 : 1, a = (inside ? Math.PI / 2 + span / 2 : -Math.PI / 2 - span / 2) + dir * j * step, c = Math.cos(a), s = Math.sin(a);
    v.push([r * c, r * s]);
    // the tangent runs the arc's way: (-sin, cos) clockwise
    i.push([dir * k * s, -dir * k * c]);
    o.push([-dir * k * s, dir * k * c]);
  }
  return { v, i, o, closed: false };
}

/** the same path run the other way (a closed one from the same point) */
export function reversePath(pv: PathValue): PathValue {
  const zero = pv.v.map(() => [0, 0] as Vec2), n = pv.v.length;
  const order = pv.closed ? [0, ...Array.from({ length: n - 1 }, (_, k) => n - 1 - k)] : pv.v.map((_, k) => n - 1 - k);
  return { v: order.map((k) => pv.v[k]), i: order.map((k) => (pv.o ?? zero)[k]), o: order.map((k) => (pv.i ?? zero)[k]), closed: pv.closed };
}

/** the point at distance s along a path, and the direction it runs there (radians); a closed path goes round */
export function pathPointAt(pv: PathValue, s: number): { p: Vec2; angle: number } {
  const { pts, runs, total } = pathRuns(pv);
  if (pts.length < 2 || total <= 0) return { p: pts[0] ?? [0, 0], angle: 0 };
  const d = pv.closed ? ((s % total) + total) % total : s;
  // before the start or past the end of an open path: along its first or last run, straight on
  let k = 0, u: number;
  if (d <= 0) u = runs[0] > 0 ? d / runs[0] : 0;
  else if (d >= total) { k = runs.length - 1; u = runs[k] > 0 ? 1 + (d - total) / runs[k] : 1; }
  else {
    let left = d;
    while (k < runs.length - 1 && left > runs[k]) { left -= runs[k]; k++; }
    u = runs[k] > 0 ? left / runs[k] : 0;
  }
  const a = pts[k], b = pts[k + 1];
  return { p: [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], angle: Math.atan2(b[1] - a[1], b[0] - a[0]) };
}

export interface PathPiece { at: number; w: number }
export interface OnPath {
  /** where the text sits along the path, as a share of its length: its start, middle or end by `align` */
  offset: number;
  align: 'left' | 'center' | 'right';
  /** along: each piece turned with the path; upright: each piece straight */
  orient: 'along' | 'upright';
  /** the pieces spread over the whole path (a closed one all round) */
  fit: boolean;
}
export interface Placed { x: number; y: number; angle: number }

/**
 * Where each piece of a line `width` wide goes on the path: its middle at its distance along the path, turned with
 * it unless upright. A piece is placed by its middle, so a letter sits on the curve as a whole.
 */
export function placeOnPath(pieces: readonly PathPiece[], width: number, pv: PathValue, o: OnPath): Placed[] {
  const total = pathRuns(pv).total;
  if (!(total > 0) || !pieces.length) return pieces.map(() => ({ x: 0, y: 0, angle: 0 }));
  // spread: the room left shared out between the pieces (a closed path has as many gaps as pieces)
  const gaps = pv.closed ? pieces.length : Math.max(1, pieces.length - 1);
  const extra = o.fit ? (total - width) / gaps : 0, length = o.fit ? (pv.closed ? total - extra : total) : width;
  const anchor = o.offset * total, start = o.fit && !pv.closed ? 0 : o.align === 'center' ? anchor - length / 2 : o.align === 'right' ? anchor - length : anchor;
  return pieces.map((x, n) => {
    const at = pathPointAt(pv, start + x.at + x.w / 2 + extra * n);
    return { x: at.p[0], y: at.p[1], angle: o.orient === 'upright' ? 0 : at.angle };
  });
}

/** the settings of a text that runs along a path (plan I6) */
export interface TextPathProps { onPath?: 'none' | 'circle' | 'arc' | 'path'; pathRadius: number; pathArc: number; pathLayer?: string | null; pathSide?: 'outside' | 'inside' }

/** the path a text runs along, in its own layer's space; null when it is set as usual */
export function textPathOf(p: TextPathProps, host?: Pick<Host, 'layer' | 'layerId'>): PathValue | null {
  let pv: PathValue | null = null;
  // a circle's or an arc's inside is read at its bottom, upright
  if (p.onPath === 'circle') return circlePath(Math.max(1, p.pathRadius), p.pathSide === 'inside');
  if (p.onPath === 'arc') return arcPath(Math.max(1, p.pathRadius), p.pathArc, p.pathSide === 'inside');
  else if (p.onPath === 'path' && p.pathLayer && host?.layer) {
    const other = host.layer(p.pathLayer), own = host.layer(host.layerId), path = other?.props.path as PathValue | undefined;
    if (!other || !path || !Array.isArray(path.v) || path.v.length < 2) return null;
    // the path layer's points where they are on the picture, as seen from this layer's origin
    const dx = other.transform.position[0] - other.transform.anchor[0] - ((own?.transform.position[0] ?? 0) - (own?.transform.anchor[0] ?? 0));
    const dy = other.transform.position[1] - other.transform.anchor[1] - ((own?.transform.position[1] ?? 0) - (own?.transform.anchor[1] ?? 0));
    pv = { ...path, v: path.v.map(([x, y]) => [x + dx, y + dy] as Vec2) };
  }
  if (!pv) return null;
  return p.pathSide === 'inside' ? reversePath(pv) : pv;
}

