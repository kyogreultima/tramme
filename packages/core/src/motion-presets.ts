// Animations of one click (plan F2): an entrance, an exit and a loop for a layer, each written as a
// `motion` modifier over the layer's own values, so it never rewrites them. An entrance moves the
// layer from somewhere else to exactly where it is (its position, scale, turn and opacity, keyframed
// or not), an exit from exactly where it is to elsewhere, a loop around it. What is not a
// transformation (a wipe, an iris, a blur, letters typed, a glitch, a dissolve into particles) is the
// effect `fx.reveal`, which sets itself aside once it has finished. Applying one replaces the one of
// the same role and leaves the others, and the layer's keyframes, as they are.
//
// The modifier is timed from the layer's in and out points (the context's `span`): an entrance starts
// `delay` seconds after the in point and lasts `duration`; an exit ends `delay` seconds before the
// out point; a loop runs from `delay` after the in point. Outside its time it returns the value under
// it untouched, so at the end of an entrance the frame is the layer's own, to the bit.

import { cubicBezier, noise3 } from './math.ts';
import type { ModifierContext, ModifierType } from './modifiers.ts';
import { pointer, type Op } from './ops.ts';
import { isRuns, plainText } from './rich-text.ts';
import { modsOf } from './props.ts';

const isPlainObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
import type { Registry } from './registry.ts';
import type { Effect, Layer, Prop, TrammeDoc } from './types.ts';

export type MotionRole = 'in' | 'out' | 'loop';
/** what a motion modifier moves: where it sits says which (a modifier does not know its property) */
export type MotionChannel = 'position' | 'scale' | 'rotation' | 'rotationX' | 'rotationY' | 'opacity' | 'trim' | 'letters' | 'amount';
export type MotionEase = 'linear' | 'in' | 'out' | 'inOut' | 'back' | 'elastic' | 'bounce';
export type MotionDirection = 'left' | 'right' | 'up' | 'down';

/** the 21 entrances, each also an exit (played backwards) */
export const MOTION_ENTRANCES = ['fade', 'rise', 'fall', 'slide', 'zoomIn', 'zoomOut', 'bounce', 'elastic', 'drop', 'spin', 'flipX', 'flipY', 'wipe', 'iris', 'blur', 'typewriter', 'draw', 'stretch', 'glitch', 'dissolve', 'slam'] as const;
/** the 14 loops */
export const MOTION_LOOPS = ['float', 'pulse', 'sway', 'turn', 'tremble', 'breathe', 'blink', 'orbit', 'drift', 'wave', 'beat', 'glow', 'shake', 'marquee'] as const;
export type MotionEntrance = (typeof MOTION_ENTRANCES)[number];
export type MotionLoop = (typeof MOTION_LOOPS)[number];
export type MotionKind = MotionEntrance | MotionLoop;

/** the kinds `fx.reveal` draws, in the order of its enum */
export const REVEAL_KINDS = ['wipe', 'iris', 'blur', 'typewriter', 'glitch', 'dissolve'] as const;
export type RevealKind = (typeof REVEAL_KINDS)[number];

/** the common settings: seconds, a curve, pixels, a side, a strength (1: as designed) */
export interface MotionSettings {
  duration: number;
  delay: number;
  ease: MotionEase;
  distance: number;
  direction: MotionDirection;
  intensity: number;
  /** loops: seconds per cycle */
  period: number;
}

export interface MotionInfo {
  kind: MotionKind;
  role: 'entrance' | 'loop';
  /** English name and line; the editor shows its own translations (motion.<kind>) */
  title: string;
  description: string;
  /** the transform's channels it moves */
  channels: MotionChannel[];
  /** drawn by fx.reveal instead */
  reveal?: RevealKind;
  /** its settings where they differ from the common defaults */
  defaults: Partial<MotionSettings>;
  /** the settings it reads (the panel shows those) */
  uses: (keyof MotionSettings)[];
}

const COMMON: MotionSettings = { duration: 0.5, delay: 0, ease: 'out', distance: 60, direction: 'left', intensity: 1, period: 2 };
const ENTER: (keyof MotionSettings)[] = ['duration', 'delay', 'ease'];

const info = (kind: MotionKind, role: MotionInfo['role'], title: string, description: string, channels: MotionChannel[], defaults: Partial<MotionSettings>, uses: (keyof MotionSettings)[], reveal?: RevealKind): MotionInfo =>
  ({ kind, role, title, description, channels, defaults, uses, ...(reveal ? { reveal } : {}) });

