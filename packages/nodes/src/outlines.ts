// Shapes given as a path (plan J1): each one's drawing is a path value, so it is drawn, trimmed, exported to SVG
// and Lottie, and used as a mask or a motion path the way `shape.path` is. Built here: the geometry, then the nodes,
// which share their paint, their trim and their drawing.

import type { NodeType, Paint, PathValue, PropSchema, Vec2 } from '@tramme/core';
import { isTrimmed, pathBounds, pathLength } from '@tramme/core';
import type { StrokeStyleProps, TrimProps } from '@tramme/core';
import { fillStroke, reachWidth, STROKE_STYLE, toPath2D } from './paint.ts';

// ── geometry ─────────────────────────────────────────────────
export const rad = (deg: number) => ((deg - 90) * Math.PI) / 180;
const r3 = (x: number) => Math.round(x * 1000) / 1000 + 0; // never -0
export const pt = (p: Vec2): Vec2 => [r3(p[0]), r3(p[1])];
const K = 0.5523;

/** a path through these points, straight between them */
export function straight(points: Vec2[], closed: boolean): PathValue {
  return { v: points.map(pt), closed };
}

/** a polygon with its corners rounded by `radius` px (at most half of each side), or by one radius per corner */
export function roundedPolygon(points: Vec2[], radius: number | number[], closed = true): PathValue {
  const rOf = (k: number) => (Array.isArray(radius) ? radius[k] ?? 0 : radius);
  if (!points.some((_, k) => rOf(k) > 0) || points.length < 3) return straight(points, closed);
  const n = points.length, v: Vec2[] = [], i: Vec2[] = [], o: Vec2[] = [];
  for (let k = 0; k < n; k++) {
    const p = points[k], radius = rOf(k);
    if ((!closed && (k === 0 || k === n - 1)) || !(radius > 0)) { v.push(pt(p)); i.push([0, 0]); o.push([0, 0]); continue; }
    const a = points[(k - 1 + n) % n], b = points[(k + 1) % n];
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const d = Math.min(radius, la / 2, lb / 2);
    const pa: Vec2 = [p[0] + ((a[0] - p[0]) / la) * d, p[1] + ((a[1] - p[1]) / la) * d];
    const pb: Vec2 = [p[0] + ((b[0] - p[0]) / lb) * d, p[1] + ((b[1] - p[1]) / lb) * d];
    v.push(pt(pa)); i.push([0, 0]); o.push(pt([(p[0] - pa[0]) * K, (p[1] - pa[1]) * K]));
    v.push(pt(pb)); i.push(pt([(p[0] - pb[0]) * K, (p[1] - pb[1]) * K])); o.push([0, 0]);
  }
  return { v, i, o, closed };
}

/** an elliptic arc from `a0` to `a1` (degrees, clockwise from the top), as cubic curves of a quarter turn at most */
export function arcPoints(rx: number, ry: number, a0: number, a1: number, cx = 0, cy = 0): { v: Vec2[]; i: Vec2[]; o: Vec2[] } {
  const turn = a1 - a0, n = Math.max(1, Math.ceil(Math.abs(turn) / 90 - 1e-9)), step = turn / n;
  const h = (4 / 3) * Math.tan((Math.abs(step) * Math.PI) / 180 / 4) * Math.sign(step);
  const at = (deg: number): Vec2 => [cx + rx * Math.cos(rad(deg)), cy + ry * Math.sin(rad(deg))];
  const tan = (deg: number): Vec2 => [-rx * Math.sin(rad(deg)), ry * Math.cos(rad(deg))];
  const v: Vec2[] = [], i: Vec2[] = [], o: Vec2[] = [];
  for (let k = 0; k <= n; k++) {
    const deg = a0 + step * k, t = tan(deg);
    v.push(pt(at(deg)));
    i.push(k === 0 ? [0, 0] : pt([-t[0] * h, -t[1] * h]));
    o.push(k === n ? [0, 0] : pt([t[0] * h, t[1] * h]));
  }
  return { v, i, o };
}

