// A transition put on a cut (docs/editing-roadmap.md, step 3): the shot that
// ends where this one starts is found, the two are made to overlap by the
// transition's length (centred on the cut, from the handles of their files:
// what the incoming file holds before its start, the outgoing file after its
// end), the incoming shot goes above the outgoing one and gets the transition
// effect: the built-in fx.transition with its kind, or any effect that is a
// transition (a plugin's, plan G1). A file without enough handle says so instead.

import { isTransitionType, pointer, staticValue, transitionEffectOf, type Composition, type Effect, type Layer, type Op, type PropSchema, type Registry, type TrammeDoc } from '@tramme/core';
import { m, tr } from './i18n/index.ts';

export const TRANSITION_KINDS = ['crossfade', 'dip', 'push', 'slide', 'zoom', 'whip', 'luma', 'glitch'] as const;
export type TransitionKind = (typeof TRANSITION_KINDS)[number];

/** the built-in transition's kinds, as the gallery and the timeline name them */
export const TRANSITION_NAMES: Record<TransitionKind, string> = {
  crossfade: m('shelf.transition.crossfade'), dip: m('shelf.transition.dip'), push: m('shelf.transition.push'), slide: m('shelf.transition.slide'),
  zoom: m('shelf.transition.zoom'), whip: m('shelf.transition.whip'), luma: m('shelf.transition.luma'), glitch: m('shelf.transition.glitch'),
};

/** a transition to put on a cut (plan G1): a kind of the built-in one, or an effect type that is a transition (a plugin's) */
export type TransitionChoice = TransitionKind | { effect: string };

/** every transition the vocabulary offers: the built-in kinds, then each other effect that is a transition */
export function transitionChoices(reg: Pick<Registry, 'listEffects'>): TransitionChoice[] {
  return [...TRANSITION_KINDS, ...reg.listEffects().filter((e) => e.type !== 'fx.transition' && (e.transition || isTransitionType(e.type))).map((e) => ({ effect: e.type }))];
}

/** what a transition effect on a layer stands for: its kind for the built-in one, its type for another */
export function choiceOf(e: Pick<Effect, 'type' | 'props'>): TransitionChoice {
  if (e.type !== 'fx.transition') return { effect: e.type };
  const kind = String(staticValue(e.props?.kind));
  return (TRANSITION_KINDS as readonly string[]).includes(kind) ? kind as TransitionKind : 'crossfade';
}

/** a choice's name, shown translated (a plugin's title, or its type when the registry does not know it) */
export function choiceName(c: TransitionChoice, reg: Pick<Registry, 'hasEffect' | 'effect'>): string {
  if (typeof c === 'string') return tr(TRANSITION_NAMES[c]);
  return reg.hasEffect(c.effect) ? tr(reg.effect(c.effect).title) : c.effect;
}

export const sameChoice = (a: TransitionChoice, b: TransitionChoice) => (typeof a === 'string' ? a === b : typeof b !== 'string' && a.effect === b.effect);

/**
 * The settings a new transition keeps of the one it replaces: all of them for the same type; for another, those
 * of the same name and type in both (the sound's crossfade, a direction, a colour), never its from or duration
 * (set anew) or the built-in one's kind
 */
function kept(had: Effect | undefined, type: string, reg?: Pick<Registry, 'hasEffect' | 'effect'>): Record<string, unknown> {
  if (!had) return {};
  if (had.type === type) return { ...(had.props ?? {}) };
  const to: PropSchema | undefined = reg?.hasEffect(type) ? reg.effect(type).props : undefined;
  const from: PropSchema | undefined = reg?.hasEffect(had.type) ? reg.effect(had.type).props : undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(had.props ?? {})) {
    if (k === 'from' || k === 'duration' || k === 'kind') continue;
    if (to ? to[k] && (!from?.[k] || from[k].type === to[k].type) : k === 'sound') out[k] = v;
  }
  return out;
}

const r4 = (x: number) => Math.round(x * 1e4) / 1e4;

/** the array a layer is stacked in: the composition's order or its group's children */
function stackOf(c: Composition, id: string): { path: string[]; ids: string[] } {
  for (const [gid, g] of Object.entries(c.layers)) if (g.children?.includes(id)) return { path: ['layers', gid, 'children'], ids: g.children };
  return { path: ['order'], ids: c.order };
}

/** the transition a layer carries, if any */
export const transitionOf = (l: Layer) => transitionEffectOf(l);

/**
 * The shot a transition on `id` comes from: an existing transition's `from`,
 * or the sibling that ends where it starts (within half a frame), or the one
 * it already overlaps at its start.
 */
export function outgoingOf(doc: TrammeDoc, compId: string, id: string): string | null {
  const c = doc.compositions[compId], l = c.layers[id];
  if (!l) return null;
  const had = staticValue(transitionOf(l)?.props?.from);
  if (typeof had === 'string' && c.layers[had]) return had;
  const tin = l.in ?? 0, half = 0.5 / c.fps;
  let best: string | null = null, gap = Infinity;
  for (const o of stackOf(c, id).ids) {
    if (o === id) continue;
    const ol = c.layers[o];
    if (!ol || (ol.in ?? 0) >= tin) continue;
    const out = ol.out ?? c.duration;
    if (out < tin - half) continue;
    const g = Math.abs(out - tin);
    if (g < gap) { gap = g; best = o; }
  }
  return best;
}