export const MOTIONS: readonly MotionInfo[] = [
  info('fade', 'entrance', 'Fade', 'from transparent to its own opacity', ['opacity'], {}, ENTER),
  info('rise', 'entrance', 'Rise', 'comes up from below as it appears', ['position', 'opacity'], {}, [...ENTER, 'distance']),
  info('fall', 'entrance', 'Descend', 'comes down from above as it appears', ['position', 'opacity'], {}, [...ENTER, 'distance']),
  info('slide', 'entrance', 'Slide', 'slides in from one side', ['position', 'opacity'], { distance: 240, duration: 0.6 }, [...ENTER, 'distance', 'direction']),
  info('zoomIn', 'entrance', 'Zoom in', 'grows to its size as it appears', ['scale', 'opacity'], {}, [...ENTER, 'intensity']),
  info('zoomOut', 'entrance', 'Zoom out', 'shrinks to its size as it appears', ['scale', 'opacity'], {}, [...ENTER, 'intensity']),
  info('bounce', 'entrance', 'Bounce', 'pops to a little more than its size, then settles', ['scale', 'opacity'], { duration: 0.6, ease: 'back' }, [...ENTER, 'intensity']),
  info('elastic', 'entrance', 'Elastic', 'springs to its size, wobbling', ['scale', 'opacity'], { duration: 1, ease: 'elastic' }, [...ENTER, 'intensity']),
  info('drop', 'entrance', 'Drop', 'falls from above and bounces in place', ['position', 'opacity'], { duration: 0.9, ease: 'bounce', distance: 320 }, [...ENTER, 'distance']),
  info('spin', 'entrance', 'Spin', 'turns into place as it grows', ['rotation', 'scale', 'opacity'], { duration: 0.7 }, [...ENTER, 'intensity', 'direction']),
  info('flipX', 'entrance', 'Flip horizontal', 'turns into view around its vertical axis, in 3D', ['rotationY', 'opacity'], { duration: 0.7 }, [...ENTER, 'direction']),
  info('flipY', 'entrance', 'Flip vertical', 'turns into view around its horizontal axis, in 3D', ['rotationX', 'opacity'], { duration: 0.7 }, [...ENTER, 'direction']),
  info('wipe', 'entrance', 'Wipe', 'revealed by an edge crossing it', [], { duration: 0.6, ease: 'inOut' }, [...ENTER, 'direction', 'intensity'], 'wipe'),
  info('iris', 'entrance', 'Iris', 'revealed by a circle opening from its centre', [], { duration: 0.6, ease: 'inOut' }, [...ENTER, 'intensity'], 'iris'),
  info('blur', 'entrance', 'Blur', 'comes into focus as it appears', [], { duration: 0.6 }, [...ENTER, 'intensity'], 'blur'),
  info('typewriter', 'entrance', 'Typewriter', 'its letters appear one by one (a text); other layers appear from left to right in steps', ['letters'], { duration: 1, ease: 'linear' }, ENTER),
  info('draw', 'entrance', 'Draw on', 'its stroke draws itself (a shape); other layers are wiped on', ['trim'], { duration: 0.8, ease: 'inOut' }, ENTER),
  info('stretch', 'entrance', 'Stretch', 'stretched along its way, then back to its shape', ['scale', 'opacity'], { duration: 0.6, ease: 'back' }, [...ENTER, 'intensity', 'direction']),
  info('glitch', 'entrance', 'Glitch', 'flickers in through torn, colour-split bands', [], { duration: 0.6, ease: 'linear' }, [...ENTER, 'intensity'], 'glitch'),
  info('dissolve', 'entrance', 'Dissolve', 'gathers from scattered particles', [], { duration: 0.9 }, [...ENTER, 'intensity'], 'dissolve'),
  info('slam', 'entrance', 'Slam', 'from large to its place in four frames', ['scale', 'opacity'], { ease: 'in' }, ['delay', 'intensity']),
  info('float', 'loop', 'Float', 'drifts gently up and down', ['position'], { distance: 12, period: 3 }, ['distance', 'period', 'delay']),
  info('pulse', 'loop', 'Pulse', 'grows and shrinks a little, again and again', ['scale'], { period: 1.2 }, ['intensity', 'period', 'delay']),
  info('sway', 'loop', 'Sway', 'rocks from side to side', ['rotation'], { period: 2.4 }, ['intensity', 'period', 'delay']),
  info('turn', 'loop', 'Turn', 'turns round and round', ['rotation'], { period: 6, direction: 'right' }, ['period', 'direction', 'delay']),
  info('tremble', 'loop', 'Tremble', 'trembles on the spot', ['position'], { distance: 3 }, ['distance', 'delay']),
  info('breathe', 'loop', 'Breathe', 'swells and fades slightly, slowly', ['scale', 'opacity'], { period: 4 }, ['intensity', 'period', 'delay']),
  info('blink', 'loop', 'Blink', 'dims for a moment at each cycle', ['opacity'], { period: 1.6 }, ['period', 'intensity', 'delay']),
  info('orbit', 'loop', 'Orbit', 'travels around a small circle', ['position'], { distance: 24, period: 4 }, ['distance', 'period', 'direction', 'delay']),
  info('drift', 'loop', 'Slow drift', 'slowly pushes in and drifts across its whole time (the Ken Burns move)', ['position', 'scale'], { distance: 40 }, ['distance', 'direction', 'intensity', 'delay']),
  info('wave', 'loop', 'Wave', 'bobs up and down, each layer a little after the one before it', ['position'], { distance: 16, period: 1.6 }, ['distance', 'period', 'delay']),
  info('beat', 'loop', 'Beat', 'pulses on the beats of the music (its tempo when no music is analysed)', ['scale'], { period: 0.5 }, ['intensity', 'period', 'delay']),
  info('glow', 'loop', 'Breathing glow', 'a glow that swells and fades', ['amount'], { period: 3 }, ['intensity', 'period', 'delay']),
  info('shake', 'loop', 'Shake', 'shaken hard, in bursts', ['position', 'rotation'], { distance: 14, period: 1.5 }, ['distance', 'period', 'delay']),
  info('marquee', 'loop', 'Marquee', 'scrolls along without stopping, back to its place after each distance', ['position'], { distance: 400, period: 6 }, ['distance', 'period', 'direction', 'delay']),
];

