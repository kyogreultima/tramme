// A transition put on a cut (docs/editing-roadmap.md, step 3): the shot that
// ends where this one starts is found, the two are made to overlap by the
// transition's length (centred on the cut, from the handles of their files:
// what the incoming file holds before its start, the outgoing file after its
// end), the incoming shot goes above the outgoing one and gets the transition
// effect: the built-in fx.transition with its kind, or any effect that is a
// transition (a plugin's, plan G1). A file without enough handle says so instead.

import { applyOps, isTransitionType, linkedIds, loneTransitionsOf, pointer, removeLayersOps, shiftLayerOps, staticValue, transitionEdge, transitionEffectOf, transitionSfx, trimInOps, type Composition, type Effect, type Layer, type Op, type PropSchema, type Registry, type TrammeDoc } from '@tramme/core';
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

/** whether a choice can go on this layer's cut: the morph (plan G9) only between two scenes, the others anywhere */
export function choiceFits(doc: TrammeDoc, compId: string, id: string, choice: TransitionChoice): boolean {
  if (typeof choice === 'string' || choice.effect !== 'fx.morph') return true;
  const c = doc.compositions[compId], from = outgoingOf(doc, compId, id);
  return c?.layers[id]?.type === 'comp' && !!from && c.layers[from]?.type === 'comp';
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
    // in a sequence, a transition comes from the shot before on the same track
    if (l.track !== undefined && ol.track !== l.track) continue;
    const out = ol.out ?? c.duration;
    if (out < tin - half) continue;
    // a layer that runs on past this one's end is under it, not a shot it cuts from (plan G6: it comes in over it)
    if (out >= (l.out ?? c.duration) - half) continue;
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

/** what to do when the files are short of frames for a transition (plan G5.3), or the next shot made to start during this one (plan G8) */
export type ShortFiles = 'shorten' | 'freeze' | 'anyway' | 'overlap';

/**
 * The next shot made to start during the one before (plan G8: a scene during the scene before): the incoming
 * shot, everything after it on its track (or among its siblings) and the markers after the cut move earlier by
 * the transition's length, which runs over the outgoing shot's last frames; the composition is that much shorter.
 */
function overlapPlan(doc: TrammeDoc, compId: string, id: string, from: string, choice: TransitionChoice, d: number, reg?: Pick<Registry, 'hasEffect' | 'effect'>): TransitionPlan | { error: 'no-handle'; missing?: number } {
  const c = doc.compositions[compId], l = c.layers[id], o = c.layers[from], tin = l.in ?? 0, oout = o.out ?? c.duration, half = 0.5 / c.fps;
  // the shots already overlapping keep what they share; what is missing is made by moving
  const shift = r4(Math.max(0, d - Math.max(0, oout - tin)));
  if (oout - (o.in ?? 0) < d - half) return { error: 'no-handle', missing: r4(d - (oout - (o.in ?? 0))) };
  const same = (x: string) => (l.track !== undefined ? c.layers[x].track === l.track : stackOf(c, id).ids.includes(x));
  const moving = new Set<string>();
  for (const x of Object.keys(c.layers)) if (x !== from && same(x) && (c.layers[x].in ?? 0) >= tin - half) moving.add(x);
  for (const x of [...moving]) for (const m of linkedIds(c, x)) if (m !== from) moving.add(m);
  const ops: Op[] = shift > 0 ? [...moving].flatMap((x) => shiftLayerOps(doc, compId, x, -shift)) : [];
  // the markers after the cut, and the composition's length
  if (shift > 0 && (c.markers ?? []).some((m) => m.t >= tin - half)) ops.push({ op: 'replace', path: pointer('compositions', compId, 'markers'), value: (c.markers ?? []).map((m) => (m.t >= tin - half ? { ...m, t: r4(Math.max(0, m.t - shift)) } : m)) });
  if (shift > 0) ops.push({ op: 'replace', path: pointer('compositions', compId, 'duration'), value: r4(Math.max(1 / c.fps, c.duration - shift)) });
  const moved = applyOps(doc, ops).doc;
  // the transition over the overlap now made, ending where the outgoing shot ends: the cut at its end
  const plan = transitionPlan(moved, compId, id, choice, d, () => undefined, reg, { cutAt: 1 });
  if ('error' in plan) return { error: 'no-handle' };
  return { ops: [...ops, ...plan.ops], from, duration: plan.duration };
}

/**
 * The operations that put a transition of `duration` seconds on the cut into
 * `id`: the overlap made from the handles (centred on the cut, the other side
 * taking what one lacks), the stack, the effect. `fileLength(asset)` gives a
 * video's length when known; unknown, its end is taken as long enough.
 * Returns an error to show when the files have no handle left.
 */
export function transitionPlan(doc: TrammeDoc, compId: string, id: string, choice: TransitionChoice, duration: number, fileLength: (asset: string) => number | undefined = () => undefined, reg?: Pick<Registry, 'hasEffect' | 'effect'>, opts: { cutAt?: number; short?: ShortFiles } = {}): TransitionPlan | { error: 'no-cut' | 'no-handle'; missing?: number } {
  const c = doc.compositions[compId], l = c.layers[id], from = outgoingOf(doc, compId, id);
  if (!l || !from || !choiceFits(doc, compId, id, choice)) return { error: 'no-cut' };
  const o = c.layers[from];
  // in whole frames, like every time the timeline writes
  const frame = (x: number) => Math.round(x * c.fps) / c.fps;
  const tin = l.in ?? 0, oout = o.out ?? c.duration;
  let d = Math.max(1, Math.round(duration * c.fps)) / c.fps;
  // a transition already there: its cut is where it falls in its window; otherwise the middle of the overlap (a plain cut: the cut)
  const had = transitionOf(l), hadD = Number(staticValue(had?.props?.duration)) || 0;
  const cut = had ? tin + hadD * cutFraction(had) : (tin + Math.max(tin, oout)) / 2;
  // where the cut falls in the new window: as asked (the band's edges, its placing: plan G5.2), else as it was
  const f = opts.cutAt === undefined ? cutFraction(had) : Math.min(1, Math.max(0, opts.cutAt));
  // a scene (a composition in the film, plan G8) runs its own time from its start at its speed, as a video its file at its rate
  const timed = (x: Layer) => x.type === 'video' || x.type === 'audio' || x.type === 'comp';
  const rateOf = (x: Layer) => { const v = Number(staticValue(x.type === 'comp' ? x.props?.speed : x.props?.rate)); return Number.isFinite(v) && v > 0 ? v : 1; };
  const startOf = (x: Layer) => Number(staticValue(x.props?.start)) || 0;
  // the handles: how much earlier the incoming shot can start (its file before its start), how much later the outgoing can end
  const preIn = timed(l) && !(l.type === 'comp' && staticValue(l.props?.loop) === true) ? startOf(l) / rateOf(l) : Infinity;
  const scene = o.type === 'comp' && staticValue(o.props?.loop) !== true ? doc.compositions[String(staticValue(o.props?.comp) ?? '')] : undefined;
  const len = o.type === 'video' ? fileLength(String(staticValue(o.props?.video) ?? '')) : scene?.duration;
  const postOut = len === undefined ? Infinity : Math.max(0, (len - (startOf(o) + (oout - (o.in ?? 0)) * rateOf(o))) / rateOf(o));
  // the window [a, a + d]: centred on the cut, moved to what the handles allow
  let lo = tin - preIn, hi = oout + postOut - d;
  // the files short of frames for it (plan G5.3): refused, unless asked to shorten it to what fits, to hold the
  // incoming shot's first frame and the outgoing one's last (freeze), or to lay it where asked anyway (the
  // incoming shot then plays from its file's start, a little later in its picture than before)
  let held = false;
  if (lo > hi + 0.5 / c.fps) {
    const missing = r4(lo - hi);
    if (opts.short === 'shorten') {
      const fit = Math.floor((hi + d - lo) * c.fps + 1e-6) / c.fps;
      if (fit < 1 / c.fps) return { error: 'no-handle', missing };
      d = fit; hi = oout + postOut - d;
    } else if (opts.short === 'freeze' || opts.short === 'anyway') {
      held = opts.short === 'freeze';
      lo = -Infinity; hi = Infinity;
    } else if (opts.short === 'overlap') {
      return overlapPlan(doc, compId, id, from, choice, d, reg);
    } else return { error: 'no-handle', missing };
  }
  let a = Math.min(Math.max(cut - d * f, lo), Math.max(lo, hi));
  a = Number.isFinite(lo) ? r4(Math.min(Math.max(frame(a), Math.ceil(lo * c.fps - 1e-6) / c.fps), Math.max(lo, Math.floor(hi * c.fps + 1e-6) / c.fps))) : r4(frame(a));
  const lp = pointer('compositions', compId, 'layers', id), op = pointer('compositions', compId, 'layers', from);
  const ops: Op[] = [];
  if (Math.abs(a - tin) > 1e-6) {
    ops.push({ op: 'add', path: `${lp}/in`, value: a });
    // held: a start before the file's holds its first frame that long, its sound starting with its frames
    if (timed(l)) ops.push({ op: 'add', path: `${lp}/props/start`, value: r4((held ? (x: number) => x : (x: number) => Math.max(0, x))((Number(staticValue(l.props?.start)) || 0) - (tin - a) * rateOf(l))) });
  }
  // the outgoing shot ends with the window: lengthened to it, or, when the overlap was the transition's own (one
  // already there, its edge pulled in: plan G5.2), shortened to it
  if (oout < a + d - 1e-6 || (had && oout > a + d + 1e-6)) ops.push({ op: 'add', path: `${op}/out`, value: r4(a + d) });
  // the incoming shot drawn above the outgoing one
  const stack = stackOf(c, id), i = stack.ids.indexOf(id), j = stack.ids.indexOf(from);
  if (i >= 0 && j >= 0 && i < j) {
    const next = stack.ids.filter((x) => x !== id);
    next.splice(next.indexOf(from) + 1, 0, id);
    ops.push({ op: 'replace', path: pointer('compositions', compId, ...stack.path), value: next });
  }
  const type = typeof choice === 'string' ? 'fx.transition' : choice.effect;
  // where the cut falls in the window as laid (the handles may have moved it), written when it is off the middle by
  // more than the half frame a window of an odd number of frames is off it
  const fNow = r4(Math.min(1, Math.max(0, (cut - a) / d)));
  const props: Record<string, unknown> = { ...kept(had, type, reg), from, ...(typeof choice === 'string' ? { kind: choice } : {}), duration: r4(d) };
  if (Math.abs(fNow - 0.5) * d > 0.5 / c.fps + 1e-6) props.cutAt = fNow; else delete props.cutAt;
  const effect = { id: had?.id ?? 'transition', type, props };
  const effects = l.effects ?? [];
  ops.push(had
    ? { op: 'replace', path: `${lp}/effects/${effects.indexOf(had)}`, value: effect }
    : { op: 'add', path: `${lp}/effects`, value: [...effects, effect] });
  return { ops, from, duration: r4(d) };
}

// ── every cut at once (plan G4) ─────────────────────────────

/** a choice kept as a word (the preferences' default transition): a built-in kind, or an effect's type */
export const choiceWord = (c: TransitionChoice) => (typeof c === 'string' ? c : c.effect);
export const choiceOfWord = (w: string): TransitionChoice => ((TRANSITION_KINDS as readonly string[]).includes(w) ? w as TransitionKind : { effect: w });

/** where in its window a transition's cut falls (its cutAt setting, plan G5.1): 0 its start, 0.5 its middle, 1 its end */
export const cutFraction = (e: Pick<Effect, 'props'> | undefined) => { const v = Number(staticValue(e?.props?.cutAt)); return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.5; };

/** where a cut is: where it falls in the transition it carries, else the incoming clip's start */
export function cutTime(doc: TrammeDoc, compId: string, into: string): number {
  const l = doc.compositions[compId].layers[into], had = transitionOf(l);
  return (l.in ?? 0) + (had ? (Number(staticValue(had.props?.duration)) || 0) * cutFraction(had) : 0);
}

/**
 * The cuts among clips, as the clips that come in there, in time order: every cut of the composition when `ids`
 * is not given; the cuts between the given clips (both shots among them); for one clip, the cuts at its two ends.
 */
export function cutsAmong(doc: TrammeDoc, compId: string, ids?: readonly string[]): string[] {
  const c = doc.compositions[compId];
  if (!c) return [];
  const all = Object.keys(c.layers).filter((id) => !c.layers[id].children || ids?.includes(id)).map((id) => [id, outgoingOf(doc, compId, id)] as const).filter(([, from]) => from);
  const one = ids?.length === 1 ? ids[0] : null;
  const kept = ids ? all.filter(([id, from]) => (one ? id === one || from === one : ids.includes(id) && ids.includes(from!))) : all;
  return kept.map(([id]) => id).sort((a, b) => cutTime(doc, compId, a) - cutTime(doc, compId, b));
}

/** the cut nearest `time`: on the chosen clip's track (or among its siblings) when a clip is chosen, else anywhere */
export function nearestCut(doc: TrammeDoc, compId: string, time: number, selection: readonly string[] = []): string | null {
  const c = doc.compositions[compId], chosen = selection.map((x) => c?.layers[x]).find(Boolean);
  const on = (id: string) => !chosen || (chosen.track !== undefined ? c.layers[id].track === chosen.track : stackOf(c, id).ids.includes(selection.find((x) => c.layers[x])!));
  const cuts = cutsAmong(doc, compId).filter(on);
  return cuts.sort((a, b) => Math.abs(cutTime(doc, compId, a) - time) - Math.abs(cutTime(doc, compId, b) - time))[0] ?? null;
}

/**
 * A transition on each of the cuts, the choice for each given by `pick` (its place, the one before it), all in
 * one commit; a cut whose files have no handle left keeps what it had (`skipped`)
 */
export function onEveryCut(doc: TrammeDoc, compId: string, cuts: readonly string[], pick: (i: number, before: TransitionChoice | null) => TransitionChoice, duration: number, fileLength: (asset: string) => number | undefined = () => undefined, reg?: Pick<Registry, 'hasEffect' | 'effect'>): { ops: Op[]; done: string[]; skipped: string[] } {
  const ops: Op[] = [], done: string[] = [], skipped: string[] = [];
  let d = doc, before: TransitionChoice | null = null;
  cuts.forEach((id, i) => {
    const choice = pick(i, before), plan = transitionPlan(d, compId, id, choice, duration, fileLength, reg);
    if ('error' in plan) { skipped.push(id); return; }
    ops.push(...plan.ops);
    d = applyOps(d, plan.ops).doc;
    done.push(id);
    before = choice;
  });
  return { ops, done, skipped };
}

/** `n` choices from a family, at random, never the same twice in a row (one only when the family has one) */
export function varied(family: readonly TransitionChoice[], n: number, random: () => number = Math.random): TransitionChoice[] {
  const out: TransitionChoice[] = [];
  for (let i = 0; i < n && family.length; i++) {
    const pool = family.length > 1 && out.length ? family.filter((c) => !sameChoice(c, out[out.length - 1])) : family;
    out.push(pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]);
  }
  return out;
}