/** two runs of points joined into one path (their tangents with them) */
const joined = (...parts: { v: Vec2[]; i: Vec2[]; o: Vec2[] }[]) => ({ v: parts.flatMap((p) => p.v), i: parts.flatMap((p) => p.i), o: parts.flatMap((p) => p.o) });
const reversed = (p: { v: Vec2[]; i: Vec2[]; o: Vec2[] }) => ({ v: [...p.v].reverse(), i: [...p.o].reverse(), o: [...p.i].reverse() });

/** a regular polygon in a box, its first corner at the top */
export function polygonOutline(sides: number, [w, h]: Vec2, roundness: number): PathValue {
  const n = Math.max(3, Math.round(sides)), rx = Math.abs(w) / 2, ry = Math.abs(h) / 2;
  const points = Array.from({ length: n }, (_, k): Vec2 => [rx * Math.cos(rad((360 * k) / n)), ry * Math.sin(rad((360 * k) / n))]);
  return roundedPolygon(points, roundness);
}

/** a star in a box: `points` branches, the inner corners at `inner` of the outer radius */
export function starOutline(points: number, [w, h]: Vec2, inner: number, roundness: number): PathValue {
  const n = Math.max(3, Math.round(points)), rx = Math.abs(w) / 2, ry = Math.abs(h) / 2, f = Math.min(1, Math.max(0, inner));
  const corners = Array.from({ length: n * 2 }, (_, k): Vec2 => {
    const r = k % 2 ? f : 1, a = rad((180 * k) / n);
    return [rx * r * Math.cos(a), ry * r * Math.sin(a)];
  });
  return roundedPolygon(corners, roundness);
}

/** a ring (an ellipse with a hole), or a band of it between two angles with square or round ends */
export function ringOutline([w, h]: Vec2, thickness: number, a0: number, a1: number, roundEnds: boolean): PathValue {
  const rx = Math.abs(w) / 2, ry = Math.abs(h) / 2, t = Math.min(Math.max(0, thickness), Math.min(rx, ry));
  const span = Math.min(360, Math.max(-360, a1 - a0));
  if (Math.abs(span) >= 360 - 1e-6) {
    const outer = arcPoints(rx, ry, a0, a0 + 360), inner = reversed(arcPoints(rx - t, ry - t, a0, a0 + 360));
    return { ...trimLast(outer), closed: true, contours: t < Math.min(rx, ry) ? [{ ...trimLast(inner), closed: true }] : [] };
  }
  const outer = arcPoints(rx, ry, a0, a0 + span), inner = reversed(arcPoints(rx - t, ry - t, a0, a0 + span));
  if (!roundEnds || t <= 0) return { ...joined(outer, inner), closed: true };
  // the ends round: a half circle across the band at each end
  const end = (deg: number, way: 1 | -1) => {
    const mid = (rx + rx - t) / 2, c: Vec2 = [mid * Math.cos(rad(deg)), (ry - t / 2) * Math.sin(rad(deg))];
    return arcPoints(t / 2, t / 2, deg + (way > 0 ? 0 : 180), deg + (way > 0 ? 180 : 360), c[0], c[1]);
  };
  const capEnd = end(a0 + span, 1), capStart = end(a0, -1);
  return { ...joined(outer, drop(capEnd), inner, drop(capStart)), closed: true };
}
/** a closed run whose last point repeats its first: the repeat left out, its incoming tangent kept on the first */
export function trimLast(p: { v: Vec2[]; i: Vec2[]; o: Vec2[] }) {
  const n = p.v.length - 1;
  return { v: p.v.slice(0, n), i: [p.i[n], ...p.i.slice(1, n)], o: p.o.slice(0, n) };
}
/** a run's first and last points left out (they meet the runs it joins) */
const drop = (p: { v: Vec2[]; i: Vec2[]; o: Vec2[] }) => ({ v: p.v.slice(1, -1), i: p.i.slice(1, -1), o: p.o.slice(1, -1) });