export const motionInfo = (kind: string): MotionInfo | undefined => MOTIONS.find((m) => m.kind === kind);
export const isEntrance = (kind: string): kind is MotionEntrance => (MOTION_ENTRANCES as readonly string[]).includes(kind);
export const isLoop = (kind: string): kind is MotionLoop => (MOTION_LOOPS as readonly string[]).includes(kind);

/** an animation's settings: the kind's defaults over the common ones, then what was asked */
export function motionSettings(kind: MotionKind, asked: Partial<MotionSettings> = {}): MotionSettings {
  const out = { ...COMMON, ...motionInfo(kind)?.defaults } as MotionSettings;
  for (const [k, v] of Object.entries(asked)) if (v !== undefined && v !== null) (out as unknown as Record<string, unknown>)[k] = v;
  return out;
}

// ── curves ───────────────────────────────────────────────────
const BEZIERS = { in: cubicBezier(0.55, 0, 0.85, 0.3), out: cubicBezier(0.16, 1, 0.3, 1), inOut: cubicBezier(0.65, 0, 0.35, 1) };

/** a curve from 0 at u = 0 to exactly 1 at u = 1 (back and elastic pass beyond on the way) */
export function motionEase(ease: MotionEase, u: number, intensity = 1): number {
  if (!(u > 0)) return 0;
  if (u >= 1) return 1;
  switch (ease) {
    case 'linear': return u;
    case 'back': { const c1 = 1.70158 * Math.max(0, intensity), c3 = c1 + 1, x = u - 1; return 1 + c3 * x * x * x + c1 * x * x; }
    // a damped cosine that the window (1 − u) brings to exactly 1 at the end
    case 'elastic': return 1 - Math.cos(u * Math.PI * 4.5) * Math.exp(-6 * u) * (1 - u);
    case 'bounce': {
      const n = 7.5625, d = 2.75;
      if (u < 1 / d) return n * u * u;
      if (u < 2 / d) { const x = u - 1.5 / d; return n * x * x + 0.75; }
      if (u < 2.5 / d) { const x = u - 2.25 / d; return n * x * x + 0.9375; }
      const x = u - 2.625 / d; return n * x * x + 0.984375;
    }
    default: return BEZIERS[ease](u);
  }
}

// ── what each kind does at a moment ──────────────────────────
/** the change one channel makes: added (position, turns) or multiplied (scale, opacity, trim, amount) */
type Change = number | [number, number];

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const towards = (d: MotionDirection): [number, number] => (d === 'left' ? [-1, 0] : d === 'right' ? [1, 0] : d === 'up' ? [0, -1] : [0, 1]);

