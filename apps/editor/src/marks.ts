// Animated marks (plan F7): arrows that draw themselves, circles and underlines drawn by hand, brackets, and the
// marks that point, list, label and count. Each is made of ordinary layers (shapes, texts) in the project's accent,
// laid at the playhead in the middle of the frame, coming in (drawn when it is a stroke) and going out on their own;
// the same in the gallery (the Layers tab, under Marks) and for the assistant (the tool « mark »).

import { applyOps, motionOps, motionTarget, pointer, type Layer, type Op, type Registry, type ToolType, type TrammeDoc, type Vec2 } from '@tramme/core';
import { m, t } from './i18n/index.ts';
import { freshId } from './model.ts';
import { look } from './templates.ts';

export const MARK_FAMILIES = ['lines', 'focus', 'labels', 'time'] as const;
export type MarkFamily = (typeof MARK_FAMILIES)[number];

/** what a mark is built from: the frame, its time, its colours, and the way to add a layer */
export interface MarkContext {
  W: number; H: number; u: number; at: number; end: number;
  accent: string; ink: string; font: string | null;
  text?: string;
  /** a layer laid on top; `draw`: it comes in by drawing its stroke, else it fades and rises in */
  add(base: string, layer: Record<string, unknown>, enter?: 'draw' | 'pop' | 'fade'): string;
}

export interface Mark { id: string; family: MarkFamily; build(x: MarkContext): void }

const r = Math.round;

/** a seeded wobble for what is drawn by hand: the same mark looks the same each time */
function wobble(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32 - 0.5; };
}

/** points of a stroke drawn by hand along f(k) for k from 0 to 1, each nudged by up to `jitter` px */
function byHand(n: number, f: (k: number) => Vec2, jitter: number, seed: number): Vec2[] {
  const w = wobble(seed);
  return Array.from({ length: n }, (_, i) => { const [x, y] = f(i / (n - 1)); return [r(x + w() * jitter), r(y + w() * jitter)] as Vec2; });
}

/** a stroke of the accent, thick for the frame, tapered at both ends when drawn by hand */
const stroke = (x: MarkContext, k = 1, hand = false) => ({ fill: null, stroke: x.accent, strokeWidth: Math.max(3, r(x.u * 0.012 * k)), lineCap: 'round', lineJoin: 'round', ...(hand ? { widthProfile: 'both', widthMin: 0.35 } : {}) });

/** the same, on a shape that has no line ends (an ellipse) */
const ringStroke = (x: MarkContext, k = 1) => { const { lineCap: _c, lineJoin: _j, ...rest } = stroke(x, k); return rest; };

const centre = (x: MarkContext): Vec2 => [r(x.W / 2), r(x.H / 2)];

/** where a running number stands for its digits to sit in the middle of the frame: it is placed by its baseline */
const digitsAt = (x: MarkContext, size: number): Vec2 => [r(x.W / 2), r(x.H / 2 + size * 0.36)];

/** the seconds left, from the mark's length down to 0, in one of the number's styles (a roll, a counter's wheels, split flaps) */
function countdown(x: MarkContext, style: 'count' | 'roll' | 'mechanical' | 'flap', size = x.u * 0.22) {
  const from = String(Math.max(1, Math.ceil(x.end - x.at - 0.01)));
  x.add('countdown', { type: 'text.number', transform: { position: digitsAt(x, size) }, props: { from, to: '0', mode: 'timer', rate: -1, style, ...(style === 'flap' || style === 'mechanical' ? { plate: x.accent } : {}), size: r(size), weight: 800, align: 'center', color: style === 'flap' || style === 'mechanical' ? x.ink : x.accent, ...(x.font ? { font: x.font } : {}) } }, 'pop');
}

