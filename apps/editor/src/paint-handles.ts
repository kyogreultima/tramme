// A gradient's points on the picture (plan J9.4): its ends or its centre, its radius or its angle, and each stop,
// dragged where the layer is. Shown for the fill or the stroke the inspector asked to edit in the picture.

import { signal } from '@preact/signals';
import type { Paint, Vec2 } from '@tramme/core';

/** the paint edited in the picture: which layer, which property */
export const paintEdit = signal<{ layer: string; prop: string } | null>(null);

export interface PaintHandle { key: string; at: Vec2; stop?: boolean }
type G = Exclude<Paint, string | null>;

const r1 = (v: number) => Math.round(v * 10) / 10;
const lerp = (a: Vec2, b: Vec2, u: number): Vec2 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
/** where a conic gradient's angle handle and its stops sit: this far from its centre */
const CONIC_R = 80;
const onCircle = (c: Vec2, deg: number, r = CONIC_R): Vec2 => { const a = ((deg - 90) * Math.PI) / 180; return [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]; };

/** the points a paint shows, in the layer's space; none for a colour or a pattern */
export function paintHandles(p: Paint): PaintHandle[] {
  if (!p || typeof p === 'string' || p.type === 'pattern' || p.type === 'image') return [];
  if (p.type === 'mesh') { const [x, y, w, h] = p.box; return [{ key: 'boxA', at: [x, y] }, { key: 'boxB', at: [x + w, y + h] }]; }
  // the stops between the ends (one at an end is moved with that end: in the inspector to bring it in)
  const stops = (along: (u: number) => Vec2): PaintHandle[] => p.stops.flatMap(([o], i) => (o > 0.001 && o < 0.999 || p.type === 'conic' ? [{ key: `stop:${i}`, at: along(o), stop: true }] : []));
  if (p.type === 'linear') return [{ key: 'from', at: p.from }, { key: 'to', at: p.to }, ...stops((u) => lerp(p.from, p.to, u))];
  if (p.type === 'radial') { const edge: Vec2 = [p.center[0] + p.radius, p.center[1]]; return [{ key: 'center', at: p.center }, { key: 'radius', at: edge }, ...stops((u) => lerp(p.center, edge, u))]; }
  return [{ key: 'center', at: p.center }, { key: 'angle', at: onCircle(p.center, p.angle) }, ...stops((u) => onCircle(p.center, p.angle + u * 360, CONIC_R * 0.7))];
}

/** the line or circle a paint's stops sit on, to draw under its points */
export function paintGuide(p: Paint): { line?: [Vec2, Vec2]; circle?: { c: Vec2; r: number } } | null {
  if (!p || typeof p === 'string') return null;
  if (p.type === 'linear') return { line: [p.from, p.to] };
  if (p.type === 'radial') return { line: [p.center, [p.center[0] + p.radius, p.center[1]]] };
  if (p.type === 'conic') return { circle: { c: p.center, r: CONIC_R * 0.7 } };
  return null;
}

/** the paint with one of its points dragged to q (the layer's space): a stop slides along its line or round its circle */
export function movePaintHandle(p: G, key: string, q: Vec2): G {
  const pt: Vec2 = [r1(q[0]), r1(q[1])];
  if (p.type === 'mesh') {
    const [x, y, w, h] = p.box;
    if (key === 'boxA') return { ...p, box: [pt[0], pt[1], Math.max(1, r1(x + w - pt[0])), Math.max(1, r1(y + h - pt[1]))] };
    if (key === 'boxB') return { ...p, box: [x, y, Math.max(1, r1(pt[0] - x)), Math.max(1, r1(pt[1] - y))] };
    return p;
  }
  if (p.type === 'pattern' || p.type === 'image') return p;
  const stop = /^stop:(\d+)$/.exec(key);
  if (stop) {
    const i = Number(stop[1]);
    let u: number;
    if (p.type === 'conic') u = ((((Math.atan2(q[1] - p.center[1], q[0] - p.center[0]) * 180) / Math.PI + 90 - p.angle) % 360) + 360) % 360 / 360;
    else {
      const a = p.type === 'linear' ? p.from : p.center, b: Vec2 = p.type === 'linear' ? p.to : [p.center[0] + p.radius, p.center[1]];
      const d: Vec2 = [b[0] - a[0], b[1] - a[1]], len2 = d[0] * d[0] + d[1] * d[1] || 1;
      u = ((q[0] - a[0]) * d[0] + (q[1] - a[1]) * d[1]) / len2;
    }
    const o = Math.round(Math.min(1, Math.max(0, u)) * 1000) / 1000;
    return { ...p, stops: p.stops.map((s, j) => (j === i ? [o, s[1]] : s)) };
  }
  if (p.type === 'linear') return key === 'from' ? { ...p, from: pt } : key === 'to' ? { ...p, to: pt } : p;
  if (p.type === 'radial') return key === 'center' ? { ...p, center: pt } : key === 'radius' ? { ...p, radius: Math.max(1, r1(Math.hypot(q[0] - p.center[0], q[1] - p.center[1]))) } : p;
  if (key === 'center') return { ...p, center: pt };
  if (key === 'angle') return { ...p, angle: Math.round(((((Math.atan2(q[1] - p.center[1], q[0] - p.center[0]) * 180) / Math.PI + 90) % 360) + 360) % 360) };
  return p;
}
