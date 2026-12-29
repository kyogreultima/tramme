// Drawing tools in the picture (plan K12): which tool a key chooses, and the layers a drag, a click or a stroke makes:
// a rectangle or an ellipse at the size dragged (Shift: even sides, Alt: from its middle), a line or an arrow, a shape
// drawn with the pen point by point, or by hand with the pencil.

import type { PathValue, Vec2 } from '@tramme/core';
import { simplify } from './retouch.ts';

export type DrawTool = 'select' | 'text' | 'rect' | 'ellipse' | 'line' | 'arrow' | 'pen' | 'pencil' | 'hand' | 'camera' | 'dropper';
/** the bar's tools, with their keys (the line's key, again, gives the arrow) */
export const DRAW_TOOLS: { id: DrawTool; key: string; shift?: boolean }[] = [
  { id: 'select', key: 'v' }, { id: 'text', key: 't' }, { id: 'rect', key: 'r' }, { id: 'ellipse', key: 'e' },
  { id: 'line', key: 'l', shift: true }, { id: 'arrow', key: 'l', shift: true }, { id: 'pen', key: 'p' }, { id: 'pencil', key: 'n' }, { id: 'hand', key: 'h' },
  // the composition's camera, moved and zoomed in the picture, focused by a click on a layer (plan K17)
  { id: 'camera', key: 'c' },
  // the pipette with its loupe: the colour under the pointer copied, Shift gives it to the chosen layers (plan K19)
  { id: 'dropper', key: 'd' },
];

/** the tool a key chooses: none with Ctrl, Alt or a field; Shift+L goes from the line to the arrow and back */
export function toolForKey(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }, current: DrawTool): DrawTool | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  const k = e.key.toLowerCase();
  if (k === 'l' && e.shiftKey) return current === 'line' ? 'arrow' : 'line';
  if (e.shiftKey) return null;
  return DRAW_TOOLS.find((x) => x.key === k && !x.shift)?.id ?? null;
}

/** a drag shorter than this is a click */
export const CLICK_PX = 3;

/** a box dragged from a to b: even sides with Shift, from its middle with Alt; its middle and size */
export function dragBox(a: Vec2, b: Vec2, o: { even?: boolean; fromMiddle?: boolean } = {}): { position: Vec2; size: Vec2 } {
  let dx = b[0] - a[0], dy = b[1] - a[1];
  if (o.even) { const m = Math.max(Math.abs(dx), Math.abs(dy)); dx = Math.sign(dx || 1) * m; dy = Math.sign(dy || 1) * m; }
  if (o.fromMiddle) return { position: [a[0], a[1]], size: [Math.abs(dx) * 2, Math.abs(dy) * 2] };
  return { position: [a[0] + dx / 2, a[1] + dy / 2], size: [Math.abs(dx), Math.abs(dy)] };
}

/** an open path from its points (composition px): its middle as the layer's position, the points around it */
export function openPath(points: Vec2[], tangents?: { i: Vec2; o: Vec2 }[], closed = false): { position: Vec2; path: PathValue } {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const v = points.map((p): Vec2 => [+(p[0] - cx).toFixed(2), +(p[1] - cy).toFixed(2)]);
  return { position: [cx, cy], path: { v, ...(tangents ? { i: tangents.map((x) => x.i), o: tangents.map((x) => x.o) } : {}), closed } };
}

/** b moved round a to the nearest multiple of 45°, as far from it (Shift on a line, a pen point and its handle) */
export function snap45(a: Vec2, b: Vec2): Vec2 {
  const ang = Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) / (Math.PI / 4)) * (Math.PI / 4), len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return [+(a[0] + Math.cos(ang) * len).toFixed(4), +(a[1] + Math.sin(ang) * len).toFixed(4)];
}

/** a line from a to b (Shift: at a multiple of 45°); an arrow adds its head at b */
export function lineShape(a: Vec2, b: Vec2, o: { arrow?: boolean; snap?: boolean; head?: number } = {}): { position: Vec2; path: PathValue } {
  const end = o.snap ? snap45(a, b) : b;
  if (!o.arrow) return openPath([a, end]);
  // the head: two wings back from the tip, drawn as one stroke (tail, tip, a wing, the tip, the other wing)
  const ang = Math.atan2(end[1] - a[1], end[0] - a[0]), len = Math.hypot(end[0] - a[0], end[1] - a[1]), h = o.head ?? Math.min(36, Math.max(10, len * 0.25));
  const wing = (s: number): Vec2 => [end[0] - Math.cos(ang + s * 0.5) * h, end[1] - Math.sin(ang + s * 0.5) * h];
  return openPath([a, end, wing(1), end, wing(-1)]);
}