/**
 * An entrance at eased progress e (0: away, 1: in place) and raw progress u: the change of one
 * channel, as an offset (position, rotations) or a factor (scale, opacity, trim). At e = u = 1 every
 * offset is 0 and every factor 1.
 */
function entranceChange(kind: MotionEntrance, ch: MotionChannel, e: number, u: number, s: MotionSettings): Change | null {
  const away = 1 - e, I = s.intensity;
  switch (kind) {
    case 'fade': return ch === 'opacity' ? e : null;
    case 'rise': return ch === 'position' ? [0, s.distance * away] : ch === 'opacity' ? clamp01(e) : null;
    case 'fall': return ch === 'position' ? [0, -s.distance * away] : ch === 'opacity' ? clamp01(e) : null;
    case 'slide': { const [dx, dy] = towards(s.direction); return ch === 'position' ? [dx * s.distance * away, dy * s.distance * away] : ch === 'opacity' ? clamp01(u * 4) : null; }
    case 'zoomIn': { const k = lerp(Math.max(0, 1 - 0.6 * I), 1, e); return ch === 'scale' ? [k, k] : ch === 'opacity' ? clamp01(e) : null; }
    case 'zoomOut': { const k = lerp(1 + 0.6 * I, 1, e); return ch === 'scale' ? [k, k] : ch === 'opacity' ? clamp01(e) : null; }
    case 'bounce': case 'elastic': { const k = Math.max(0, e); return ch === 'scale' ? [k, k] : ch === 'opacity' ? clamp01(u * 3) : null; }
    case 'drop': return ch === 'position' ? [0, -s.distance * away] : ch === 'opacity' ? clamp01(u * 5) : null;
    case 'spin': { const sign = s.direction === 'left' ? 1 : -1, k = lerp(0.4, 1, e); return ch === 'rotation' ? sign * 180 * I * away : ch === 'scale' ? [k, k] : ch === 'opacity' ? clamp01(e) : null; }
    case 'flipX': return ch === 'rotationY' ? (s.direction === 'left' ? -90 : 90) * away : ch === 'opacity' ? clamp01(u * 2) : null;
    case 'flipY': return ch === 'rotationX' ? (s.direction === 'up' ? -90 : 90) * away : ch === 'opacity' ? clamp01(u * 2) : null;
    case 'draw': return ch === 'trim' ? e : null;
    case 'typewriter': return ch === 'letters' ? e : null;
    case 'stretch': {
      const along = 1 + 1.2 * I * away, across = Math.max(0.05, 1 - 0.5 * I * away), wide = s.direction === 'left' || s.direction === 'right';
      return ch === 'scale' ? (wide ? [along, across] : [across, along]) : ch === 'opacity' ? clamp01(u * 3) : null;
    }
    case 'slam': { const k = lerp(1 + 2 * I, 1, e); return ch === 'scale' ? [k, k] : ch === 'opacity' ? clamp01(u * 2) : null; }
    default: return null; // the reveals: fx.reveal
  }
}

