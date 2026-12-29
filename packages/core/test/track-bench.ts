// A bench for the tracker (plan N8.1): shots drawn here, so where the object is at every frame is known exactly
// (a truth no hand traces better). Each shot is 320 × 180, 60 frames: a textured object over a textured ground,
// moved, turned, scaled, changed in look, hidden or taken out of the frame. `measure` follows it from its first
// frame and says how far the track is from the truth, how many frames it lost, how far it drifted at its end.

import type { GrayFrame, Rect } from '../src/index.ts';

export const W = 320, H = 180, FRAMES = 60, SIDE = 36;

/** a repeatable random number from integers (a hash) */
const hash = (x: number, y: number, seed: number) => {
  let h = (x * 374761393 + y * 668265263 + seed * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
/** smooth noise: random values on a grid of `cell` px, blended between */
const noise = (x: number, y: number, cell: number, seed: number) => {
  const gx = x / cell, gy = y / cell, x0 = Math.floor(gx), y0 = Math.floor(gy), dx = gx - x0, dy = gy - y0;
  const s = (t: number) => t * t * (3 - 2 * t), a = hash(x0, y0, seed), b = hash(x0 + 1, y0, seed), c = hash(x0, y0 + 1, seed), d = hash(x0 + 1, y0 + 1, seed);
  return (a * (1 - s(dx)) + b * s(dx)) * (1 - s(dy)) + (c * (1 - s(dx)) + d * s(dx)) * s(dy);
};
const ground = (x: number, y: number) => 0.25 + 0.3 * noise(x, y, 23, 1) + 0.15 * noise(x, y, 7, 2);
/** the object's texture at (u, v) in 0..1 of its side; `look` 0..1 turns it into another face of it */
const object = (u: number, v: number, look: number) => {
  const a = 0.15 + 0.7 * noise(u * 40, v * 40, 6, 3), b = 0.15 + 0.7 * noise(u * 40, v * 40, 6, 9);
  return a * (1 - look) + b * look;
};

export interface Pose { x: number; y: number; angle: number; scale: number; look: number }
export interface Shot { name: string; pose: (i: number) => Pose; hidden?: (i: number) => [number, number] | null; shake?: (i: number) => [number, number] }

/** a frame of a shot, as luma */
export function frameOf(shot: Shot, i: number): GrayFrame {
  const p = shot.pose(i), data = new Float32Array(W * H), cos = Math.cos(p.angle), sin = Math.sin(p.angle), half = (SIDE * p.scale) / 2;
  const [sx, sy] = shot.shake?.(i) ?? [0, 0], band = shot.hidden?.(i) ?? null;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    // the object turned and scaled about its middle
    const dx = x + 0.5 - p.x, dy = y + 0.5 - p.y, u = (cos * dx + sin * dy) / (2 * half) + 0.5, v = (-sin * dx + cos * dy) / (2 * half) + 0.5;
    let value = u >= 0 && u <= 1 && v >= 0 && v <= 1 ? object(u, v, p.look) : ground(x + sx, y + sy);
    if (band && x >= band[0] && x < band[1]) value = 0.5;
    data[y * W + x] = value;
  }
  return { width: W, height: H, data };
}

/** where the object is at frame i, as the box around its middle (its side, unturned), or null when it is out of sight */
export function truthOf(shot: Shot, i: number): Rect | null {
  const p = shot.pose(i), s = SIDE * p.scale, band = shot.hidden?.(i) ?? null;
  if (p.x + s / 2 < 0 || p.x - s / 2 > W || p.y + s / 2 < 0 || p.y - s / 2 > H) return null;
  // mostly behind the band: not seen
  if (band && p.x - s / 4 >= band[0] && p.x + s / 4 <= band[1]) return null;
  return { x: p.x - s / 2, y: p.y - s / 2, w: s, h: s };
}

const still = { angle: 0, scale: 1, look: 0 };
export const SHOTS: Shot[] = [
  { name: 'walk', pose: (i) => ({ ...still, x: 60 + 2 * i, y: 90 + 4 * Math.sin(i / 3) }) },
  { name: 'car', pose: (i) => ({ ...still, x: 30 + 4.5 * i, y: 100 }) },
  { name: 'turn and grow', pose: (i) => ({ ...still, x: 120 + i, y: 90, angle: (i * 1.5 * Math.PI) / 180, scale: 1 + i / 150 }) },
  { name: 'profile', pose: (i) => ({ ...still, x: 70 + 1.5 * i, y: 85, look: Math.min(1, i / 50) }) },
  { name: 'occlusion', pose: (i) => ({ ...still, x: 40 + 3 * i, y: 95 }), hidden: () => [150, 200] },
  { name: 'exit', pose: (i) => ({ ...still, x: 150 + 4 * i, y: 80 }) },
];

export interface Measure { name: string; error: number; gaps: number; drift: number; false: number }

/** how a track does against the truth: its mean error (px, the middle), the frames lost while the object shows, its error at its last frame, the frames it claims while the object is out of sight */
export function measure(shot: Shot, track: ({ box: Rect } | null)[]): Measure {
  let sum = 0, n = 0, gaps = 0, wrong = 0, drift = 0;
  for (let i = 0; i < FRAMES; i++) {
    const truth = truthOf(shot, i), got = track[i];
    if (!truth) { if (got) wrong++; continue; }
    if (!got) { gaps++; continue; }
    const e = Math.hypot(got.box.x + got.box.w / 2 - (truth.x + truth.w / 2), got.box.y + got.box.h / 2 - (truth.y + truth.h / 2));
    sum += e; n++; drift = e;
  }
  return { name: shot.name, error: n ? +(sum / n).toFixed(2) : Infinity, gaps, drift: +drift.toFixed(2), false: wrong };
}
