// A mesh gradient's colours (plan J9.2): a grid of colours spread over a box, each mixed smoothly into its
// neighbours (within each cell, from its four corners, eased so no line shows where two cells meet), in the
// gradient's colour space. The preview draws it from a small picture of it, the SVG export as a grid of tiny squares.

import { mixColor } from './color.ts';
import type { Paint } from './registry.ts';

export type MeshPaint = Extract<Paint, { type: 'mesh' }>;

const ease = (x: number) => x * x * (3 - 2 * x);

/** the colour at (u, v) of the box (0 to 1 each way: its top left is 0, 0) */
export function meshColorAt(p: MeshPaint, u: number, v: number): string {
  const cols = Math.max(2, Math.min(4, Math.round(p.columns))), rows = Math.max(2, Math.min(4, Math.round(p.rows)));
  const at = (c: number, r: number) => p.colors[r * cols + c] ?? p.colors[p.colors.length - 1] ?? '#000000';
  const x = Math.min(cols - 1, Math.max(0, u * (cols - 1))), y = Math.min(rows - 1, Math.max(0, v * (rows - 1)));
  const c0 = Math.min(cols - 2, Math.floor(x)), r0 = Math.min(rows - 2, Math.floor(y)), fx = ease(x - c0), fy = ease(y - r0), space = p.space ?? 'srgb';
  const top = mixColor(at(c0, r0), at(c0 + 1, r0), fx, space, true), bottom = mixColor(at(c0, r0 + 1), at(c0 + 1, r0 + 1), fx, space, true);
  return mixColor(top, bottom, fy, space, true);
}

/** whether a mesh is as it should be: 2 to 4 columns and rows, a colour for each crossing, a box with a size */
export const meshShaped = (p: { box?: unknown; columns?: unknown; rows?: unknown; colors?: unknown }): boolean =>
  Array.isArray(p.box) && p.box.length === 4 && p.box.every((x) => typeof x === 'number' && Number.isFinite(x))
  && Number.isInteger(p.columns) && Number.isInteger(p.rows) && (p.columns as number) >= 2 && (p.columns as number) <= 4 && (p.rows as number) >= 2 && (p.rows as number) <= 4
  && Array.isArray(p.colors) && p.colors.length === (p.columns as number) * (p.rows as number);
