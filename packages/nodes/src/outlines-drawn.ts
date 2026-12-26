// The drawn shapes (plan J1.2): a speech bubble, a heart, a drop, a cross, a check, a bracket, a wave, a spiral, a gear
// and a blob, each given as a path by the common outline node (outlines.ts), so each is drawn, trimmed and exported
// the way the geometric shapes are.

import type { PathValue, PropSchema, Vec2 } from '@tramme/core';
import { arcPoints, LINE_PAINT, outlineNode, pt, rad, roundedPolygon, SIZE, smoothThrough, straight, trimLast, type Painted } from './outlines.ts';

type Sized = Painted & { size: Vec2 };
const half = ([w, h]: Vec2) => [Math.abs(w) / 2, Math.abs(h) / 2] as const;
/** a path given in a box from -0.5 to 0.5, scaled to the size (its tangents with it) */
function scaled(p: { v: Vec2[]; i: Vec2[]; o: Vec2[] }, [w, h]: Vec2, closed: boolean): PathValue {
  const s = (q: Vec2): Vec2 => pt([q[0] * Math.abs(w), q[1] * Math.abs(h)]);
  return { v: p.v.map(s), i: p.i.map(s), o: p.o.map(s), closed };
}

export type BubbleSide = 'bottom' | 'top' | 'left' | 'right';

/** a rounded box with a pointed tail on one side, at `at` (0 to 1) along it */
export function bubbleOutline([w, h]: Vec2, radius: number, side: BubbleSide, at: number, width: number, length: number): PathValue {
  const [rx, ry] = half([w, h]), f = Math.min(1, Math.max(0, at));
  // the corners clockwise from the top left, the tail put in on its side
  const corners: Vec2[] = [[-rx, -ry], [rx, -ry], [rx, ry], [-rx, ry]];
  const along = side === 'top' || side === 'bottom' ? rx * 2 : ry * 2;
  const r = Math.min(radius, rx, ry), tw = Math.min(width, Math.max(0, along - 2 * r)), mid = -along / 2 + r + tw / 2 + f * (along - 2 * r - tw);
  const tail = (): Vec2[] => {
    if (side === 'top') return [[mid - tw / 2, -ry], [mid, -ry - length], [mid + tw / 2, -ry]];
    if (side === 'right') return [[rx, mid - tw / 2], [rx + length, mid], [rx, mid + tw / 2]];
    if (side === 'bottom') return [[-mid + tw / 2, ry], [-mid, ry + length], [-mid - tw / 2, ry]];
    return [[-rx, -mid + tw / 2], [-rx - length, -mid], [-rx, -mid - tw / 2]];
  };
  const after = { top: 0, right: 1, bottom: 2, left: 3 }[side];
  const points: Vec2[] = [], radii: number[] = [];
  corners.forEach((c, k) => { points.push(c); radii.push(r); if (k === after && length > 0 && tw > 0) for (const q of tail()) { points.push(q); radii.push(0); } });
  return roundedPolygon(points, radii);
}

/** a heart, its point at the bottom */
export function heartOutline(size: Vec2): PathValue {
  return scaled({
    v: [[0, 0.45], [-0.5, -0.1], [-0.25, -0.45], [0, -0.28], [0.25, -0.45], [0.5, -0.1]],
    i: [[0.16, -0.16], [0, 0.22], [-0.15, 0], [-0.04, -0.14], [-0.14, 0], [0, -0.2]],
    o: [[-0.16, -0.16], [0, -0.2], [0.14, 0], [0.04, -0.14], [0.15, 0], [0, 0.22]],
  }, size, true);
}

/** a drop, its point at the top */
export function dropOutline(size: Vec2): PathValue {
  return scaled({
    v: [[0, -0.5], [0.5, 0.17], [0, 0.5], [-0.5, 0.17]],
    i: [[-0.12, 0.18], [0, -0.22], [0.28, 0], [0, 0.18]],
    o: [[0.12, 0.18], [0, 0.18], [-0.28, 0], [0, -0.22]],
  }, size, true);
}