/** a loop at `time` seconds since it started (≥ 0): the change of one channel */
function loopChange(kind: MotionLoop, ch: MotionChannel, time: number, s: MotionSettings, c: ModifierContext, span: [number, number], source: string): Change | null {
  const tau = time / Math.max(1e-3, s.period), w = 2 * Math.PI * tau, I = s.intensity;
  switch (kind) {
    case 'float': return ch === 'position' ? [0, -s.distance * Math.sin(w)] : null;
    case 'pulse': { const k = 1 + 0.06 * I * Math.sin(w); return ch === 'scale' ? [k, k] : null; }
    case 'sway': return ch === 'rotation' ? 6 * I * Math.sin(w) : null;
    case 'turn': return ch === 'rotation' ? (s.direction === 'left' ? -360 : 360) * tau : null;
    case 'tremble': return ch === 'position' ? [s.distance * noise3(time * 14, c.seed, 0.5), s.distance * noise3(time * 14, c.seed, 7.5)] : null;
    case 'breathe': { const b = 0.5 - 0.5 * Math.cos(w); return ch === 'scale' ? [1 + 0.04 * I * b, 1 + 0.04 * I * b] : ch === 'opacity' ? 1 - 0.15 * I * b : null; }
    case 'blink': { const f = tau - Math.floor(tau), dip = f > 0.8 ? Math.sin(((f - 0.8) / 0.2) * Math.PI) : 0; return ch === 'opacity' ? 1 - Math.min(1, 0.85 * I) * dip : null; }
    case 'orbit': { const sign = s.direction === 'left' ? -1 : 1; return ch === 'position' ? [s.distance * (Math.cos(w) - 1), sign * s.distance * Math.sin(w)] : null; }
    case 'drift': {
      const q = clamp01(time / Math.max(1e-3, span[1] - span[0] - s.delay)), [dx, dy] = towards(s.direction), k = 1 + 0.12 * I * q;
      return ch === 'position' ? [dx * s.distance * q, dy * s.distance * q] : ch === 'scale' ? [k, k] : null;
    }
    case 'wave': return ch === 'position' ? [0, -s.distance * Math.sin(w - (c.index / Math.max(1, c.count)) * 2 * Math.PI)] : null;
    case 'beat': {
      const a = source ? c.audio?.(source) : undefined;
      const pulse = a ? a.pulse(0.18) : Math.exp(-(tau - Math.floor(tau)) * s.period / 0.18);
      const k = 1 + 0.08 * I * pulse;
      return ch === 'scale' ? [k, k] : null;
    }
    case 'glow': return ch === 'amount' ? 0.25 + 0.75 * I * (0.5 - 0.5 * Math.cos(w)) : null;
    case 'shake': {
      // bursts: strong at the start of each cycle, quiet at its end
      const f = tau - Math.floor(tau), env = Math.max(0, 1 - f * 2.5) ** 2;
      return ch === 'position' ? [s.distance * env * noise3(time * 24, c.seed, 1.5), s.distance * env * noise3(time * 24, c.seed, 9.5)] : ch === 'rotation' ? 3 * env * noise3(time * 24, c.seed, 4.5) : null;
    }
    case 'marquee': { const [dx, dy] = towards(s.direction), run = s.distance * (tau - Math.floor(tau)); return ch === 'position' ? [dx * run, dy * run] : null; }
  }
}

const isNum = (v: unknown): v is number => typeof v === 'number';
const isVec = (v: unknown): v is number[] => Array.isArray(v) && v.every(isNum);
/** a change on the value under it: offsets add, factors multiply */
function applyChange(v: unknown, ch: MotionChannel, c: Change): unknown {
  const multiply = ch === 'scale' || ch === 'opacity' || ch === 'trim' || ch === 'letters' || ch === 'amount';
  if (isNum(v) && isNum(c)) return multiply ? (c === 1 ? v : v * c) : (c === 0 ? v : v + c);
  if (isVec(v) && Array.isArray(c)) {
    if (multiply ? c[0] === 1 && c[1] === 1 : c[0] === 0 && c[1] === 0) return v;
    return v.map((x, i) => (i > 1 ? x : multiply ? x * c[i] : x + c[i]));
  }
  return v;
}

/** where an entrance or an exit is at time t: 1 when done (in place), from its timing in the layer's span */
export function motionProgress(role: 'in' | 'out', t: number, span: [number, number], duration: number, delay: number): number {
  const d = Math.max(1e-6, duration);
  const u = role === 'in' ? (t - span[0] - delay) / d : (span[1] - delay - t) / d;
  // the last frame of 0.5 + 0.9 s is 1.4 s, which floats read as a hair before: done
  return u > 1 - 1e-9 ? 1 : clamp01(u);
}