/** a slice of an ellipse between two angles, or of a ring with `inner` (a fraction of the radius) */
export function pieOutline([w, h]: Vec2, a0: number, a1: number, inner: number): PathValue {
  const rx = Math.abs(w) / 2, ry = Math.abs(h) / 2, span = Math.min(360, Math.max(-360, a1 - a0));
  if (inner > 0) return ringOutline([w, h], (1 - Math.min(1, inner)) * Math.min(rx, ry), a0, a0 + span, false);
  if (Math.abs(span) >= 360 - 1e-6) return { ...trimLast(arcPoints(rx, ry, a0, a0 + 360)), closed: true };
  const arc = arcPoints(rx, ry, a0, a0 + span);
  return { v: [[0, 0], ...arc.v], i: [[0, 0], ...arc.i], o: [[0, 0], ...arc.o], closed: true };
}

/** an open arc of an ellipse, for a stroke */
export function arcOutline([w, h]: Vec2, a0: number, a1: number): PathValue {
  return { ...arcPoints(Math.abs(w) / 2, Math.abs(h) / 2, a0, a0 + Math.min(360, Math.max(-360, a1 - a0))), closed: false };
}

export type ArrowKind = 'straight' | 'curved' | 'elbow';
export type ArrowHead = 'none' | 'open' | 'triangle' | 'circle' | 'bar';

/** the line of an arrow from `a` to `b`: straight, bowed by `bend` px, or with two elbows */
export function arrowLine(a: Vec2, b: Vec2, kind: ArrowKind, bend: number): PathValue {
  if (kind === 'elbow') {
    const mx = (a[0] + b[0]) / 2;
    return straight([a, [mx, a[1]], [mx, b[1]], b], false);
  }
  if (kind === 'curved' && bend) {
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
    const c: Vec2 = [(a[0] + b[0]) / 2 + nx * bend, (a[1] + b[1]) / 2 + ny * bend];
    // the quadratic curve through c, as a cubic
    return { v: [pt(a), pt(b)], i: [[0, 0], pt([((c[0] - b[0]) * 2) / 3, ((c[1] - b[1]) * 2) / 3])], o: [pt([((c[0] - a[0]) * 2) / 3, ((c[1] - a[1]) * 2) / 3]), [0, 0]], closed: false };
  }
  return straight([a, b], false);
}

/** an arrow's head at `tip`, pointing along `dir`, `size` px long */
export function arrowHead(tip: Vec2, dir: Vec2, head: ArrowHead, size: number): PathValue | null {
  if (head === 'none' || !(size > 0)) return null;
  const len = Math.hypot(dir[0], dir[1]) || 1, ux = dir[0] / len, uy = dir[1] / len, nx = -uy, ny = ux;
  const back = (k: number, side: number): Vec2 => [tip[0] - ux * size * k + nx * size * side, tip[1] - uy * size * k + ny * size * side];
  if (head === 'open') return straight([back(1, 0.6), tip, back(1, -0.6)], false);
  if (head === 'triangle') return straight([tip, back(1, 0.6), back(1, -0.6)], true);
  if (head === 'bar') return straight([back(0, 0.6), back(0, -0.6)], false);
  const r = size / 2, c = back(0.5, 0);
  return { ...trimLast(arcPoints(r, r, 0, 360, c[0], c[1])), closed: true };
}

/** the whole arrow: its line, then its heads as more contours */
export function arrowOutline(a: Vec2, b: Vec2, kind: ArrowKind, bend: number, start: ArrowHead, end: ArrowHead, size: number): PathValue {
  const line = arrowLine(a, b, kind, bend), n = line.v.length;
  // each end's direction: along the last bit of the line (its tangent when it curves)
  const dirAt = (k: 0 | 1): Vec2 => {
    if (k === 1) { const t = line.i?.[n - 1]; const from = t && (t[0] || t[1]) ? [line.v[n - 1][0] + t[0], line.v[n - 1][1] + t[1]] : line.v[n - 2]; return [line.v[n - 1][0] - from[0], line.v[n - 1][1] - from[1]]; }
    const t = line.o?.[0]; const to = t && (t[0] || t[1]) ? [line.v[0][0] + t[0], line.v[0][1] + t[1]] : line.v[1]; return [line.v[0][0] - to[0], line.v[0][1] - to[1]];
  };
  const heads = [arrowHead(line.v[0], dirAt(0), start, size), arrowHead(line.v[n - 1], dirAt(1), end, size)].filter((x): x is PathValue => !!x);
  return { ...line, contours: heads };
}