/** a plus sign, its arms `thickness` px wide */
export function crossOutline([w, h]: Vec2, thickness: number, roundness: number): PathValue {
  const [rx, ry] = half([w, h]), t = Math.min(thickness, rx * 2, ry * 2) / 2;
  return roundedPolygon([[-t, -ry], [t, -ry], [t, -t], [rx, -t], [rx, t], [t, t], [t, ry], [-t, ry], [-t, t], [-rx, t], [-rx, -t], [-t, -t]], roundness);
}

/** a check mark, for a stroke */
export function checkOutline([w, h]: Vec2): PathValue {
  const [rx, ry] = half([w, h]);
  return straight([[-rx, 0.05 * ry], [-0.3 * rx, ry * 0.75], [rx, -ry * 0.75]], false);
}

export type BracketKind = 'square' | 'round' | 'curly';

/** a bracket on the left of the box, and its mirror on the right with `both`, for a stroke */
export function bracketOutline([w, h]: Vec2, kind: BracketKind, arm: number, both: boolean): PathValue {
  const [rx, ry] = half([w, h]), a = Math.max(0, Math.min(arm, ry)), x = -rx;
  const left = (): PathValue => {
    if (kind === 'round') return { v: [pt([x + a, -ry]), pt([x + a, ry])], i: [[0, 0], pt([-a * 1.33, -ry * 0.55])], o: [pt([-a * 1.33, ry * 0.55]), [0, 0]], closed: false };
    if (kind === 'curly') {
      const k = 0.55 * a;
      return {
        v: ([[x + a, -ry], [x, -ry + a], [x, -a], [x - a, 0], [x, a], [x, ry - a], [x + a, ry]] as Vec2[]).map(pt),
        i: ([[0, 0], [0, -k], [0, 0], [k, 0], [0, -k], [0, 0], [-k, 0]] as Vec2[]).map(pt),
        o: ([[-k, 0], [0, 0], [0, k], [k, 0], [0, 0], [0, k], [0, 0]] as Vec2[]).map(pt),
        closed: false,
      };
    }
    return straight([[x + a, -ry], [x, -ry], [x, ry], [x + a, ry]], false);
  };
  const l = left();
  if (!both) return l;
  const mirror = (q: Vec2): Vec2 => [-q[0], q[1]];
  return { ...l, contours: [{ v: l.v.map(mirror), i: l.i?.map(mirror), o: l.o?.map(mirror), closed: false }] };
}

export type WaveKind = 'sine' | 'zigzag' | 'square';

/** a wave along x, `count` waves across `length` px, `amplitude` px high, shifted by `phase` degrees */
export function waveOutline(length: number, amplitude: number, count: number, kind: WaveKind, phase: number): PathValue {
  const n = Math.max(0.5, count), L = Math.abs(length), x0 = -L / 2, ph = (phase * Math.PI) / 180;
  const y = (x: number) => -amplitude * Math.sin(((x - x0) / L) * n * 2 * Math.PI + ph);
  if (kind === 'sine') {
    const steps = Math.max(2, Math.ceil(n * 8)), dx = L / steps, v: Vec2[] = [], i: Vec2[] = [], o: Vec2[] = [];
    for (let k = 0; k <= steps; k++) {
      const x = x0 + k * dx, slope = -amplitude * Math.cos(((x - x0) / L) * n * 2 * Math.PI + ph) * ((n * 2 * Math.PI) / L);
      v.push(pt([x, y(x)]));
      i.push(k === 0 ? [0, 0] : pt([-dx / 3, (-slope * dx) / 3]));
      o.push(k === steps ? [0, 0] : pt([dx / 3, (slope * dx) / 3]));
    }
    return { v, i, o, closed: false };
  }
  // the corners: a zigzag's at each peak, a square wave's two at each step
  const quarter = L / (n * 4), points: Vec2[] = [[x0, kind === 'square' ? 0 : y(x0)]];
  const start = ((((-ph / (2 * Math.PI)) * L) / n) % (quarter * 4) + quarter * 4) % (quarter * 4);
  if (kind === 'zigzag') { for (let x = x0 + ((start + quarter) % (quarter * 2)); x < x0 + L; x += quarter * 2) points.push([x, y(x)]); points.push([x0 + L, y(x0 + L)]); }
  else {
    let up = Math.sin(ph + 1e-9) >= 0;
    points[0] = [x0, up ? -amplitude : amplitude];
    for (let x = x0 + ((start + quarter * 2) % (quarter * 2) || quarter * 2); x < x0 + L; x += quarter * 2) { points.push([x, up ? -amplitude : amplitude]); up = !up; points.push([x, up ? -amplitude : amplitude]); }
    points.push([x0 + L, up ? -amplitude : amplitude]);
  }
  return straight(points, false);
}