export const MARKS: Mark[] = [
  // ── lines: arrows, circles and underlines, brackets (F7.1) ──
  { id: 'arrow-straight', family: 'lines', build: (x) => { const L = x.u * 0.32; x.add('arrow', { type: 'shape.arrow', transform: { position: centre(x) }, props: { start: [r(-L / 2), 0], end: [r(L / 2), 0], kind: 'straight', endHead: 'triangle', headSize: r(x.u * 0.035), ...stroke(x) } }, 'draw'); } },
  { id: 'arrow-curved', family: 'lines', build: (x) => { const L = x.u * 0.32; x.add('arrow', { type: 'shape.arrow', transform: { position: centre(x) }, props: { start: [r(-L / 2), r(L * 0.15)], end: [r(L / 2), r(-L * 0.15)], kind: 'curved', bend: r(L * 0.28), endHead: 'open', headSize: r(x.u * 0.035), ...stroke(x) } }, 'draw'); } },
  {
    id: 'arrow-hand', family: 'lines', build: (x) => {
      const L = x.u * 0.34, v = byHand(14, (k) => [-L / 2 + k * L, Math.sin(k * Math.PI) * -L * 0.18], x.u * 0.004, 7);
      x.add('arrow', { type: 'shape.path', transform: { position: centre(x) }, props: { path: { v, closed: false }, endHead: 'open', headSize: r(x.u * 0.032), ...stroke(x, 0.9, true) } }, 'draw');
    },
  },
  {
    id: 'arrow-loop', family: 'lines', build: (x) => {
      // a line that turns once on itself before it points
      const L = x.u * 0.36, R = L * 0.13;
      const v = byHand(28, (k) => {
        if (k < 0.35) { const q = k / 0.35; return [-L / 2 + q * L * 0.35, q * L * 0.05]; }
        if (k < 0.75) { const a = ((k - 0.35) / 0.4) * Math.PI * 2 - Math.PI / 2; return [-L / 2 + L * 0.35 + Math.cos(a) * R, L * 0.05 - R + Math.sin(a) * R + R]; }
        const q = (k - 0.75) / 0.25; return [-L / 2 + L * 0.35 + q * L * 0.65, L * 0.05 - q * L * 0.12];
      }, x.u * 0.002, 11);
      x.add('arrow', { type: 'shape.path', transform: { position: centre(x) }, props: { path: { v, closed: false }, endHead: 'open', headSize: r(x.u * 0.032), ...stroke(x, 0.9, true) } }, 'draw');
    },
  },
  { id: 'arrow-double', family: 'lines', build: (x) => { const L = x.u * 0.36; x.add('arrow', { type: 'shape.arrow', transform: { position: centre(x) }, props: { start: [r(-L / 2), 0], end: [r(L / 2), 0], kind: 'straight', startHead: 'triangle', endHead: 'triangle', headSize: r(x.u * 0.035), ...stroke(x) } }, 'draw'); } },
  {
    id: 'arrow-block', family: 'lines', build: (x) => {
      // a solid arrow: a shaft and a head, filled
      const L = x.u * 0.3, T = x.u * 0.035, Hd = x.u * 0.075, h = L * 0.62;
      const v: Vec2[] = [[-L / 2, -T], [-L / 2 + h, -T], [-L / 2 + h, -Hd], [L / 2, 0], [-L / 2 + h, Hd], [-L / 2 + h, T], [-L / 2, T]].map(([a, b]) => [r(a), r(b)]);
      x.add('arrow', { type: 'shape.path', transform: { position: centre(x) }, props: { path: { v, closed: true }, fill: x.accent, stroke: null } }, 'pop');
    },
  },
  {
    id: 'circle-hand', family: 'lines', build: (x) => {
      // a ring drawn in one go, a little past where it started, as a hand does
      const a = x.u * 0.22, b = x.u * 0.15, v = byHand(40, (k) => { const q = -Math.PI * 0.6 + k * Math.PI * 2.15; const g = 1 + k * 0.08; return [Math.cos(q) * a * g, Math.sin(q) * b * g]; }, x.u * 0.003, 3);
      x.add('circle', { type: 'shape.path', transform: { position: centre(x), rotation: -6 }, props: { path: { v, closed: false }, ...stroke(x, 1, true) } }, 'draw');
    },
  },
  {
    id: 'underline-hand', family: 'lines', build: (x) => {
      const L = x.u * 0.42, v = byHand(16, (k) => [-L / 2 + k * L, Math.sin(k * Math.PI * 1.2) * x.u * 0.012 + k * x.u * 0.01], x.u * 0.002, 5);
      x.add('underline', { type: 'shape.path', transform: { position: [r(x.W / 2), r(x.H / 2 + x.u * 0.06)] }, props: { path: { v, closed: false }, ...stroke(x, 1.1, true) } }, 'draw');
    },
  },
  { id: 'brackets', family: 'lines', build: (x) => { x.add('brackets', { type: 'shape.bracket', transform: { position: centre(x) }, props: { size: [r(x.u * 0.5), r(x.u * 0.28)], kind: 'square', arm: r(x.u * 0.04), both: true, ...stroke(x) } }, 'draw'); } },
  // ── point and list: a frame to aim, a magnifying glass, a spotlight, step numbers, bullets, a separator (F7.2) ──
  {
    id: 'target-frame', family: 'focus', build: (x) => {
      // four corners closing on what matters
      const w = x.u * 0.42, h = x.u * 0.3, a = x.u * 0.06, [cx, cy] = centre(x);
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        const v: Vec2[] = [[sx * w / 2, sy * (h / 2 - a)], [sx * w / 2, sy * h / 2], [sx * (w / 2 - a), sy * h / 2]].map(([p, q]) => [r(p), r(q)]);
        x.add('corner', { type: 'shape.path', transform: { position: [cx, cy] }, props: { path: { v, closed: false }, ...stroke(x, 0.8) } }, 'draw');
      }
    },
  },
  {
    id: 'magnifier', family: 'focus', build: (x) => {
      // the picture under the glass made bigger (an adjustment through a round mask): a dome twice as wide as the glass,
      // so that the glass shows its flat middle, about twice as big; its rim and its handle
      const R = x.u * 0.13, [cx, cy] = centre(x);
      const ring = Array.from({ length: 24 }, (_, i) => { const q = (i / 24) * Math.PI * 2; return [r(Math.cos(q) * R), r(Math.sin(q) * R)] as Vec2; });
      x.add('lens', { type: 'adjust', transform: { position: [cx, cy] }, masks: [{ id: 'glass', props: { path: { v: ring, closed: true }, feather: 1 } }], effects: [{ id: 'magnify', type: 'fx.bulge', props: { center: [0.5, 0.5], amount: 0.55, radius: +((2.2 * R) / (0.5 * Math.max(x.W, x.H))).toFixed(3) } }] }, 'fade');
      x.add('rim', { type: 'shape.ellipse', transform: { position: [cx, cy] }, props: { size: [r(R * 2), r(R * 2)], ...ringStroke(x, 0.9) } }, 'draw');
      const d = R * 0.7071, L = R * 0.9;
      x.add('handle', { type: 'shape.line', transform: { position: [cx, cy] }, props: { start: [r(d), r(d)], end: [r(d + L * 0.7071), r(d + L * 0.7071)], ...stroke(x, 1.8) } }, 'draw');
    },
  },
  {
    id: 'spotlight-dim', family: 'focus', build: (x) => {
      // the frame darkened but for a soft round of light in the middle
      const R = x.u * 0.2, hole = Array.from({ length: 32 }, (_, i) => { const q = (i / 32) * Math.PI * 2; return [r(Math.cos(q) * R * 1.25), r(Math.sin(q) * R)] as Vec2; });
      x.add('dim', { type: 'shape.rect', transform: { position: centre(x) }, props: { size: [x.W, x.H], fill: 'rgba(0,0,0,0.62)' }, masks: [{ id: 'light', props: { path: { v: hole, closed: true }, mode: 'subtract', feather: r(x.u * 0.04) } }] }, 'fade');
    },
  },
  {
    id: 'step-number', family: 'focus', build: (x) => {
      const d = x.u * 0.12, [cx, cy] = centre(x);
      x.add('step', { type: 'shape.ellipse', transform: { position: [cx, cy] }, props: { size: [r(d), r(d)], fill: x.accent } }, 'pop');
      x.add('step-number', { type: 'text', transform: { position: [cx, cy] }, props: { text: (x.text ?? '1').slice(0, 3), size: r(d * 0.55), weight: 800, align: 'center', baseline: 'middle', color: x.ink, ...(x.font ? { font: x.font } : {}) } }, 'pop');
    },
  },
  {
    id: 'bullets', family: 'focus', build: (x) => {
      // a dot of the accent before each line, one after the other
      const lines = (x.text ?? t('marks.bulletsSample')).split(/\n|;\s*/).map((s) => s.trim()).filter(Boolean).slice(0, 5);
      const size = r(x.u * 0.045), gap = size * 1.9, top = x.H / 2 - ((lines.length - 1) * gap) / 2, left = x.W / 2 - x.u * 0.3;
      lines.forEach((line, i) => {
        const y = r(top + i * gap);
        x.add('bullet', { type: 'shape.ellipse', transform: { position: [r(left), y] }, props: { size: [r(size * 0.45), r(size * 0.45)], fill: x.accent } }, 'pop');
        x.add('bullet-text', { type: 'text', transform: { position: [r(left + size * 0.8), y] }, props: { text: line, size, weight: 600, align: 'left', baseline: 'middle', color: x.ink, ...(x.font ? { font: x.font } : {}) } }, 'fade');
      });
    },
  },
  {
    id: 'separator', family: 'focus', build: (x) => {
      // two lines drawn out from a small diamond in the middle
      const L = x.u * 0.3, g = x.u * 0.03, [cx, cy] = centre(x);
      x.add('separator', { type: 'shape.line', transform: { position: [cx, cy] }, props: { start: [r(-g), 0], end: [r(-g - L), 0], ...stroke(x, 0.35) } }, 'draw');
      x.add('separator', { type: 'shape.line', transform: { position: [cx, cy] }, props: { start: [r(g), 0], end: [r(g + L), 0], ...stroke(x, 0.35) } }, 'draw');
      x.add('separator-mark', { type: 'shape.rect', transform: { position: [cx, cy], rotation: 45 }, props: { size: [r(g * 0.9), r(g * 0.9)], fill: x.accent } }, 'pop');
    },
  },
  // ── labels: a speech bubble, a banner, a badge, stars, a « new » ribbon (F7.3) ──
  {
    id: 'bubble', family: 'labels', build: (x) => {
      const words = x.text ?? t('marks.bubbleSample'), size = r(x.u * 0.05), w = r(Math.max(x.u * 0.32, Math.min(x.W * 0.8, words.length * size * 0.62 + size * 2))), h = r(size * 2.6), [cx, cy] = centre(x);
      x.add('bubble', { type: 'shape.bubble', transform: { position: [cx, cy] }, props: { size: [w, h], radius: r(h * 0.3), side: 'bottom', tailAt: 0.25, tailWidth: r(h * 0.35), tailLength: r(h * 0.4), fill: '#FFFFFF', stroke: x.accent, strokeWidth: Math.max(2, r(x.u * 0.005)), lineJoin: 'round' } }, 'pop');
      x.add('bubble-text', { type: 'text', transform: { position: [cx, cy] }, props: { text: words, size, weight: 700, align: 'center', baseline: 'middle', color: '#111418', width: w - size, wrap: 'words', ...(x.font ? { font: x.font } : {}) } }, 'pop');
    },
  },
  {
    id: 'banner', family: 'labels', build: (x) => {
      // a band of the accent with folded, notched ends behind it
      const words = x.text ?? t('marks.bannerSample'), size = r(x.u * 0.055), w = r(Math.min(x.W * 0.8, Math.max(x.u * 0.4, words.length * size * 0.62 + size * 2))), h = r(size * 1.9), [cx, cy] = centre(x), e = r(h * 0.9);
      for (const side of [-1, 1]) {
        const ox = side * (w / 2 + e * 0.35), v: Vec2[] = [[ox - side * e * 0.7, -h / 2 + h * 0.25], [ox + side * e * 0.6, -h / 2 + h * 0.25], [ox + side * e * 0.25, h * 0.25], [ox + side * e * 0.6, h / 2 + h * 0.25], [ox - side * e * 0.7, h / 2 + h * 0.25]].map(([a, b]) => [r(a), r(b)]);
        x.add('banner-end', { type: 'shape.path', transform: { position: [cx, cy] }, props: { path: { v, closed: true }, fill: x.accent, stroke: null }, effects: [{ id: 'shade', type: 'fx.color', props: { brightness: 0.72 } }] }, 'fade');
      }
      x.add('banner', { type: 'shape.rect', transform: { position: [cx, cy] }, props: { size: [w, h], fill: x.accent } }, 'pop');
      x.add('banner-text', { type: 'text', transform: { position: [cx, cy] }, props: { text: words.toLocaleUpperCase(), size, weight: 800, align: 'center', baseline: 'middle', color: x.ink, tracking: 0.06, ...(x.font ? { font: x.font } : {}) } }, 'pop');
    },
  },
  {
    id: 'badge', family: 'labels', build: (x) => {
      // a seal with a jagged edge, its word in the middle, turned a little
      const d = r(x.u * 0.24), [cx, cy] = centre(x);
      x.add('badge', { type: 'shape.star', transform: { position: [cx, cy], rotation: -12 }, props: { size: [d, d], points: 18, inner: 0.86, fill: x.accent } }, 'pop');
      x.add('badge-text', { type: 'text', transform: { position: [cx, cy], rotation: -12 }, props: { text: (x.text ?? t('marks.badgeSample')).toLocaleUpperCase(), size: r(d * 0.2), weight: 900, align: 'center', baseline: 'middle', color: x.ink, width: r(d * 0.75), wrap: 'words', ...(x.font ? { font: x.font } : {}) } }, 'pop');
    },
  },
  {
    id: 'stars', family: 'labels', build: (x) => {
      // a rating: lit stars of the accent, the rest outlined, one after the other
      const lit = Math.max(0, Math.min(5, Math.round(Number(x.text ?? 5)) || 5)), d = r(x.u * 0.075), gap = d * 1.25;
      for (let i = 0; i < 5; i++) x.add('star', { type: 'shape.star', transform: { position: [r(x.W / 2 + (i - 2) * gap), r(x.H / 2)] }, props: { size: [d, d], points: 5, inner: 0.45, roundness: 0.15, ...(i < lit ? { fill: x.accent } : { fill: null, stroke: x.accent, strokeWidth: Math.max(2, r(d * 0.06)), lineJoin: 'round' }) } }, 'pop');
    },
  },
  {
    id: 'ribbon-new', family: 'labels', build: (x) => {
      // a band across the upper right corner
      const words = (x.text ?? t('marks.ribbonSample')).toLocaleUpperCase(), size = r(x.u * 0.04), L = r(x.u * 0.6), h = r(size * 1.8), o = x.u * 0.16;
      const at: Vec2 = [r(x.W - o), r(o)];
      x.add('ribbon', { type: 'shape.rect', transform: { position: at, rotation: 45 }, props: { size: [L, h], fill: x.accent } }, 'fade');
      x.add('ribbon-text', { type: 'text', transform: { position: at, rotation: 45 }, props: { text: words, size, weight: 800, align: 'center', baseline: 'middle', color: x.ink, tracking: 0.12, ...(x.font ? { font: x.font } : {}) } }, 'fade');
    },
  },
  // ── time: a progress bar, five countdowns, a timer, a gauge, each following the length it is given (F7.4) ──
  {
    id: 'progress-bar', family: 'time', build: (x) => {
      // a track, and the accent running along it from the start to the end of the mark
      const L = x.u * 0.6, [cx, cy] = centre(x), w = Math.max(4, r(x.u * 0.018));
      x.add('progress-track', { type: 'shape.line', transform: { position: [cx, cy] }, props: { start: [r(-L / 2), 0], end: [r(L / 2), 0], ...stroke(x), stroke: 'rgba(255,255,255,0.22)', strokeWidth: w } }, 'fade');
      x.add('progress', { type: 'shape.line', transform: { position: [cx, cy] }, props: { start: [r(-L / 2), 0], end: [r(L / 2), 0], ...stroke(x), strokeWidth: w, trimEnd: { $k: [{ t: x.at, v: 0 }, { t: x.end, v: 1 }] } } }, 'fade');
    },
  },
  ...(['count', 'roll', 'mechanical', 'flap'] as const).map((style): Mark => ({
    id: style === 'count' ? 'countdown' : `countdown-${style}`, family: 'time', build: (x) => countdown(x, style),
  })),
  {
    id: 'countdown-ring', family: 'time', build: (x) => {
      // the seconds in the middle of a ring that empties as they go
      const d = r(x.u * 0.3);
      x.add('countdown-ring', { type: 'shape.ellipse', transform: { position: centre(x), rotation: -90 }, props: { size: [d, d], ...ringStroke(x, 1.2), trimEnd: { $k: [{ t: x.at, v: 1 }, { t: x.end, v: 0 }] } } }, 'fade');
      countdown(x, 'count', d * 0.45);
    },
  },
  {
    id: 'timer', family: 'time', build: (x) => {
      // minutes and seconds running up from 0:00
      x.add('timer', { type: 'text.number', transform: { position: digitsAt(x, x.u * 0.14) }, props: { from: '0:00', to: '', mode: 'timer', rate: 1, format: 'duration', size: r(x.u * 0.14), weight: 700, align: 'center', color: x.ink, ...(x.font ? { font: x.font } : {}) } }, 'fade');
      x.add('timer-line', { type: 'shape.line', transform: { position: [r(x.W / 2), r(x.H / 2 + x.u * 0.11)] }, props: { start: [r(-x.u * 0.08), 0], end: [r(x.u * 0.08), 0], ...stroke(x, 0.5) } }, 'draw');
    },
  },
  {
    id: 'gauge', family: 'time', build: (x) => {
      // a half ring that fills to the value given (75 % by default), its figure counting with it
      const value = Math.max(0, Math.min(100, Number.parseFloat(x.text ?? '75') || 75)), d = r(x.u * 0.36), [cx, cy] = centre(x), fill = +(x.at + Math.min(1.5, (x.end - x.at) * 0.6)).toFixed(3);
      const arc = { size: [d, d], startAngle: -90, endAngle: 90 };
      x.add('gauge-track', { type: 'shape.arc', transform: { position: [cx, cy] }, props: { ...arc, ...stroke(x, 1.6), stroke: 'rgba(255,255,255,0.2)' } }, 'fade');
      x.add('gauge', { type: 'shape.arc', transform: { position: [cx, cy] }, props: { ...arc, ...stroke(x, 1.6), trimEnd: { $k: [{ t: x.at, v: 0, ease: [0.3, 0, 0.2, 1] }, { t: fill, v: value / 100 }] } } }, 'fade');
      x.add('gauge-value', { type: 'text.number', transform: { position: [cx, r(cy - d * 0.04)] }, props: { from: '0', to: String(value), format: 'percent', progress: { $k: [{ t: x.at, v: 0, ease: [0.3, 0, 0.2, 1] }, { t: fill, v: 1 }] }, size: r(d * 0.2), weight: 800, align: 'center', color: x.ink, ...(x.font ? { font: x.font } : {}) } }, 'fade');
    },
  },
];