// ── the nodes ────────────────────────────────────────────────
export const PAINT: PropSchema = {
  fill: { type: 'paint', default: '#FFFFFF', label: 'Fill', group: 'Appearance', nullable: true },
  stroke: { type: 'paint', default: null, label: 'Stroke', group: 'Appearance', nullable: true },
  strokeWidth: { type: 'number', default: 2, label: 'Thickness', group: 'Appearance', min: 0, unit: 'px' },
  lineCap: { type: 'enum', default: 'butt', options: ['butt', 'round', 'square'], label: 'Caps', group: 'Appearance' },
  lineJoin: { type: 'enum', default: 'miter', options: ['miter', 'round', 'bevel'], label: 'Joins', group: 'Appearance' },
  ...STROKE_STYLE,
};
/** a line drawn, not filled: its stroke white and thick enough to be seen, round at its ends */
export const LINE_PAINT: PropSchema = {
  ...PAINT,
  fill: { ...PAINT.fill, default: null },
  stroke: { ...PAINT.stroke, default: '#FFFFFF' },
  strokeWidth: { ...PAINT.strokeWidth, default: 6 },
  lineCap: { ...PAINT.lineCap, default: 'round' },
  lineJoin: { ...PAINT.lineJoin, default: 'round' },
};
const TRIM: PropSchema = {
  trimStart: { type: 'number', default: 0, min: 0, max: 1, step: 0.01, label: 'Trim start', group: 'Trim', description: "the stroke drawn from this fraction of the outline's length; draw it on by animating this from 0, or the end from 0" },
  trimEnd: { type: 'number', default: 1, min: 0, max: 1, step: 0.01, label: 'Trim end', group: 'Trim', description: 'the stroke drawn up to this fraction; under the start, the two swap (as in Lottie)' },
  trimOffset: { type: 'number', default: 0, min: 0, max: 1, step: 0.01, label: 'Trim offset', group: 'Trim', description: 'shifts the window along the outline; keyframed, a run chases itself around the shape' },
};
export interface Painted extends TrimProps, StrokeStyleProps { fill: Paint; stroke: Paint; strokeWidth: number; lineCap: CanvasLineCap; lineJoin: CanvasLineJoin }

/** a node drawn from its outline: its drawing, bounds, trim and exports all from the one path */
export function outlineNode<P extends Painted>(def: { type: string; title: string; description: string; props: PropSchema; paint?: PropSchema; outline: (p: P) => PathValue; handles?: NodeType<P>['handles']; ai?: NodeType<P>['ai'] }): NodeType<P> {
  const node: NodeType<P> = {
    type: def.type, title: def.title, category: 'Shapes', description: def.description, ai: def.ai,
    // a fill and a stroke are two coats
    flat: (p) => !(p.fill && p.stroke && p.strokeWidth > 0),
    props: { ...def.props, ...(def.paint ?? PAINT), ...TRIM },
    outline: def.outline,
    path: (p) => toPath2D(def.outline(p)),
    bounds: (p) => pathBounds(def.outline(p), p.stroke ? { width: reachWidth(p), join: p.lineJoin, cap: p.lineCap } : undefined),
    inkBounds: (p) => node.bounds!(p, undefined as never),
    handles: def.handles,
    render: {
      canvas2d(ctx, p) {
        const o = def.outline(p);
        ctx.lineCap = p.lineCap; ctx.lineJoin = p.lineJoin;
        fillStroke(ctx, toPath2D(o), p, isTrimmed(p) ? { trimStart: p.trimStart, trimEnd: p.trimEnd, trimOffset: p.trimOffset, total: pathLength(o) } : undefined);
      },
    },
  };
  return node;
}