/** a spiral from `inner` (a fraction of the radius) out to the edge, `turns` times round, for a stroke */
export function spiralOutline([w, h]: Vec2, turns: number, inner: number): PathValue {
  const [rx, ry] = half([w, h]), T = Math.max(0.25, turns), f = Math.min(0.95, Math.max(0, inner));
  const steps = Math.ceil(T * 8), total = T * 360, points: Vec2[] = [];
  for (let k = 0; k <= steps; k++) {
    const u = k / steps, r = f + (1 - f) * u, a = rad(u * total);
    points.push([rx * r * Math.cos(a), ry * r * Math.sin(a)]);
  }
  return smoothThrough(points, false);
}

/** a gear: `teeth` teeth `depth` px deep, a round hole of `hole` (a fraction of the radius) */
export function gearOutline([w, h]: Vec2, teeth: number, depth: number, hole: number, roundness: number): PathValue {
  const [rx, ry] = half([w, h]), n = Math.max(3, Math.round(teeth)), d = Math.min(Math.max(0, depth), Math.min(rx, ry) * 0.8);
  const points: Vec2[] = [];
  for (let k = 0; k < n; k++) {
    const a = (360 * k) / n, s = 360 / n;
    // a tooth: its top a third of the step, its sides slanting in to the root
    for (const [deg, out] of [[a - s * 0.18, true], [a + s * 0.18, true], [a + s * 0.32, false], [a + s * 0.68, false]] as [number, boolean][]) {
      const r = out ? 1 : 1 - d / Math.min(rx, ry);
      points.push([rx * r * Math.cos(rad(deg)), ry * r * Math.sin(rad(deg))]);
    }
  }
  const body = roundedPolygon(points, roundness);
  const hr = Math.min(0.9, Math.max(0, hole));
  if (!(hr > 0)) return body;
  const c = arcPoints(rx * hr, ry * hr, 0, -360);
  return { ...body, contours: [{ ...trimLast(c), closed: true }] };
}

/** a soft blob: `bumps` bumps, each pushed out or in by up to `wobble` of the radius, drawn from `seed`, shifted by `phase` */
export function blobOutline([w, h]: Vec2, bumps: number, wobble: number, seed: number, phase: number): PathValue {
  const [rx, ry] = half([w, h]), n = Math.max(3, Math.round(bumps)), amt = Math.min(0.9, Math.max(0, wobble));
  // a value from -1 to 1 for each bump and seed, the same every time
  const rnd = (k: number, j: number) => { const x = Math.sin((k + 1) * 12.9898 + (seed + j * 7.13) * 78.233) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };
  const ph = (phase * Math.PI) / 180;
  const points = Array.from({ length: n }, (_, k): Vec2 => {
    const off = rnd(k, 0) * Math.cos(ph + rnd(k, 1) * Math.PI) * 0.7 + rnd(k, 2) * Math.sin(ph * 2 + rnd(k, 3) * Math.PI) * 0.3;
    const r = 1 + amt * off, a = rad((360 * k) / n);
    return [rx * r * Math.cos(a), ry * r * Math.sin(a)];
  });
  // the tangents a circle through those points would have, so no bump is flat or pinched
  const th = (2 * Math.PI) / n;
  return smoothThrough(points, true, (4 * Math.tan(th / 4)) / Math.sin(th));
}

// ── the nodes ────────────────────────────────────────────────
const CORNERS: PropSchema = { roundness: { type: 'number', default: 0, min: 0, label: 'Corner radius', unit: 'px' } };