/**
 * The cut nearest `time` around the clip `id` (plan G3: a transition dragged onto a clip goes on the cut it is
 * dropped nearest): the clip that comes in there, `id` itself for the cut into it, or the sibling that comes in
 * where `id` ends; null when `id` has no cut at either end.
 */
export function cutNear(doc: TrammeDoc, compId: string, id: string, time: number): string | null {
  const c = doc.compositions[compId], l = c?.layers[id];
  if (!l) return null;
  const cuts: [string, number][] = [];
  if (outgoingOf(doc, compId, id)) cuts.push([id, l.in ?? 0]);
  for (const o of stackOf(c, id).ids) if (o !== id && c.layers[o] && outgoingOf(doc, compId, o) === id) cuts.push([o, c.layers[o].in ?? 0]);
  cuts.sort((a, b) => Math.abs(a[1] - time) - Math.abs(b[1] - time));
  return cuts[0]?.[0] ?? null;
}

export interface TransitionPlan { ops: Op[]; from: string; duration: number }

/**
 * The operations that put a transition of `duration` seconds on the cut into
 * `id`: the overlap made from the handles (centred on the cut, the other side
 * taking what one lacks), the stack, the effect. `fileLength(asset)` gives a
 * video's length when known; unknown, its end is taken as long enough.
 * Returns an error to show when the files have no handle left.
 */
export function transitionPlan(doc: TrammeDoc, compId: string, id: string, choice: TransitionChoice, duration: number, fileLength: (asset: string) => number | undefined = () => undefined, reg?: Pick<Registry, 'hasEffect' | 'effect'>): TransitionPlan | { error: 'no-cut' | 'no-handle'; missing?: number } {
  const c = doc.compositions[compId], l = c.layers[id], from = outgoingOf(doc, compId, id);
  if (!l || !from) return { error: 'no-cut' };
  const o = c.layers[from];
  // in whole frames, like every time the timeline writes
  const frame = (x: number) => Math.round(x * c.fps) / c.fps;
  const tin = l.in ?? 0, oout = o.out ?? c.duration, d = Math.max(1, Math.round(duration * c.fps)) / c.fps;
  // a transition already there: its cut is the middle of its window; otherwise the middle of the overlap (a plain cut: the cut)
  const had = transitionOf(l), hadD = Number(staticValue(had?.props?.duration)) || 0;
  const cut = had ? tin + hadD / 2 : (tin + Math.max(tin, oout)) / 2;
  const rateOf = (x: Layer) => { const v = Number(staticValue(x.props?.rate)); return Number.isFinite(v) && v > 0 ? v : 1; };
  const startOf = (x: Layer) => Number(staticValue(x.props?.start)) || 0;
  // the handles: how much earlier the incoming shot can start (its file before its start), how much later the outgoing can end
  const preIn = l.type === 'video' || l.type === 'audio' ? startOf(l) / rateOf(l) : Infinity;
  const len = o.type === 'video' ? fileLength(String(staticValue(o.props?.video) ?? '')) : undefined;
  const postOut = len === undefined ? Infinity : Math.max(0, (len - (startOf(o) + (oout - (o.in ?? 0)) * rateOf(o))) / rateOf(o));
  // the window [a, a + d]: centred on the cut, moved to what the handles allow
  const lo = tin - preIn, hi = oout + postOut - d;
  if (lo > hi + 0.5 / c.fps) return { error: 'no-handle', missing: r4(lo - hi) };
  let a = Math.min(Math.max(cut - d / 2, lo), Math.max(lo, hi));
  a = r4(Math.min(Math.max(frame(a), Math.ceil(lo * c.fps - 1e-6) / c.fps), Math.max(lo, Math.floor(hi * c.fps + 1e-6) / c.fps)));
  const lp = pointer('compositions', compId, 'layers', id), op = pointer('compositions', compId, 'layers', from);
  const ops: Op[] = [];
  if (Math.abs(a - tin) > 1e-6) {
    ops.push({ op: 'add', path: `${lp}/in`, value: a });
    if (l.type === 'video' || l.type === 'audio') ops.push({ op: 'add', path: `${lp}/props/start`, value: r4(Math.max(0, (Number(staticValue(l.props?.start)) || 0) - (tin - a) * rateOf(l))) });
  }
  if (oout < a + d - 1e-6) ops.push({ op: 'add', path: `${op}/out`, value: r4(a + d) });
  // the incoming shot drawn above the outgoing one
  const stack = stackOf(c, id), i = stack.ids.indexOf(id), j = stack.ids.indexOf(from);
  if (i >= 0 && j >= 0 && i < j) {
    const next = stack.ids.filter((x) => x !== id);
    next.splice(next.indexOf(from) + 1, 0, id);
    ops.push({ op: 'replace', path: pointer('compositions', compId, ...stack.path), value: next });
  }
  const type = typeof choice === 'string' ? 'fx.transition' : choice.effect;
  const effect = { id: had?.id ?? 'transition', type, props: { ...kept(had, type, reg), from, ...(typeof choice === 'string' ? { kind: choice } : {}), duration: r4(d) } };
  const effects = l.effects ?? [];
  ops.push(had
    ? { op: 'replace', path: `${lp}/effects/${effects.indexOf(had)}`, value: effect }
    : { op: 'add', path: `${lp}/effects`, value: [...effects, effect] });
  return { ops, from, duration: r4(d) };
}