export const MARK_NAMES: Record<string, string> = {
  'arrow-straight': m('marks.name.arrow-straight'), 'arrow-curved': m('marks.name.arrow-curved'), 'arrow-hand': m('marks.name.arrow-hand'), 'arrow-loop': m('marks.name.arrow-loop'),
  'arrow-double': m('marks.name.arrow-double'), 'arrow-block': m('marks.name.arrow-block'), 'circle-hand': m('marks.name.circle-hand'), 'underline-hand': m('marks.name.underline-hand'),
  brackets: m('marks.name.brackets'), 'target-frame': m('marks.name.target-frame'), magnifier: m('marks.name.magnifier'), 'spotlight-dim': m('marks.name.spotlight-dim'),
  'step-number': m('marks.name.step-number'), bullets: m('marks.name.bullets'), separator: m('marks.name.separator'),
  bubble: m('marks.name.bubble'), banner: m('marks.name.banner'), badge: m('marks.name.badge'), stars: m('marks.name.stars'), 'ribbon-new': m('marks.name.ribbon-new'),
  'progress-bar': m('marks.name.progress-bar'), countdown: m('marks.name.countdown'), 'countdown-roll': m('marks.name.countdown-roll'), 'countdown-mechanical': m('marks.name.countdown-mechanical'),
  'countdown-flap': m('marks.name.countdown-flap'), 'countdown-ring': m('marks.name.countdown-ring'), timer: m('marks.name.timer'), gauge: m('marks.name.gauge'),
};