export const bubble = outlineNode<Sized & { radius: number; side: BubbleSide; tailAt: number; tailWidth: number; tailLength: number }>({
  type: 'shape.bubble', title: 'Speech bubble', description: 'a speech bubble, its tail on one side: dialogue, quote, a tip on a product',
  props: {
    size: { type: 'vec2', default: [320, 180], label: 'Size', unit: 'px' },
    radius: { type: 'number', default: 32, min: 0, label: 'Corner radius', unit: 'px' },
    side: { type: 'enum', default: 'bottom', options: ['bottom', 'top', 'left', 'right'], label: 'Tail side' },
    tailAt: { type: 'number', default: 0.2, min: 0, max: 1, step: 0.01, label: 'Tail position', description: 'where the tail stands along its side, from its start to its end' },
    tailWidth: { type: 'number', default: 44, min: 0, label: 'Tail width', unit: 'px' },
    tailLength: { type: 'number', default: 50, min: 0, label: 'Tail length', unit: 'px' },
  },
  outline: (p) => bubbleOutline(p.size, p.radius, p.side, p.tailAt, p.tailWidth, p.tailLength),
  // the tail's length, dragged from its side
  handles: (p) => {
    const [rx, ry] = half(p.size), base: Vec2 = { bottom: [0, ry], top: [0, -ry], left: [-rx, 0], right: [rx, 0] }[p.side] as Vec2;
    const dir: Vec2 = { bottom: [0, 1], top: [0, -1], left: [-1, 0], right: [1, 0] }[p.side] as Vec2;
    return [{ prop: 'tailLength', kind: 'distance', from: base, at: [base[0] + dir[0] * p.tailLength, base[1] + dir[1] * p.tailLength], min: 0 }];
  },
});

export const heart = outlineNode<Sized>({
  type: 'shape.heart', title: 'Heart', description: 'a heart: like, love, favourite',
  props: { ...SIZE }, outline: (p) => heartOutline(p.size),
});

export const drop = outlineNode<Sized>({
  type: 'shape.drop', title: 'Drop', description: 'a drop, its point at the top: water, a map pin turned over, a tear',
  props: { ...SIZE, size: { ...SIZE.size, default: [140, 200] } }, outline: (p) => dropOutline(p.size),
});

export const cross = outlineNode<Sized & { thickness: number; roundness: number }>({
  type: 'shape.cross', title: 'Cross', description: 'a plus sign: add, more, a medical sign; turned 45° it is a close mark',
  props: { ...SIZE, thickness: { type: 'number', default: 60, min: 0, label: 'Thickness of the arms', unit: 'px' }, ...CORNERS },
  outline: (p) => crossOutline(p.size, p.thickness, p.roundness),
  handles: (p) => [{ prop: 'thickness', kind: 'distance', axis: 'x', from: [0, -Math.abs(p.size[1]) / 2], at: [p.thickness / 2, -Math.abs(p.size[1]) / 2], factor: 2, min: 0 }],
});

export const check = outlineNode<Sized>({
  type: 'shape.check', title: 'Check mark', description: 'a check mark, drawn as a stroke: done, yes, a ticked list',
  props: { ...SIZE, size: { ...SIZE.size, default: [200, 160] } }, paint: { ...LINE_PAINT, strokeWidth: { ...LINE_PAINT.strokeWidth, default: 16 } },
  outline: (p) => checkOutline(p.size),
});

export const bracket = outlineNode<Sized & { kind: BracketKind; arm: number; both: boolean }>({
  type: 'shape.bracket', title: 'Bracket', description: 'a bracket, square, round or curly, alone or a pair round something: a group, a range, a note',
  props: {
    size: { type: 'vec2', default: [300, 200], label: 'Size', unit: 'px' },
    kind: { type: 'enum', default: 'square', options: ['square', 'round', 'curly'], label: 'Bracket' },
    arm: { type: 'number', default: 30, min: 0, label: 'Arms', unit: 'px', description: 'how far the ends turn in' },
    both: { type: 'bool', default: true, label: 'A pair' },
  },
  paint: LINE_PAINT,
  outline: (p) => bracketOutline(p.size, p.kind, p.arm, p.both),
  handles: (p) => { const x = -Math.abs(p.size[0]) / 2, y = -Math.abs(p.size[1]) / 2; return [{ prop: 'arm', kind: 'distance', axis: 'x', from: [x, y], at: [x + p.arm, y], min: 0 }]; },
});

