// Cropping in the picture (plan K10): the whole picture of an image or video layer laid out in the layer's own space,
// its frame dragged by its edges and corners inside it (a free shape or a fixed ratio), the picture slid under the
// frame, and the props and position that keep the picture where it was once the frame is changed.

import { applyOps, pictureRect, type Op, type TrammeDoc, type Vec2 } from '@tramme/core';
import { editAtOps, propPath } from './model.ts';

export interface Box { x: number; y: number; w: number; h: number }
export type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
export const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
/** the ratios offered: free, the picture's own, then the common ones */
export const RATIOS: { id: string; ratio: number | 'source' | null }[] = [
  { id: 'free', ratio: null }, { id: 'source', ratio: 'source' }, { id: '1:1', ratio: 1 }, { id: '4:5', ratio: 4 / 5 }, { id: '4:3', ratio: 4 / 3 }, { id: '16:9', ratio: 16 / 9 }, { id: '9:16', ratio: 9 / 16 },
];
const MIN = 8;

/** the props a crop reads */
export interface CropProps { size: Vec2; fit: string; focus: Vec2; zoom?: number; offset?: Vec2; box?: [number, number, number, number] | null }

/** what can be cropped: an image framed by cover, contain or its own size, a video filling its frame (cover) */
export function croppable(type: string, p: Partial<CropProps>): boolean {
  return (type === 'image' && p.fit !== 'fill') || (type === 'video' && (p.fit ?? 'cover') === 'cover');
}

/** where the whole picture sits in the layer's own space, its frame centred on the origin (as the nodes draw it) */
export function pictureBox(type: string, p: CropProps, srcW: number, srcH: number): Box {
  const [w, h] = p.size;
  if (type === 'video') return pictureRect(p.fit, w, h, srcW, srcH, p.focus);
  const [x0, y0, x1, y1] = p.box ?? [0, 0, srcW, srcH], bw = x1 - x0, bh = y1 - y0, zoom = p.zoom ?? 1, off = p.offset ?? [0, 0];
  const s = (p.fit === 'cover' ? Math.max(w / bw, h / bh) : p.fit === 'contain' ? Math.min(w / bw, h / bh) : 1) * zoom;
  let ox = -(x0 + bw * p.focus[0]) * s + off[0], oy = -(y0 + bh * p.focus[1]) * s + off[1];
  if (p.fit === 'cover') { ox = Math.min(-w / 2, Math.max(w / 2 - srcW * s, ox)); oy = Math.min(-h / 2, Math.max(h / 2 - srcH * s, oy)); }
  return { x: ox, y: oy, w: srcW * s, h: srcH * s };
}

/** the frame as a box in the layer's own space */
export const frameBox = (size: Vec2): Box => ({ x: -size[0] / 2, y: -size[1] / 2, w: size[0], h: size[1] });

/** a box kept inside another (moved in first, then cut) */
function inside(b: Box, within: Box): Box {
  const w = Math.min(b.w, within.w), h = Math.min(b.h, within.h);
  return { x: Math.min(within.x + within.w - w, Math.max(within.x, b.x)), y: Math.min(within.y + within.h - h, Math.max(within.y, b.y)), w, h };
}

/**
 * The frame dragged by a handle by d (layer space), inside the picture: a corner keeps a ratio when one is set, and an
 * edge then grows the other side about the middle.
 */
export function dragFrame(f0: Box, handle: Handle, d: Vec2, pic: Box, ratio: number | null): Box {
  let l = f0.x, t = f0.y, r = f0.x + f0.w, b = f0.y + f0.h;
  if (handle.includes('w')) l = Math.min(r - MIN, Math.max(pic.x, l + d[0]));
  if (handle.includes('e')) r = Math.max(l + MIN, Math.min(pic.x + pic.w, r + d[0]));
  if (handle.includes('n')) t = Math.min(b - MIN, Math.max(pic.y, t + d[1]));
  if (handle.includes('s')) b = Math.max(t + MIN, Math.min(pic.y + pic.h, b + d[1]));
  if (!ratio) return { x: l, y: t, w: r - l, h: b - t };
  let w = r - l, h = b - t;
  const corner = handle.length === 2;
  // a corner follows the larger change; an edge sets one side and the other follows
  if (corner ? w / ratio > h : handle === 'e' || handle === 'w') h = w / ratio; else w = h * ratio;
  // the fixed side or corner stays
  const ax = handle.includes('w') ? r : handle.includes('e') ? l : f0.x + f0.w / 2, ay = handle.includes('n') ? b : handle.includes('s') ? t : f0.y + f0.h / 2;
  // shrunk to fit the picture from that anchor
  const room = { w: handle.includes('w') ? ax - pic.x : handle.includes('e') ? pic.x + pic.w - ax : 2 * Math.min(ax - pic.x, pic.x + pic.w - ax), h: handle.includes('n') ? ay - pic.y : handle.includes('s') ? pic.y + pic.h - ay : 2 * Math.min(ay - pic.y, pic.y + pic.h - ay) };
  const k = Math.min(1, room.w / w, room.h / h);
  w *= k; h *= k;
  const x = handle.includes('w') ? ax - w : handle.includes('e') ? ax : ax - w / 2, y = handle.includes('n') ? ay - h : handle.includes('s') ? ay : ay - h / 2;
  return { x, y, w, h };
}