export const MARK_FAMILY_NAMES: Record<MarkFamily, string> = { lines: m('marks.family.lines'), focus: m('marks.family.focus'), labels: m('marks.family.labels'), time: m('marks.family.time') };

/** a mark laid on a composition from `at`, for `duration` seconds (3 by default): its layers on top, each coming in, all going out together */
export function markOps(doc: TrammeDoc, compId: string, reg: Registry, id: string, at: number, duration = 3, text?: string): { ops: Op[]; ids: string[] } {
  const mark = MARKS.find((x) => x.id === id);
  if (!mark) throw new Error(`${id}: no such mark (${MARKS.map((x) => x.id).join(', ')})`);
  const c = doc.compositions[compId], d = Math.max(0.5, duration), end = +(at + d).toFixed(3), { accent, font } = look(doc);
  const taken: Record<string, unknown> = { ...c.layers }, ids: string[] = [], layers: [string, Layer][] = [], enters: Record<string, 'draw' | 'pop' | 'fade'> = {};
  const ctx: MarkContext = {
    W: c.width, H: c.height, u: Math.min(c.width, c.height), at, end, accent, ink: '#FFFFFF', font, text,
    add(base, layer, enter = 'fade') {
      const k = freshId(taken, `mark-${base}`); taken[k] = 1; ids.push(k); enters[k] = enter;
      layers.push([k, { name: t(MARK_NAMES[id]), ...layer, in: at, out: end } as unknown as Layer]);
      return k;
    },
  };
  mark.build(ctx);
  const ops: Op[] = layers.map(([k, l]) => ({ op: 'add', path: pointer('compositions', compId, 'layers', k), value: l }) as Op);
  let next = applyOps(doc, ops).doc;
  // one after the other, a fifth of a second apart, then out together; each motion written on the state before it
  ids.forEach((k, i) => {
    const kind = enters[k] === 'draw' ? 'draw' : enters[k] === 'pop' ? 'zoomIn' : 'rise';
    const enter = motionOps(next, compId, k, 'in', { kind, settings: { delay: +(i * 0.2).toFixed(2) } }, motionTarget(reg, next.compositions[compId].layers[k]), c.fps);
    next = applyOps(next, enter).doc;
    const leave = motionOps(next, compId, k, 'out', { kind: 'fade' }, motionTarget(reg, next.compositions[compId].layers[k]), c.fps);
    next = applyOps(next, leave).doc;
    ops.push(...enter, ...leave);
  });
  ops.push({ op: 'replace', path: pointer('compositions', compId, 'order'), value: [...c.order, ...ids] });
  return { ops, ids };
}