/** the modifier: one channel of one animation, on top of the value under it */
export const motion: ModifierType = {
  type: 'motion', title: 'Animation', description: 'an entrance, an exit or a loop over the value under it (the layer stays as it is outside the animation\'s time)',
  writtenBy: 'animate',
  ai: { when: 'never by hand: the animate tool writes one on each property an animation moves, and the reveal effect with it', avoid: 'adding or editing it in a patch' },
  params: {
    role: { type: 'enum', default: 'in', options: ['in', 'out', 'loop'], label: 'Role' },
    kind: { type: 'string', default: 'fade', label: 'Kind' },
    channel: { type: 'enum', default: 'opacity', options: ['position', 'scale', 'rotation', 'rotationX', 'rotationY', 'opacity', 'trim', 'letters', 'amount'], label: 'Channel' },
    duration: { type: 'number', default: 0.5, min: 0.01, step: 0.05, unit: 's', label: 'Duration' },
    delay: { type: 'number', default: 0, min: 0, step: 0.05, unit: 's', label: 'Delay', description: 'after the in point (entrance, loop), before the out point (exit)' },
    ease: { type: 'enum', default: 'out', options: ['linear', 'in', 'out', 'inOut', 'back', 'elastic', 'bounce'], label: 'Curve' },
    distance: { type: 'number', default: 60, step: 1, unit: 'px', label: 'Distance' },
    direction: { type: 'enum', default: 'left', options: ['left', 'right', 'up', 'down'], label: 'Direction' },
    intensity: { type: 'number', default: 1, min: 0, step: 0.05, label: 'Intensity' },
    period: { type: 'number', default: 2, min: 0.05, step: 0.05, unit: 's', label: 'Cycle' },
    source: { type: 'string', default: '', label: 'Music', description: 'beat: the analysed sound it follows (a layer id); its tempo otherwise' },
  },
  apply(v, p, c) {
    const span = c.span ?? [0, Infinity];
    const s = p as unknown as MotionSettings & { role: MotionRole; kind: MotionKind; channel: MotionChannel; source: string };
    if (s.role === 'loop') {
      if (!isLoop(s.kind)) return v;
      const time = c.t - span[0] - s.delay;
      if (time < 0) return v;
      const ch = loopChange(s.kind, s.channel, time, s, c, span, s.source);
      return ch === null ? v : applyChange(v, s.channel, ch);
    }
    if (!isEntrance(s.kind)) return v;
    const u = motionProgress(s.role, c.t, span as [number, number], s.duration, s.delay);
    if (u >= 1) return v;
    const ch = entranceChange(s.kind, s.channel, motionEase(s.ease, u, s.intensity), u, s);
    return ch === null ? v : applyChange(v, s.channel, ch);
  },
};

// ── writing one on a layer ───────────────────────────────────
/** the transform property each channel sits on */
const CHANNEL_PROPS: Partial<Record<MotionChannel, string>> = { position: 'position', scale: 'scale', rotation: 'rotation', rotationX: 'rotationX', rotationY: 'rotationY', opacity: 'opacity' };
const TRANSFORM_DEFAULTS: Record<string, unknown> = { position: [0, 0], scale: [1, 1], rotation: 0, rotationX: 0, rotationY: 0, opacity: 1 };

/** the effect ids an animation of each role writes (one each: applying again replaces it) */
export const motionEffectId = (role: MotionRole) => `motion-${role}`;

/** what can be animated on this layer: the transform always; a stroke's trim (trimEnd) and a text's letters (reveal) when its node has them */
export interface MotionTarget { trim: boolean; letters?: boolean }

/** what this layer's node lets an animation move beyond its transform */
export function motionTarget(reg: Registry, layer: Layer): MotionTarget {
  const schema = reg.hasNode(layer.type) ? reg.node(layer.type).props : {};
  const value = (name: string) => { const v = layer.props?.[name] as unknown; const raw = isPlainObject(v) && '$v' in v ? v.$v : v; return raw === undefined ? schema[name]?.default : raw; };
  // a stroke draws itself when the shape is an outline (a stroke and no fill): a filled one is wiped on, so its fill does not pop in
  const outline = 'trimEnd' in schema && value('stroke') != null && Number(value('strokeWidth') ?? 0) > 0 && value('fill') == null;
  return { trim: outline, letters: 'reveal' in schema && layer.type === 'text' };
}

/** the layer properties the trim and letters channels sit on, and their resting value */
const PROP_CHANNELS: { ch: MotionChannel; prop: string; rest: number; has: (t: MotionTarget) => boolean }[] = [
  { ch: 'trim', prop: 'trimEnd', rest: 1, has: (t) => t.trim },
  { ch: 'letters', prop: 'reveal', rest: 1, has: (t) => !!t.letters },
];

/** a property with this list of modifiers in place of the ones it had (keyframes, an expression, a link kept) */
function withMods(prop: Prop | undefined, fallback: unknown, keep: (m: Record<string, unknown>) => boolean, add: Record<string, unknown>[]): Prop | undefined {
  const mods = (modsOf(prop) ?? []).filter((m) => keep(m as unknown as Record<string, unknown>));
  const all = [...mods, ...add];
  if (prop === undefined) return all.length ? ({ $v: fallback, $mod: all } as unknown as Prop) : undefined;
  if (isPlainObject(prop) && (('$v' in prop) || ('$k' in prop) || ('$expr' in prop) || ('$link' in prop))) {
    const { $mod: _old, ...rest } = prop as Record<string, unknown>;
    if (!all.length) {
      if (!('$v' in rest) || Object.keys(rest).length !== 1) return rest as Prop;
      // what motionOps wrote over a property the layer did not set goes away with it
      return JSON.stringify(rest.$v) === JSON.stringify(fallback) ? undefined : (rest.$v as Prop);
    }
    return { ...rest, $mod: all } as unknown as Prop;
  }
  return all.length ? ({ $v: prop, $mod: all } as unknown as Prop) : prop;
}

