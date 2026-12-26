// Camera and depth (plan K17): the layers seen from above and from the side by their depth, with the camera, what it
// frames and the depth it keeps sharp; how sharp each layer is; and the camera moved, zoomed and focused from the picture.

import type { Vec2 } from '@tramme/core';

/** the camera as the composition has it now (its defaults where it has none) */
export interface Cam { pan: Vec2; zoom: number; perspective: number; focus: number; blur: number }
export const CAMERA_DEFAULTS: Cam = { pan: [0, 0], zoom: 1, perspective: 1000, focus: 0, blur: 0 };

/** a layer in the depth views: its extent across the picture (x) and down it (y), its depth */
export interface DepthItem { id: string; x0: number; x1: number; y0: number; y1: number; depth: number }

/** the blur a layer gets at a depth (as the renderer draws it): `blur` for every 1000 px away from the focus */
export const blurAt = (cam: Cam, depth: number) => (cam.blur > 0 ? (cam.blur * Math.abs(depth - cam.focus)) / 1000 : 0);

/**
 * One depth view (from above: across is x; from the side: across is y) fitted in a box of `size`: where an across
 * position and a depth go, the camera's place, the lines of what it frames and the focus. Depth grows away from the
 * camera, which sits at -perspective, at the bottom.
 */
export function depthView(items: DepthItem[], cam: Cam, comp: Vec2, axis: 'x' | 'y', size: Vec2) {
  const across = axis === 'x' ? comp[0] : comp[1], panA = axis === 'x' ? cam.pan[0] : cam.pan[1];
  const camAt = across / 2 + panA, eye = -cam.perspective;
  const depths = [0, cam.focus, ...items.map((i) => i.depth)];
  const far = Math.max(cam.perspective * 0.5, ...depths) + cam.perspective * 0.25, near = eye - cam.perspective * 0.1;
  const lo = Math.min(0, ...items.map((i) => (axis === 'x' ? i.x0 : i.y0)), camAt - across), hi = Math.max(across, ...items.map((i) => (axis === 'x' ? i.x1 : i.y1)), camAt + across);
  const pad = 8, kx = (size[0] - 2 * pad) / (hi - lo), ky = (size[1] - 2 * pad) / (far - near);
  const toView = (a: number, d: number): Vec2 => [pad + (a - lo) * kx, size[1] - pad - (d - near) * ky];
  const fromView = (_x: number, y: number) => near + (size[1] - pad - y) / ky;
  // what the camera frames: at depth 0 the picture's width divided by the zoom, widening behind it
  const half = across / 2 / cam.zoom, edge = (side: -1 | 1, d: number) => camAt + side * half * ((d - eye) / (0 - eye));
  return {
    toView, fromView,
    camera: toView(camAt, eye),
    frame: ([-1, 1] as const).map((side) => [toView(camAt, eye), toView(edge(side, far), far)] as [Vec2, Vec2]),
    focus: [toView(lo, cam.focus), toView(hi, cam.focus)] as [Vec2, Vec2],
    screen: [toView(edge(-1, 0), 0), toView(edge(1, 0), 0)] as [Vec2, Vec2],
    layers: items.map((i) => ({ id: i.id, depth: i.depth, a: toView(axis === 'x' ? i.x0 : i.y0, i.depth), b: toView(axis === 'x' ? i.x1 : i.y1, i.depth), blur: blurAt(cam, i.depth) })),
  };
}

/** the camera panned so the picture follows a drag of d composition pixels (the content moves with the pointer) */
export const pannedBy = (cam: Cam, d: Vec2): Vec2 => [Math.round((cam.pan[0] - d[0] / cam.zoom) * 10) / 10, Math.round((cam.pan[1] - d[1] / cam.zoom) * 10) / 10];

/** the camera zoomed by a factor, kept within its bounds */
export const zoomedBy = (cam: Cam, k: number) => Math.round(Math.min(20, Math.max(0.05, cam.zoom * k)) * 1000) / 1000;