export /** a line's or an arrow's ends held to two layers (plan J1.3): they follow those layers' boxes, on the sides facing each other */
const HELD: PropSchema = {
  startLayer: { type: 'layer', default: null, nullable: true, animatable: false, label: 'Start layer', group: 'Ends', attach: 'start', attachGap: 'gap', description: 'the start follows this layer, leaving it by the side facing the end' },
  endLayer: { type: 'layer', default: null, nullable: true, animatable: false, label: 'End layer', group: 'Ends', attach: 'end', description: 'the end follows this layer, reaching it by the side facing the start' },
  gap: { type: 'number', default: 12, min: 0, label: 'Gap', group: 'Ends', unit: 'px', description: 'the space left between a held end and its layer' },
};
export const SIZE: PropSchema = { size: { type: 'vec2', default: [200, 200], label: 'Size', unit: 'px' } };
const ANGLES: PropSchema = {
  startAngle: { type: 'number', default: 0, label: 'Start angle', unit: 'deg', description: 'clockwise from the top' },
  endAngle: { type: 'number', default: 270, label: 'End angle', unit: 'deg', description: 'clockwise from the top' },
};

type Sized = Painted & { size: Vec2 };

export const polygon = outlineNode<Sized & { sides: number; roundness: number }>({
  type: 'shape.polygon', title: 'Polygon', description: 'a regular polygon: triangle, hexagon, octagon, badge',
  props: { ...SIZE, sides: { type: 'number', default: 6, min: 3, max: 64, step: 1, label: 'Sides' }, roundness: { type: 'number', default: 0, min: 0, label: 'Corner radius', unit: 'px' } },
  outline: (p) => polygonOutline(p.sides, p.size, p.roundness),
});

export const star = outlineNode<Sized & { points: number; inner: number; roundness: number }>({
  type: 'shape.star', title: 'Star', description: 'a star with branches: sparkle, badge, rating',
  props: {
    ...SIZE,
    points: { type: 'number', default: 5, min: 3, max: 64, step: 1, label: 'Branches' },
    inner: { type: 'number', default: 0.45, min: 0, max: 1, step: 0.01, label: 'Inner radius', description: 'the inner corners, as a fraction of the outer radius' },
    roundness: { type: 'number', default: 0, min: 0, label: 'Corner radius', unit: 'px' },
  },
  outline: (p) => starOutline(p.points, p.size, p.inner, p.roundness),
  // the inner radius, dragged from the centre to the first inner corner
  handles: (p) => [{ prop: 'inner', kind: 'distance', at: [(Math.abs(p.size[0]) / 2) * p.inner * Math.cos(rad(180 / Math.max(3, Math.round(p.points)))), (Math.abs(p.size[1]) / 2) * p.inner * Math.sin(rad(180 / Math.max(3, Math.round(p.points))))], factor: 1 / Math.max(1, Math.abs(p.size[0]) / 2) }],
});

export const line = outlineNode<Painted & { start: Vec2; end: Vec2 }>({
  type: 'shape.line', title: 'Line', description: 'a straight line between two points: rule, underline, connector',
  props: { start: { type: 'vec2', default: [-150, 0], label: 'Start', unit: 'px' }, end: { type: 'vec2', default: [150, 0], label: 'End', unit: 'px' }, ...HELD },
  paint: LINE_PAINT,
  outline: (p) => straight([p.start, p.end], false),
  handles: (p) => [{ prop: 'start', kind: 'point', at: p.start }, { prop: 'end', kind: 'point', at: p.end }],
});