/** the families of the transitions offered: the engine's kinds, then each plugin category in the order they come */
export function transitionFamilies(reg: Pick<Registry, 'listEffects' | 'hasEffect' | 'effect'>): { name: string; choices: TransitionChoice[] }[] {
  const out = new Map<string, TransitionChoice[]>([[m('shelf.groupEssentialTransitions'), [...TRANSITION_KINDS]]]);
  for (const c of transitionChoices(reg)) {
    if (typeof c === 'string' || !reg.hasEffect(c.effect)) continue;
    const name = reg.effect(c.effect).category;
    out.set(name, [...(out.get(name) ?? []), c]);
  }
  return [...out].map(([name, choices]) => ({ name, choices }));
}

/** the cut into `id` back to a plain cut: its transition taken off, the two shots meeting at its middle */
export function withoutTransitionOps(doc: TrammeDoc, compId: string, id: string): Op[] {
  const c = doc.compositions[compId], l = c.layers[id], had = l && transitionOf(l);
  if (!had) return [];
  // a window of an odd number of frames was laid half a frame after the cut (transitionPlan rounds up): down to it
  const from = staticValue(had.props?.from), at = Math.floor(cutTime(doc, compId, id) * c.fps + 1e-6) / c.fps, lp = pointer('compositions', compId, 'layers', id);
  const ops: Op[] = [{ op: 'replace', path: `${lp}/effects`, value: (l.effects ?? []).filter((e) => e !== had) }];
  if (at > (l.in ?? 0) + 1e-6) ops.push(...trimInOps(doc, compId, id, at));
  const o = typeof from === 'string' ? c.layers[from] : undefined;
  if (o && (o.out ?? c.duration) > at + 1e-6) ops.push({ op: 'add', path: `${pointer('compositions', compId, 'layers', from as string)}/out`, value: r4(at) });
  return withSfxGone(doc, compId, ops, had);
}

