// The `animate` tool (plan F2.2): an entrance, an exit or a loop of one click on the chosen layers, the
// same operations the Library, the inspector's Animation section and the layer's menu write
// (animateOps). On a group, or on several layers, each starts a little after the one before it.

import { isLoop, motionInfo, MOTION_ENTRANCES, MOTION_LOOPS, MOTIONS, motionOps, motionTarget, type MotionAsk, type MotionKind, type MotionRole, type MotionSettings, type Op, type Registry, type ToolType, type TrammeDoc } from '@tramme/core';
import { m, t } from './i18n/index.ts';

/** the names of the animations (keys written whole, so the catalogs' check finds them) */
export const MOTION_NAMES: Record<MotionKind, string> = {
  fade: m('motion.kind.fade'),
  rise: m('motion.kind.rise'),
  fall: m('motion.kind.fall'),
  slide: m('motion.kind.slide'),
  zoomIn: m('motion.kind.zoomIn'),
  zoomOut: m('motion.kind.zoomOut'),
  bounce: m('motion.kind.bounce'),
  elastic: m('motion.kind.elastic'),
  drop: m('motion.kind.drop'),
  spin: m('motion.kind.spin'),
  flipX: m('motion.kind.flipX'),
  flipY: m('motion.kind.flipY'),
  wipe: m('motion.kind.wipe'),
  iris: m('motion.kind.iris'),
  blur: m('motion.kind.blur'),
  typewriter: m('motion.kind.typewriter'),
  draw: m('motion.kind.draw'),
  stretch: m('motion.kind.stretch'),
  glitch: m('motion.kind.glitch'),
  dissolve: m('motion.kind.dissolve'),
  slam: m('motion.kind.slam'),
  float: m('motion.kind.float'),
  pulse: m('motion.kind.pulse'),
  sway: m('motion.kind.sway'),
  turn: m('motion.kind.turn'),
  tremble: m('motion.kind.tremble'),
  breathe: m('motion.kind.breathe'),
  blink: m('motion.kind.blink'),
  orbit: m('motion.kind.orbit'),
  drift: m('motion.kind.drift'),
  wave: m('motion.kind.wave'),
  beat: m('motion.kind.beat'),
  glow: m('motion.kind.glow'),
  shake: m('motion.kind.shake'),
  marquee: m('motion.kind.marquee'),
};

/** the names of the three roles */
export const ROLE_NAMES: Record<MotionRole, string> = { in: m('motion.role.in'), out: m('motion.role.out'), loop: m('motion.role.loop') };

/** how far apart several layers start, by default (s) */
export const STAGGER = 0.08;

export interface AnimateAsk {
  role: MotionRole;
  /** null: take the animation of this role away */
  kind: MotionKind | null;
  settings?: Partial<MotionSettings>;
  /** seconds between one layer and the next (several layers, a group's children) */
  stagger?: number;
  /** which end the offsets start from */
  from?: 'first' | 'last';
}

/** the layers an animation goes on: a group stands for its children (so they can follow one another), others for themselves, top first as the panel lists them */
export function animated(doc: TrammeDoc, compId: string, ids: readonly string[]): string[] {
  const c = doc.compositions[compId];
  const out: string[] = [];
  for (const id of ids) {
    const l = c?.layers[id];
    if (!l) continue;
    if (l.children?.length && ids.length === 1) out.push(...[...l.children].reverse().filter((k) => c.layers[k]));
    else out.push(id);
  }
  return [...new Set(out)];
}

/** the first sound of the composition a beat can follow (a sound or a video layer), if any */
function musicOf(doc: TrammeDoc, compId: string): string | undefined {
  const c = doc.compositions[compId];
  return c?.order.find((id) => c.layers[id]?.type === 'audio') ?? c?.order.find((id) => c.layers[id]?.type === 'video');
}

/** the operations that give these layers this animation (or take it away), staggered */
export function animateOps(doc: TrammeDoc, compId: string, ids: readonly string[], ask: AnimateAsk, reg: Registry): Op[] {
  const c = doc.compositions[compId];
  if (!c) throw new Error(`no composition "${compId}"`);
  const list = animated(doc, compId, ids);
  if (!list.length) throw new Error('choose a layer to animate');
  const order = ask.from === 'last' ? [...list].reverse() : list;
  const stagger = ask.stagger ?? (order.length > 1 ? STAGGER : 0);
  const base = ask.kind ? motionInfo(ask.kind) : null;
  const source = ask.kind === 'beat' ? musicOf(doc, compId) : undefined;
  const ops: Op[] = [];
  order.forEach((id, i) => {
    const asked: Partial<MotionSettings> = { ...ask.settings };
    if (ask.kind && i > 0) asked.delay = (asked.delay ?? (base?.defaults.delay ?? 0)) + i * stagger;
    const one: MotionAsk | null = ask.kind ? { kind: ask.kind, settings: asked, ...(source ? { source } : {}) } : null;
    ops.push(...motionOps(doc, compId, id, ask.role, one, motionTarget(reg, c.layers[id]), c.fps));
  });
  return ops;
}

