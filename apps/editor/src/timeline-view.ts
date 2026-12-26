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