/** the operations, then its sound effect taken away with the transition (plan G7) */
function withSfxGone(doc: TrammeDoc, compId: string, ops: Op[], had: Effect): Op[] {
  const sfx = transitionSfx(had);
  return sfx && doc.compositions[compId].layers[sfx] ? [...ops, ...removeLayersOps(applyOps(doc, ops).doc, compId, [sfx])] : ops;
}

/** the sound effect just laid for the transition `id` comes in by (its cut's, else its entrance's) linked to it, so it goes with it (plan G7) */
export function linkSfxOps(doc: TrammeDoc, compId: string, id: string, sfx: string): Op[] {
  const l = doc.compositions[compId]?.layers[id], had = l && (transitionOf(l) ?? loneTransitionOf(l, 'in'));
  if (!had || !doc.compositions[compId].layers[sfx]) return [];
  return [{ op: 'add', path: `${pointer('compositions', compId, 'layers', id)}/effects/${(l.effects ?? []).indexOf(had)}/props/sfx`, value: sfx }];
}

/** when the sound of the transition `id` comes in by is at its fullest: its cut, else the middle of its entrance (plan G7) */
export function sfxTime(doc: TrammeDoc, compId: string, id: string): number | null {
  const l = doc.compositions[compId]?.layers[id];
  if (!l) return null;
  if (transitionOf(l)) return cutTime(doc, compId, id);
  const lone = loneTransitionOf(l, 'in');
  return lone ? (l.in ?? 0) + (Number(staticValue(lone.props?.duration)) || 0) / 2 : l.in ?? 0;
}