const isMotionOf = (role: MotionRole) => (m: Record<string, unknown>) => !(m.type === 'motion' && (m.role ?? 'in') === role);

/** an animation to write: its kind and settings (the kind's defaults fill the rest) */
export interface MotionAsk { kind: MotionKind; settings?: Partial<MotionSettings>; source?: string }

/**
 * The operations that give a layer this animation in this role, in place of the one it had (none:
 * just take that one away). The layer's own values and keyframes stay; only modifiers of type
 * `motion` of this role and the effect `motion-<role>` change. `fps` sets the slam's four frames.
 */
export function motionOps(doc: TrammeDoc, compId: string, layerId: string, role: MotionRole, ask: MotionAsk | null, target: MotionTarget, fps: number): Op[] {
  const layer = doc.compositions[compId]?.layers[layerId];
  if (!layer) throw new Error(`no layer "${layerId}" in "${compId}"`);
  if (ask && (role === 'loop') !== isLoop(ask.kind)) throw new Error(role === 'loop' ? `"${ask.kind}" is not a loop` : `"${ask.kind}" is not an entrance or an exit`);
  const lp = pointer('compositions', compId, 'layers', layerId);
  const ops: Op[] = [];
  const item = ask ? motionInfo(ask.kind)! : null;
  const s = ask ? motionSettings(ask.kind, ask.settings) : null;
  if (s && ask?.kind === 'slam') s.duration = 4 / Math.max(1, fps);
  // a stroke draws itself where the layer has one, a text types its letters; anything else is wiped on
  const reveal: RevealKind | undefined = item?.kind === 'draw' && !target.trim ? 'wipe' : item?.kind === 'typewriter' && !target.letters ? 'typewriter' : item?.reveal;
  const channels: MotionChannel[] = item ? item.channels.filter((ch) => (ch !== 'trim' || target.trim) && (ch !== 'letters' || !!target.letters) && ch !== 'amount') : [];
  const mod = (channel: MotionChannel) => ({ type: 'motion', role, kind: ask!.kind, channel, duration: s!.duration, delay: s!.delay, ease: s!.ease, distance: s!.distance, direction: s!.direction, intensity: s!.intensity, period: s!.period, ...(ask?.source ? { source: ask.source } : {}) });

  // the transform: every property that has a motion of this role, or will
  const transform = (layer.transform ?? {}) as Record<string, Prop>;
  const next: Record<string, Prop> = { ...transform };
  let changed = false;
  for (const [ch, name] of Object.entries(CHANNEL_PROPS) as [MotionChannel, string][]) {
    const had = (modsOf(transform[name]) ?? []).some((m) => !isMotionOf(role)(m as unknown as Record<string, unknown>));
    const wants = channels.includes(ch);
    if (!had && !wants) continue;
    const value = withMods(transform[name], TRANSFORM_DEFAULTS[name], isMotionOf(role), wants ? [mod(ch)] : []);
    if (value === undefined) delete next[name]; else next[name] = value;
    changed = true;
  }
  if (changed) {
    if (!Object.keys(next).length) { if (layer.transform) ops.push({ op: 'remove', path: `${lp}/transform` }); }
    else ops.push(layer.transform ? { op: 'replace', path: `${lp}/transform`, value: next } : { op: 'add', path: `${lp}/transform`, value: next });
  }

  // the stroke's trim on a shape, the letters of a text
  let props = { ...(layer.props ?? {}) } as Record<string, Prop>, propsChanged = false;
  for (const pc of PROP_CHANNELS) {
    if (!pc.has(target)) continue;
    const had = (modsOf(props[pc.prop]) ?? []).some((m) => !isMotionOf(role)(m as unknown as Record<string, unknown>));
    const wants = channels.includes(pc.ch);
    if (!had && !wants) continue;
    const value = withMods(props[pc.prop], pc.rest, isMotionOf(role), wants ? [mod(pc.ch)] : []);
    if (value === undefined) { const { [pc.prop]: _gone, ...rest } = props; props = rest; } else props = { ...props, [pc.prop]: value };
    propsChanged = true;
  }
  if (propsChanged) {
    if (!Object.keys(props).length) { if (layer.props) ops.push({ op: 'remove', path: `${lp}/props` }); }
    else ops.push(layer.props ? { op: 'replace', path: `${lp}/props`, value: props } : { op: 'add', path: `${lp}/props`, value: props });
  }

  // the effect of this role: a reveal, or the loop's glow
  const id = motionEffectId(role), effects = layer.effects ?? [];
  const at = effects.findIndex((e) => e.id === id);
  let effect: Effect | null = null;
  if (s && reveal) {
    effect = { id, type: 'fx.reveal', props: { role: role === 'out' ? 'out' : 'in', kind: reveal, duration: s.duration, delay: s.delay, ease: s.ease === 'back' || s.ease === 'elastic' || s.ease === 'bounce' ? 'out' : s.ease, direction: s.direction, intensity: s.intensity, steps: typeSteps(layer) } };
  } else if (s && ask?.kind === 'glow') {
    effect = { id, type: 'fx.glow', props: { radius: 24, strength: { $v: 1.5, $mod: [mod('amount')] } as unknown as Prop } };
  }
  if (at >= 0 && effect) ops.push({ op: 'replace', path: `${lp}/effects/${at}`, value: effect });
  else if (at >= 0) ops.push(effects.length === 1 ? { op: 'remove', path: `${lp}/effects` } : { op: 'remove', path: `${lp}/effects/${at}` });
  else if (effect) ops.push(layer.effects ? { op: 'add', path: `${lp}/effects/-`, value: effect } : { op: 'add', path: `${lp}/effects`, value: [effect] });
  return ops;
}