/**
 * A stroke drawn by hand made into a smooth path: reduced to its shape (at most `max` points, the ends kept), then
 * rounded through its points (each point's tangents along its neighbours); closed when it ends where it began.
 */
export function pencilPath(points: Vec2[], o: { eps?: number; max?: number; closeWithin?: number } = {}): { position: Vec2; path: PathValue } | null {
  if (points.length < 2) return null;
  const pts = simplify(points as [number, number][], o.max ?? 96, o.eps ?? 1.5) as Vec2[];
  const first = pts[0], last = pts[pts.length - 1];
  const closed = pts.length > 3 && Math.hypot(first[0] - last[0], first[1] - last[1]) < (o.closeWithin ?? 12);
  const v = closed ? pts.slice(0, -1) : pts, n = v.length;
  const at = (k: number) => v[closed ? (k + n) % n : Math.max(0, Math.min(n - 1, k))];
  const tangents = v.map((_, k) => {
    if (!closed && (k === 0 || k === n - 1)) return { i: [0, 0] as Vec2, o: [0, 0] as Vec2 };
    const p = at(k - 1), q = at(k + 1), t: Vec2 = [(q[0] - p[0]) / 6, (q[1] - p[1]) / 6];
    return { i: [-t[0], -t[1]] as Vec2, o: t };
  });
  return openPath(v, tangents, closed);
}

/** a point of a shape drawn with the pen: where it was pressed and, when dragged, its outgoing handle; `broken`
 * (Alt held while dragging): the handle goes out alone, the curve comes in straight (a corner) */
export interface PenPoint { p: Vec2; out?: Vec2; broken?: boolean }

/** the pen's points made into a path; the handle dragged out, its opposite in (a smooth point), none in where broken */
export function penPath(points: PenPoint[], closed: boolean): { position: Vec2; path: PathValue } {
  const tangents = points.map((x) => { const o = x.out ? ([x.out[0] - x.p[0], x.out[1] - x.p[1]] as Vec2) : ([0, 0] as Vec2); return { i: (x.broken ? [0, 0] : [-o[0], -o[1]]) as Vec2, o }; });
  return openPath(points.map((x) => x.p), tangents, closed);
}

/** a path drawn in the composition's space carried into a layer's own (the inverse of its world matrix): a mask the
 * pen draws on it (plan J7.1) */
export function intoLayer(pv: PathValue, at: Vec2, inverse: { a: number; b: number; c: number; d: number; e: number; f: number }): PathValue {
  const pt = ([x, y]: Vec2): Vec2 => { const X = x + at[0], Y = y + at[1]; return [+(inverse.a * X + inverse.c * Y + inverse.e).toFixed(2), +(inverse.b * X + inverse.d * Y + inverse.f).toFixed(2)]; };
  const lin = ([x, y]: Vec2): Vec2 => [+(inverse.a * x + inverse.c * y).toFixed(2), +(inverse.b * x + inverse.d * y).toFixed(2)];
  return { v: pv.v.map(pt), ...(pv.i ? { i: pv.i.map(lin) } : {}), ...(pv.o ? { o: pv.o.map(lin) } : {}), closed: true };
}

/** what a tool draws, as a layer's kind, place and settings (the colours chosen by the caller) */
export type Drawn =
  | { node: 'shape.rect' | 'shape.ellipse'; position: Vec2; size: Vec2 }
  | { node: 'shape.path'; position: Vec2; path: PathValue; filled: boolean }
  | { node: 'text'; position: Vec2 };

/**
 * The layer a drawing makes, from the editor's own new layer of that kind (newLayer: its name, its colours, its size by
 * default when `size` is left out): a line, an arrow and an open stroke are outlined in the ink colour, round at their
 * ends; a closed shape is filled.
 */
export function drawnLayer(base: { type: string; name?: string; transform?: Record<string, unknown>; props?: Record<string, unknown> }, d: Drawn, ink: string): typeof base {
  const props: Record<string, unknown> = { ...(base.props ?? {}) };
  if (d.node === 'shape.rect' || d.node === 'shape.ellipse') props.size = [Math.max(1, Math.round(d.size[0])), Math.max(1, Math.round(d.size[1]))];
  if (d.node === 'shape.path') {
    props.path = d.path;
    if (!d.filled) Object.assign(props, { fill: null, stroke: ink, strokeWidth: 6, lineCap: 'round', lineJoin: 'round' });
  }
  return { ...base, transform: { ...(base.transform ?? {}), position: [Math.round(d.position[0] * 100) / 100, Math.round(d.position[1] * 100) / 100] }, props };
}
