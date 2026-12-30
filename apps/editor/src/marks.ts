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

const centre = (x: MarkContext): Vec2 => [r(x.W / 2), r(x.H / 2)];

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
];

export const MARK_NAMES: Record<string, string> = {
  'arrow-straight': m('marks.name.arrow-straight'), 'arrow-curved': m('marks.name.arrow-curved'), 'arrow-hand': m('marks.name.arrow-hand'), 'arrow-loop': m('marks.name.arrow-loop'),
  'arrow-double': m('marks.name.arrow-double'), 'arrow-block': m('marks.name.arrow-block'), 'circle-hand': m('marks.name.circle-hand'), 'underline-hand': m('marks.name.underline-hand'),
  brackets: m('marks.name.brackets'),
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
  description: 'lays an animated mark at the playhead in the middle of the frame, in the accent: arrows that draw themselves, a circle or an underline drawn by hand, brackets; ordinary shapes to move and size afterwards; none lists them',
  input: {
    type: 'object',
    properties: {
      mark: { enum: MARKS.map((x) => x.id), title: 'Mark', description: 'which one; none lists them' },
      at: { type: 'number', minimum: 0, title: 'Start (s)', description: 'the playhead by default' },
      duration: { type: 'number', minimum: 0.5, title: 'Length (s)', description: '3 by default' },
      text: { type: 'string', title: 'Words', description: 'what a mark that holds words says' },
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