/** a typewriter's steps: the letters of a text layer, else twelve */
function typeSteps(layer: Layer): number {
  const text = layer.props?.text;
  const v = isPlainObject(text) && '$v' in text ? (text as { $v: unknown }).$v : text;
  const words = typeof v === 'string' || isRuns(v) ? plainText(v) : '';
  return words.trim() ? Math.max(1, [...words].length) : 12;
}

/** the animation a layer has in each role, read back from what motionOps wrote (the first channel found) */
export function motionOf(layer: Layer): Partial<Record<MotionRole, { kind: MotionKind; settings: MotionSettings; source?: string }>> {
  const out: Partial<Record<MotionRole, { kind: MotionKind; settings: MotionSettings; source?: string }>> = {};
  const seen = (m: Record<string, unknown>) => {
    const role = (m.role ?? 'in') as MotionRole;
    if (out[role] || typeof m.kind !== 'string' || !motionInfo(m.kind)) return;
    const kind = m.kind as MotionKind;
    out[role] = { kind, settings: motionSettings(kind, Object.fromEntries(Object.keys(COMMON).filter((k) => m[k] !== undefined).map((k) => [k, m[k]])) as Partial<MotionSettings>), ...(typeof m.source === 'string' && m.source ? { source: m.source } : {}) };
  };
  for (const p of Object.values(layer.transform ?? {})) for (const m of modsOf(p as Prop) ?? []) if ((m as { type: string }).type === 'motion') seen(m as unknown as Record<string, unknown>);
  for (const pc of PROP_CHANNELS) for (const m of modsOf(layer.props?.[pc.prop]) ?? []) if ((m as { type: string }).type === 'motion') seen(m as unknown as Record<string, unknown>);
  for (const e of layer.effects ?? []) {
    const role = e.id === motionEffectId('in') ? 'in' : e.id === motionEffectId('out') ? 'out' : e.id === motionEffectId('loop') ? 'loop' : null;
    if (!role || out[role]) continue;
    if (e.type === 'fx.reveal') {
      const p = (e.props ?? {}) as Record<string, unknown>, kind = p.kind as MotionKind;
      if (motionInfo(kind)) out[role] = { kind, settings: motionSettings(kind, Object.fromEntries(Object.keys(COMMON).filter((k) => p[k] !== undefined).map((k) => [k, p[k]])) as Partial<MotionSettings>) };
    } else if (e.type === 'fx.glow') {
      for (const m of modsOf((e.props ?? {}).strength) ?? []) if ((m as { type: string }).type === 'motion') seen(m as unknown as Record<string, unknown>);
    }
  }
  return out;
}