interface Input {
  layers?: string[];
  kind?: string;
  role?: MotionRole;
  remove?: boolean;
  duration?: number; delay?: number; ease?: MotionSettings['ease']; distance?: number; direction?: MotionSettings['direction']; intensity?: number; period?: number;
  stagger?: number;
  from?: 'first' | 'last';
}

const animate: ToolType<Input> = {
  name: 'animate', title: 'Animate',
  description: 'an entrance, an exit or a loop of one click on layers (the chosen ones by default): played over their own values, so an entrance always ends exactly on the layer as it is; a new one replaces the one of the same role. On a group or several layers, each starts a little after the one before it.',
  input: {
    type: 'object',
    properties: {
      layers: { type: 'array', items: { type: 'string' }, title: 'Layers', description: 'the chosen layers by default; a group alone animates its children one after another' },
      kind: { enum: [...MOTION_ENTRANCES, ...MOTION_LOOPS], title: 'Animation', description: 'none lists them all' },
      role: { enum: ['in', 'out', 'loop'], title: 'Role', description: 'in (entrance) or out (exit) for an entrance kind, in by default; a loop kind is a loop' },
      remove: { type: 'boolean', title: 'Take away', description: 'takes the animation of this role away (no kind needed)' },
      duration: { type: 'number', minimum: 0.05, title: 'Duration (s)' },
      delay: { type: 'number', minimum: 0, title: 'Delay (s)', description: 'after the in point (entrance, loop), before the out point (exit)' },
      ease: { enum: ['linear', 'in', 'out', 'inOut', 'back', 'elastic', 'bounce'], title: 'Curve' },
      distance: { type: 'number', title: 'Distance (px)' },
      direction: { enum: ['left', 'right', 'up', 'down'], title: 'Direction', description: 'where it comes from (an entrance), goes to (an exit), turns or travels (a loop)' },
      intensity: { type: 'number', minimum: 0, title: 'Intensity', description: '1 as designed' },
      period: { type: 'number', minimum: 0.05, title: 'Cycle (s)', description: 'a loop' },
      stagger: { type: 'number', minimum: 0, title: 'Offset (s)', description: `between one layer and the next (${STAGGER} s by default for several)` },
      from: { enum: ['first', 'last'], title: 'Starting from' },
    },
  },
  ai: {
    when: 'every element that appears should arrive (an entrance) and often leave (an exit); a title, a list, a logo: one entrance in the kit\'s pace, the items of a list or a group staggered; a loop for something that waits on screen (a call to action, a badge)',
    avoid: 'a different entrance on every element of one scene; long entrances (over about 0.8 s) on text that must be read; loops on text being read; keyframing by hand what an entrance does',
    example: { kind: 'rise', duration: 0.5, stagger: 0.06 },
  },
  async run(a, ctx) {
    const lines = () => MOTIONS.map((m) => `- ${m.kind} (${m.role === 'loop' ? 'loop' : 'entrance or exit'}): ${m.description}`).join('\n');
    if (!a.kind && !a.remove) return { text: `Animations:\n${lines()}\nCall animate again with a kind.`, label: t('motion.listed') };
    if (a.kind && !motionInfo(a.kind)) throw new Error(`${a.kind}: no such animation (${MOTIONS.map((m) => m.kind).join(', ')})`);
    const kind = (a.kind ?? null) as MotionKind | null;
    const role: MotionRole = kind && isLoop(kind) ? 'loop' : a.role ?? 'in';
    if (kind && role === 'loop' && !isLoop(kind)) throw new Error(`${kind} is an entrance or an exit: role in or out`);
    const ids = a.layers?.length ? a.layers : ctx.selection;
    const settings: Partial<MotionSettings> = { duration: a.duration, delay: a.delay, ease: a.ease, distance: a.distance, direction: a.direction, intensity: a.intensity, period: a.period };
    const ops = animateOps(ctx.doc, ctx.compId, ids, { role, kind: a.remove ? null : kind, settings, stagger: a.stagger, from: a.from }, ctx.registry);
    const who = animated(ctx.doc, ctx.compId, ids);
    return {
      ops,
      label: a.remove ? t('motion.removed') : t('motion.given', { name: t(MOTION_NAMES[kind!]) }),
      text: a.remove
        ? `The ${role === 'in' ? 'entrance' : role === 'out' ? 'exit' : 'loop'} of ${who.join(', ')} taken away.`
        : `${kind} as ${role === 'in' ? 'the entrance' : role === 'out' ? 'the exit' : 'the loop'} of ${who.join(', ')}${who.length > 1 ? `, ${(a.stagger ?? STAGGER)} s apart` : ''}. The layers' own values are kept: look at a strip of frames over its time to judge the pace.`,
    };
  },
};

export const MOTION_TOOLS: ToolType[] = [animate as unknown as ToolType];