/** the frame set to a ratio about its middle, as large as the picture lets it, never larger than it was on its longer side */
export function frameAtRatio(f: Box, pic: Box, ratio: number): Box {
  const cx = f.x + f.w / 2, cy = f.y + f.h / 2;
  let w = Math.max(f.w, f.h * ratio), h = w / ratio;
  const k = Math.min(1, pic.w / w, pic.h / h); w *= k; h *= k;
  return inside({ x: cx - w / 2, y: cy - h / 2, w, h }, pic);
}

/** the picture slid under the frame by d, still covering it */
export function panPicture(p0: Box, d: Vec2, frame: Box): Box {
  return { ...p0, x: Math.min(frame.x, Math.max(frame.x + frame.w - p0.w, p0.x + d[0])), y: Math.min(frame.y, Math.max(frame.y + frame.h - p0.h, p0.y + d[1])) };
}

/**
 * The props that put this frame over the picture where it is (both in the layer's space as it is now), and the shift
 * of the layer's origin to the frame's middle. An image keeps its picture's size (cover, its zoom set to match); a
 * video fills the new frame, the frame's middle kept on the same point of it.
 */
export function cropResult(type: string, p: CropProps, pic: Box, frame: Box, srcW: number, srcH: number): { props: Record<string, unknown>; shift: Vec2 } {
  const cx = frame.x + frame.w / 2, cy = frame.y + frame.h / 2, size: Vec2 = [frame.w, frame.h];
  const u = (cx - pic.x) / pic.w, v = (cy - pic.y) / pic.h;
  if (type === 'video') return { props: { size, focus: [u, v] }, shift: [cx, cy] };
  const [x0, y0, x1, y1] = p.box ?? [0, 0, srcW, srcH], bw = x1 - x0, bh = y1 - y0, s = pic.w / srcW;
  const zoom = s / Math.max(frame.w / bw, frame.h / bh);
  // the point at the frame's middle, as a share of the source area
  const fx = (u * srcW - x0) / bw, fy = (v * srcH - y0) / bh;
  return { props: { size, fit: 'cover', zoom, focus: [fx, fy], offset: [0, 0] }, shift: [cx, cy] };
}

/** the change a crop makes: each prop written at this time (a key where it moves), the position moved by the shift through the layer's turn and scale */
export function cropOps(doc: TrammeDoc, compId: string, id: string, r: { props: Record<string, unknown>; shift: Vec2 }, at: { t: number; position: Vec2; rotation: number; scale: Vec2 }): Op[] {
  const fps = doc.compositions[compId].fps, ops: Op[] = [];
  // one after another on the document as it becomes, so a missing branch is made once
  let cur = doc;
  const add = (path: string, v: unknown) => { const o = editAtOps(cur, path, v, at.t, fps); ops.push(...o); cur = applyOps(cur, o).doc; };
  for (const [k, v] of Object.entries(r.props)) add(propPath(compId, id, k), v);
  if (Math.abs(r.shift[0]) > 1e-6 || Math.abs(r.shift[1]) > 1e-6) {
    const a = (at.rotation * Math.PI) / 180, [sx, sy] = at.scale, dx = r.shift[0] * sx, dy = r.shift[1] * sy;
    add(propPath(compId, id, 'transform.position'), [at.position[0] + dx * Math.cos(a) - dy * Math.sin(a), at.position[1] + dx * Math.sin(a) + dy * Math.cos(a)]);
  }
  return ops;
}