// ── a layer alone: its entrance and its exit (plan G6) ──────

/** the layer under `id` while [t0, t1] plays: the nearest one before it in its stack that is there then */
export function layerUnder(doc: TrammeDoc, compId: string, id: string, t0: number, t1: number): string | null {
  const c = doc.compositions[compId], { ids } = stackOf(c, id);
  for (let i = ids.indexOf(id) - 1; i >= 0; i--) {
    const o = c.layers[ids[i]];
    if (o && o.visible !== false && (o.in ?? 0) < t1 && (o.out ?? c.duration) > t0) return ids[i];
  }
  return null;
}

/** the transition a layer comes in by alone (`in`) or goes out by (`out`), if any */
export const loneTransitionOf = (l: Layer, edge: 'in' | 'out') => loneTransitionsOf(l).find((e) => transitionEdge(e) === edge);

/**
 * A transition as a layer's entrance (`in`) or exit (`out`), with no shot before it: over the layer under it
 * when one is there then (from it, this one laid over it), from or to nothing otherwise; one already there on
 * that edge is replaced, keeping the settings both have.
 */
export function lonePlan(doc: TrammeDoc, compId: string, id: string, choice: TransitionChoice, edge: 'in' | 'out', duration: number, reg?: Pick<Registry, 'hasEffect' | 'effect'>): Op[] {
  const c = doc.compositions[compId], l = c?.layers[id];
  // the morph goes between two scenes, never alone
  if (!l || (typeof choice !== 'string' && choice.effect === 'fx.morph')) return [];
  const tin = l.in ?? 0, tout = l.out ?? c.duration, d = Math.min(Math.max(1, Math.round(duration * c.fps)) / c.fps, Math.max(1 / c.fps, tout - tin));
  const had = loneTransitionOf(l, edge), type = typeof choice === 'string' ? 'fx.transition' : choice.effect;
  const under = edge === 'in' ? layerUnder(doc, compId, id, tin, tin + d) : layerUnder(doc, compId, id, tout - d, tout);
  const keptProps = kept(had, type, reg);
  // what it runs with: as it was when it was already there, else the layer under it, else nothing
  const other = had ? keptProps.other ?? (under ? 'over' : 'empty') : under ? 'over' : 'empty';
  const props: Record<string, unknown> = { ...keptProps, from: other === 'over' ? (typeof keptProps.from === 'string' && c.layers[keptProps.from as string] ? keptProps.from : under) : null, ...(typeof choice === 'string' ? { kind: choice } : {}), duration: r4(d), edge: edge === 'in' ? 'start' : 'end', other };
  if (props.other === 'over' && !props.from) props.other = 'empty';
  const lp = pointer('compositions', compId, 'layers', id), effects = l.effects ?? [];
  const effect = { id: had?.id ?? (edge === 'in' ? 'entrance' : 'exit'), type, props };
  return [had
    ? { op: 'replace', path: `${lp}/effects/${effects.indexOf(had)}`, value: effect }
    : { op: 'add', path: `${lp}/effects`, value: [...effects, effect] }];
}

/** a layer's entrance or exit taken off */
export function withoutLoneOps(doc: TrammeDoc, compId: string, id: string, edge: 'in' | 'out'): Op[] {
  const l = doc.compositions[compId]?.layers[id], had = l && loneTransitionOf(l, edge);
  return had ? withSfxGone(doc, compId, [{ op: 'replace', path: `${pointer('compositions', compId, 'layers', id)}/effects`, value: (l.effects ?? []).filter((e) => e !== had) }], had) : [];
}
