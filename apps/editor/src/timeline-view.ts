// Moving around a long timeline (plan L10): the view kept on the playhead while it plays (by page or continuously), a
// zoom that keeps a time where it is, the span of the chosen clips framed, and the overview strip's view window.

import { subtree, type Composition } from '@tramme/core';

export type FollowMode = 'page' | 'smooth' | 'off';

/** where the view scrolls to keep the playhead (`x` in the content) in view while playing; null: it stays */
export function followScroll(mode: FollowMode, x: number, scroll: number, width: number, margin = 24): number | null {
  if (mode === 'off' || width <= 0) return null;
  if (mode === 'smooth') { const want = Math.max(0, x - width / 3); return Math.abs(want - scroll) < 0.5 ? null : want; }
  return x > scroll + width - margin || x < scroll ? Math.max(0, x - margin) : null;
}

/** the scroll that keeps the time `at`, now `screenX` pixels into the view, at the same place after a zoom to `pps` */
export const zoomKeeping = (at: number, screenX: number, pps: number, pad: number) => Math.max(0, pad + at * pps - screenX);

/** the span of the chosen layers (with what they hold): their earliest start and latest end; null without one */
export function selectionSpan(c: Composition, ids: readonly string[]): [number, number] | null {
  const all = ids.filter((id) => c.layers[id]).flatMap((id) => subtree(c, id));
  if (!all.length) return null;
  return [Math.min(...all.map((id) => c.layers[id].in ?? 0)), Math.max(...all.map((id) => c.layers[id].out ?? c.duration))];
}

/** the zoom (px/s) and scroll that frame [a, b] in a view `width` wide, a little room on each side */
export function frameSpan(a: number, b: number, width: number, pad: number, most: number): { pps: number; scroll: number } {
  const span = Math.max(1e-3, b - a), room = Math.min(48, width * 0.08);
  const pps = Math.min(most, Math.max(1, (width - 2 * room) / span));
  return { pps, scroll: Math.max(0, pad + a * pps - room) };
}

/** the overview strip: the view window as a share of the whole [left, width], both 0 to 1 */
export function viewWindow(scroll: number, width: number, total: number): [number, number] {
  if (total <= 0) return [0, 1];
  const w = Math.min(1, width / total);
  return [Math.min(1 - w, Math.max(0, scroll / total)), w];
}

/**
 * The rows to draw (plan L19): those within `margin` px of the view, by their heights; the room the others take kept
 * by two spacers so the scroll stays as it is.
 */
export function visibleRows(heights: readonly number[], scrollTop: number, viewH: number, margin = 240): { from: number; to: number; before: number; after: number } {
  let y = 0, from = heights.length, to = heights.length, before = 0;
  for (let i = 0; i < heights.length; i++) {
    const top = y, bottom = y + heights[i];
    if (from === heights.length && bottom >= scrollTop - margin) { from = i; before = top; }
    if (top > scrollTop + viewH + margin) { to = i; break; }
    y = bottom;
  }
  const all = heights.reduce((s, h) => s + h, 0);
  const drawn = heights.slice(from, to).reduce((s, h) => s + h, 0);
  return { from: Math.min(from, to), to, before, after: Math.max(0, all - before - drawn) };
}

/** whether a span of time [a, b] meets the time window [t0, t1] */
export const inWindow = (a: number, b: number, t0: number, t1: number) => b >= t0 && a <= t1;

/**
 * Keys too close to be told apart (more than one in `px` pixels), thinned to one a bucket for the drawing (plan L19):
 * the indexes kept, every chosen key among them.
 */
export function thinKeys(times: readonly number[], k: number, px = 3, keep: (i: number) => boolean = () => false): number[] {
  const out: number[] = [];
  let last = -Infinity;
  times.forEach((tk, i) => {
    const x = tk * k;
    if (keep(i) || x - last >= px) { out.push(i); last = x; }
  });
  return out;
}
