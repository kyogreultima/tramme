// Zooming and moving the picture's view (plan K11): about the pointer, by steps, to fit the selection; and what the
// keys and the wheel ask of the view, which the viewport answers.

import type { Vec2 } from '@tramme/core';
import { digitOf } from './keyboard.ts';

export const MIN_ZOOM = 0.05, MAX_ZOOM = 32;
/** the steps Ctrl+plus and Ctrl+minus go by */
export const ZOOM_STEPS = [0.05, 0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32];

export const clampZoom = (s: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, s));

/** the next step up (dir 1) or down (-1) from a zoom */
export function zoomStep(scale: number, dir: 1 | -1): number {
  if (dir > 0) return ZOOM_STEPS.find((s) => s > scale * 1.001) ?? MAX_ZOOM;
  return [...ZOOM_STEPS].reverse().find((s) => s < scale / 1.001) ?? MIN_ZOOM;
}

/**
 * The view's offset that keeps the point under the pointer where it is when the zoom goes from `scale` to `next`:
 * `at` the pointer in the view's box, `left`/`top` where the picture's corner is now, `origin` where a picture of the new
 * size sits before the view is moved.
 */
export function panAbout(at: Vec2, scale: number, next: number, left: number, top: number, origin: Vec2): Vec2 {
  const u: Vec2 = [(at[0] - left) / scale, (at[1] - top) / scale];
  return [at[0] - u[0] * next - origin[0], at[1] - u[1] * next - origin[1]];
}

/**
 * The zoom and offset that frame a box of the picture (composition pixels) in the room the view has, with a margin;
 * `origin` gives where a picture of a size sits before it is moved, `room` the view's free width and height and its
 * middle.
 */
export function frameBoxView(box: { x: number; y: number; w: number; h: number }, comp: Vec2, room: { w: number; h: number; mid: Vec2 }, origin: (w: number, h: number) => Vec2, margin = 0.1): { scale: number; pan: Vec2 } {
  const w = Math.max(1, box.w), h = Math.max(1, box.h);
  const scale = clampZoom(Math.min((room.w * (1 - 2 * margin)) / w, (room.h * (1 - 2 * margin)) / h));
  const o = origin(comp[0] * scale, comp[1] * scale), cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  return { scale, pan: [room.mid[0] - (o[0] + cx * scale), room.mid[1] - (o[1] + cy * scale)] };
}

/** what the keys ask of the view: the viewport puts its answers here while it is shown */
export const viewControl: { fit?: () => void; frameSelection?: () => void; actual?: () => void; step?: (dir: 1 | -1) => void } = {};

/** a move of the view made with Space held: the Space let go then does not play (plan K11) */
export const spacePan = { used: false };

/** the view's key, if this is one: Shift+1 fits, Shift+2 frames the selection, Ctrl+0 is 100 %, Ctrl+plus and Ctrl+minus step (by the key's place, plan K20) */
export function viewKey(e: { key: string; code: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }): 'fit' | 'selection' | 'actual' | 'in' | 'out' | null {
  const mod = e.ctrlKey || e.metaKey;
  if (e.altKey) return null;
  // by the key's place: Shift and 1 on every keyboard, the digit printed or not (plan K20)
  if (!mod && e.shiftKey && e.code && digitOf(e) === 1) return 'fit';
  if (!mod && e.shiftKey && e.code && digitOf(e) === 2) return 'selection';
  if (mod && !e.shiftKey && (e.code === 'Digit0' || e.code === 'Numpad0' || e.key === '0')) return 'actual';
  if (mod && (e.code === 'Equal' || e.code === 'NumpadAdd' || e.key === '+' || e.key === '=')) return 'in';
  if (mod && (e.code === 'Minus' || e.code === 'NumpadSubtract' || e.key === '-' || e.key === '_')) return 'out';
  return null;
}