export const arrow = outlineNode<Painted & { start: Vec2; end: Vec2; kind: ArrowKind; bend: number; startHead: ArrowHead; endHead: ArrowHead; headSize: number }>({
  type: 'shape.arrow', title: 'Arrow', description: 'an arrow, straight, curved or with elbows, its heads chosen: pointer, connector, direction',
  props: {
    start: { type: 'vec2', default: [-150, 0], label: 'Start', unit: 'px' },
    end: { type: 'vec2', default: [150, 0], label: 'End', unit: 'px' },
    kind: { type: 'enum', default: 'straight', options: ['straight', 'curved', 'elbow'], label: 'Line' },
    bend: { type: 'number', default: 60, label: 'Bend', unit: 'px', description: 'how far a curved arrow bows from the straight line' },
    startHead: { type: 'enum', default: 'none', options: ['none', 'open', 'triangle', 'circle', 'bar'], label: 'Start head' },
    endHead: { type: 'enum', default: 'open', options: ['none', 'open', 'triangle', 'circle', 'bar'], label: 'End head' },
    headSize: { type: 'number', default: 24, min: 0, label: 'Head size', unit: 'px' },
    ...HELD,
  },
  paint: LINE_PAINT,
  outline: (p) => arrowOutline(p.start, p.end, p.kind, p.bend, p.startHead, p.endHead, p.headSize),
  handles: (p) => [{ prop: 'start', kind: 'point', at: p.start }, { prop: 'end', kind: 'point', at: p.end }],
});

export const ring = outlineNode<Sized & { thickness: number; startAngle: number; endAngle: number; roundEnds: boolean }>({
  type: 'shape.ring', title: 'Ring', description: 'a ring, or a band of it between two angles: donut, progress, gauge',
  props: {
    ...SIZE,
    thickness: { type: 'number', default: 40, min: 0, label: 'Thickness of the ring', unit: 'px' },
    ...ANGLES, endAngle: { ...ANGLES.endAngle, default: 360 },
    roundEnds: { type: 'bool', default: false, label: 'Round ends' },
  },
  outline: (p) => ringOutline(p.size, p.thickness, p.startAngle, p.endAngle, p.roundEnds),
  // the thickness, dragged in from the top of the ring
  handles: (p) => [{ prop: 'thickness', kind: 'distance', at: [0, -Math.abs(p.size[1]) / 2 + p.thickness], from: [0, -Math.abs(p.size[1]) / 2] }],
});

export const arc = outlineNode<Sized & { startAngle: number; endAngle: number }>({
  type: 'shape.arc', title: 'Arc', description: 'an open arc of a circle, for a stroke: progress, gauge, swoosh',
  props: { ...SIZE, ...ANGLES },
  paint: LINE_PAINT,
  outline: (p) => arcOutline(p.size, p.startAngle, p.endAngle),
});

export const pie = outlineNode<Sized & { startAngle: number; endAngle: number; inner: number }>({
  type: 'shape.pie', title: 'Pie slice', description: 'a slice of a circle between two angles, or of a ring: pie chart, pac-man, timer',
  props: { ...SIZE, ...ANGLES, endAngle: { ...ANGLES.endAngle, default: 300 }, inner: { type: 'number', default: 0, min: 0, max: 1, step: 0.01, label: 'Inner radius', description: 'a hole in the middle, as a fraction of the radius' } },
  outline: (p) => pieOutline(p.size, p.startAngle, p.endAngle, p.inner),
});

export const GEOMETRIC_SHAPES = [polygon, star, line, arrow, ring, arc, pie];

/** a smooth path through these points (Catmull-Rom: each tangent along its two neighbours, a third of the way) */
export function smoothThrough(points: Vec2[], closed: boolean, tension = 1): PathValue {
  const n = points.length, v: Vec2[] = [], i: Vec2[] = [], o: Vec2[] = [];
  for (let k = 0; k < n; k++) {
    const a = points[closed ? (k - 1 + n) % n : Math.max(0, k - 1)], b = points[closed ? (k + 1) % n : Math.min(n - 1, k + 1)];
    const t: Vec2 = [((b[0] - a[0]) / 6) * tension, ((b[1] - a[1]) / 6) * tension];
    v.push(pt(points[k]));
    i.push(!closed && k === 0 ? [0, 0] : pt([-t[0], -t[1]]));
    o.push(!closed && k === n - 1 ? [0, 0] : pt(t));
  }
  return { v, i, o, closed };
}