export const wave = outlineNode<Painted & { length: number; amplitude: number; count: number; kind: WaveKind; phase: number }>({
  type: 'shape.wave', title: 'Wave', description: 'a wave line, smooth, in zigzag or square: a sound, a squiggle under a word, a signal; animate its phase to make it run',
  props: {
    length: { type: 'number', default: 400, min: 1, label: 'Length', unit: 'px' },
    amplitude: { type: 'number', default: 30, label: 'Height', unit: 'px' },
    count: { type: 'number', default: 3, min: 0.5, max: 100, step: 0.5, label: 'Waves' },
    kind: { type: 'enum', default: 'sine', options: ['sine', 'zigzag', 'square'], label: 'Shape' },
    phase: { type: 'number', default: 0, label: 'Phase', unit: 'deg', description: 'keyframed, the wave runs along its line' },
  },
  paint: LINE_PAINT,
  outline: (p) => waveOutline(p.length, p.amplitude, p.count, p.kind, p.phase),
  handles: (p) => [{ prop: 'amplitude', kind: 'distance', axis: 'y', from: [-Math.abs(p.length) / 2, 0], at: [-Math.abs(p.length) / 2, -p.amplitude] }],
});

export const spiral = outlineNode<Sized & { turns: number; inner: number }>({
  type: 'shape.spiral', title: 'Spiral', description: 'a spiral, drawn as a stroke: hypnosis, a whirl, a loading mark; draw it on with the trim',
  props: { ...SIZE, turns: { type: 'number', default: 3, min: 0.25, max: 50, step: 0.25, label: 'Turns' }, inner: { type: 'number', default: 0.05, min: 0, max: 0.95, step: 0.01, label: 'Inner radius', description: 'where it starts, as a fraction of the radius' } },
  paint: LINE_PAINT,
  outline: (p) => spiralOutline(p.size, p.turns, p.inner),
});

export const gear = outlineNode<Sized & { teeth: number; depth: number; hole: number; roundness: number }>({
  type: 'shape.gear', title: 'Gear', description: 'a gear with teeth and a hole: settings, a machine, work in progress; spin it',
  props: {
    ...SIZE,
    teeth: { type: 'number', default: 10, min: 3, max: 120, step: 1, label: 'Teeth' },
    depth: { type: 'number', default: 22, min: 0, label: 'Tooth depth', unit: 'px' },
    hole: { type: 'number', default: 0.35, min: 0, max: 0.9, step: 0.01, label: 'Hole', description: 'the hole in the middle, as a fraction of the radius' },
    ...CORNERS,
  },
  outline: (p) => gearOutline(p.size, p.teeth, p.depth, p.hole, p.roundness),
  handles: (p) => { const r = Math.abs(p.size[1]) / 2; return [{ prop: 'depth', kind: 'distance', from: [0, -r], at: [0, -r + p.depth], min: 0 }]; },
});

export const blob = outlineNode<Sized & { bumps: number; wobble: number; seed: number; phase: number }>({
  type: 'shape.blob', title: 'Blob', description: 'a soft organic blob, drawn from a seed: a backdrop behind a face or a product, a living shape; animate its phase to make it breathe',
  props: {
    ...SIZE,
    bumps: { type: 'number', default: 6, min: 3, max: 32, step: 1, label: 'Bumps' },
    wobble: { type: 'number', default: 0.25, min: 0, max: 0.9, step: 0.01, label: 'Wobble', description: 'how far each bump goes out or in, as a fraction of the radius' },
    seed: { type: 'number', default: 1, step: 1, animatable: false, label: 'Seed', description: 'another number, another blob' },
    phase: { type: 'number', default: 0, label: 'Phase', unit: 'deg', description: 'keyframed, the blob moves and breathes' },
  },
  outline: (p) => blobOutline(p.size, p.bumps, p.wobble, p.seed, p.phase),
  handles: (p) => { const r = Math.abs(p.size[0]) / 2; return [{ prop: 'wobble', kind: 'distance', from: [r, 0], at: [r * (1 + p.wobble), 0], factor: 1 / Math.max(1, r), min: 0 }]; },
});

export const DRAWN_SHAPES = [bubble, heart, drop, cross, check, bracket, wave, spiral, gear, blob];
