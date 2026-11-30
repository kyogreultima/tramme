// The volume of a time field: one property's value over time across the
// elements a time field spreads it over: the siblings a timeField modifier
// ranks or the instances of a distribution.
// Each element reads the same animation at its own instant, t minus its
// delay; laid as rows (the elements, in the order of their delay) and columns
// (the time), the cut of the field shows as the slant of the picture. Pure:
// the editor reads the values through the Evaluator, draws the volume and
// sets the field's angle from it.

import { fieldOf, type TimeField } from './modifiers.ts';
import type { Vec2 } from './types.ts';

/** one element the field reads: where it stands, its rank */
export interface FieldElement { id: string; pos: Vec2; index: number }

/**
 * Each element's delay (s) under a field, as the field reads it: over the
 * points of `extent` (the frame's corners for a modifier, the instances
 * themselves for a distribution), from `center` for a distance.
 */
export function fieldDelays(f: TimeField, elements: FieldElement[], extent: Vec2[], center?: Vec2): number[] {
  const field = fieldOf(f, extent, f.mode === 'distance' ? center ?? f.center : undefined);
  return elements.map((e) => field(e.pos[0], e.pos[1], e.index, elements.length, 0));
}

export interface TimeVolume {
  /** the rows' elements, from the first to run to the last */
  order: number[];
  /** rows × columns, each value brought to 0..1 over the whole volume (0.5 everywhere when it never changes) */
  cells: number[][];
}

/** the rows (each element's values over the same instants) ordered by their delay, the values brought to 0..1 together */
export function timeVolume(rows: number[][], delays: number[]): TimeVolume {
  const order = rows.map((_, i) => i).sort((a, b) => (delays[a] ?? 0) - (delays[b] ?? 0) || a - b);
  let lo = Infinity, hi = -Infinity;
  for (const row of rows) for (const v of row) if (Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const span = hi - lo;
  return { order, cells: order.map((i) => rows[i].map((v) => (Number.isFinite(v) && span > 1e-9 ? (v - lo) / span : 0.5))) };
}

/** a value read as one number for the volume: a number itself, a vector's length, a colour's brightness */
export function volumeNumber(v: unknown): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (Array.isArray(v) && v.every((x) => typeof x === 'number')) return Math.hypot(...(v as number[]));
  if (typeof v === 'string') {
    const m = /^#([0-9a-f]{6})/i.exec(v.trim());
    if (m) { const x = parseInt(m[1], 16); return (0.2126 * (x >> 16) + 0.7152 * ((x >> 8) & 255) + 0.0722 * (x & 255)) / 255; }
  }
  return NaN;
}

/** the field's direction (degrees, as the modifier reads it: 0 to the right, 90 down, y down) of a drag from the dial's centre */
export const angleOfDrag = (dx: number, dy: number): number => Math.round(((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360);