interface Input { mark?: string; at?: number; duration?: number; text?: string }

const markTool: ToolType<Input> = {
  name: 'mark', title: 'Mark',
  description: 'lays an animated mark at the playhead in the middle of the frame, in the accent: arrows that draw themselves, a circle or an underline drawn by hand, brackets, a frame to aim, a magnifying glass, a spotlight, a step number, bullets, a separator, a speech bubble, a banner, a badge, a star rating, a « new » ribbon, a progress bar, countdowns (plain, rolling, wheels, split flaps, a ring), a timer, a gauge; ordinary shapes to move and size afterwards; none lists them',
  input: {
    type: 'object',
    properties: {
      mark: { enum: MARKS.map((x) => x.id), title: 'Mark', description: 'which one; none lists them' },
      at: { type: 'number', minimum: 0, title: 'Start (s)', description: 'the playhead by default' },
      duration: { type: 'number', minimum: 0.5, title: 'Length (s)', description: '3 by default; a progress bar fills and a countdown counts over it' },
      text: { type: 'string', title: 'Words', description: 'what a mark that holds words says: the step number, the bullets (one a line, or split by ;), the bubble, banner, badge or ribbon, the stars lit (0 to 5), the value of the gauge (0 to 100)' },
    },
  },
  ai: { when: 'pointing at something in the picture, circling it, underlining a word, framing a detail', avoid: 'more than one mark on screen at once' },
  async run(a, ctx) {
    if (!a.mark) return { text: `Marks:\n${MARK_FAMILIES.map((f) => `- ${f}: ${MARKS.filter((x) => x.family === f).map((x) => x.id).join(', ')}`).filter((l) => !l.endsWith(': ')).join('\n')}\nCall mark again with one.`, label: t('marks.listed') };
    const at = a.at ?? ctx.time, { ops, ids } = markOps(ctx.doc, ctx.compId, ctx.registry, a.mark, at, a.duration, a.text);
    return { ops, label: t('marks.made', { name: t(MARK_NAMES[a.mark]) }), text: `Mark "${a.mark}" from ${at} s (${ids.join(', ')}), in the middle of the frame: move it onto what it points at.` };
  },
};

export const MARK_TOOLS: ToolType[] = [markTool as unknown as ToolType];
