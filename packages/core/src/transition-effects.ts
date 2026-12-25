// Which effects are transitions (plan G1): an effect type declares `transition: true` (with a `from` layer
// setting, the outgoing shot, and a `duration` in seconds from the layer's in point), and every part of Tramme
// that treats a transition apart (the sound that crosses, the overlap a track allows, a shot taken away with
// the transitions that come from it, the timeline's band) asks here. The built-in fx.transition is one; the
// types a registry learns are added as it learns them, so a document read without a registry (the sound mix,
// the montage operations) knows them too.

import type { EffectType, PropSchema } from './registry.ts';
import type { Effect, Layer } from './types.ts';
import { staticValue } from './props.ts';

const TYPES = new Set<string>(['fx.transition']);

/**
 * The settings every transition has, the engine applying them whatever the transition draws (plan G5.1): how its
 * progress runs (eased at its start, its end, both), its pattern mirrored (the pictures kept the right way
 * round), played backwards (each shot keeping its place), and where the cut falls in its window (0: it starts
 * on the cut, 1: it ends on it), which the editor reads to place and move it. A transition type does not
 * declare them: the registry adds them.
 */
export const TRANSITION_SETTINGS: PropSchema = {
  curve: { type: 'enum', default: 'linear', options: ['linear', 'easeIn', 'easeOut', 'easeInOut'], label: 'Progress', animatable: false, group: 'Timing', description: 'how the transition runs: evenly, slow at its start, at its end, at both' },
  cutAt: { type: 'number', default: 0.5, min: 0, max: 1, step: 0.05, label: 'Cut at', animatable: false, group: 'Timing', description: 'where the cut falls in the transition: 0 at its start, 0.5 in its middle, 1 at its end' },
  mirror: { type: 'enum', default: 'none', options: ['none', 'horizontal', 'vertical'], label: 'Mirror', animatable: false, group: 'Timing', description: 'its pattern mirrored, the shots kept the right way round' },
  reversed: { type: 'bool', default: false, label: 'Reversed', animatable: false, group: 'Timing', description: 'played backwards, each shot keeping its place' },
  // a layer alone (plan G6): its entrance or its exit by the same transitions, with nothing, a colour or the layer under it
  edge: { type: 'enum', default: 'start', options: ['start', 'end'], label: 'At', animatable: false, group: 'With', description: "start: from the layer's in point (a cut, or its entrance); end: up to its out point (its exit)" },
  other: { type: 'enum', default: 'shot', options: ['shot', 'over', 'colour', 'empty'], label: 'With', animatable: false, group: 'With', description: 'shot: the outgoing shot (from), at a cut; over: the layer chosen as from, this one laid over it; colour: a plain colour; empty: nothing' },
  colour: { type: 'color', default: '#000000', label: 'Colour', animatable: false, group: 'With', description: 'the colour it comes from or goes to (with: colour)' },
  // its sound (plan G7): how the two shots' sounds cross, how far the sound goes before or after the picture, and the sound effect laid with it
  soundCurve: { type: 'enum', default: 'equalPower', options: ['equalPower', 'linear', 'sCurve', 'cut'], label: 'Sound fade', animatable: false, group: 'Sound', description: 'how the sounds cross: at equal power (the level kept), straight, in an S, or a plain cut in the middle' },
  soundShift: { type: 'number', default: 0, min: -2, max: 2, step: 0.04, unit: 's', label: 'Sound offset', animatable: false, group: 'Sound', description: 'before 0: the incoming sound starts before its picture; after 0: the outgoing sound runs on after its picture' },
  sfx: { type: 'layer', default: null, nullable: true, label: 'Sound effect', animatable: false, group: 'Sound', description: 'the sound laid with the transition, taken away with it' },
};

/** a transition's sound effect: the sound layer laid with it, which goes when it goes (plan G7) */
export const transitionSfx = (e: Pick<Effect, 'props'>): string | null => { const v = staticValue(e.props?.sfx); return typeof v === 'string' ? v : null; };

/** where a transition runs on its layer: from its in point, or up to its out point (an exit, plan G6) */
export const transitionEdge = (e: Pick<Effect, 'props'>): 'in' | 'out' => (staticValue(e.props?.edge) === 'end' ? 'out' : 'in');

/** what a transition runs with: the outgoing shot at a cut, the layer under it, a colour or nothing (plan G6) */
export function transitionOther(e: Pick<Effect, 'props'>): 'shot' | 'over' | 'colour' | 'empty' {
  const o = staticValue(e.props?.other);
  return o === 'over' || o === 'colour' || o === 'empty' ? o : 'shot';
}

/** a transition at a cut: from the shot before, at the layer's in point (an entrance or an exit alone is not one) */
export const isCutTransition = (e: Pick<Effect, 'type' | 'props'>) => TYPES.has(e.type) && transitionEdge(e) === 'in' && transitionOther(e) === 'shot';

/** how far a transition has run at `lt` seconds from its start (0 to 1), its curve applied; reversed: from 1 back to 0 */
export function transitionProgress(lt: number, duration: number, props: { curve?: unknown; reversed?: unknown }): number {
  const p = Math.min(1, Math.max(0, lt / Math.max(duration, 0.001)));
  const e = props.curve === 'easeIn' ? p * p * p : props.curve === 'easeOut' ? 1 - (1 - p) ** 3 : props.curve === 'easeInOut' ? (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2) : p;
  return props.reversed === true ? 1 - e : e;
}

/** what keeps an effect type from being a transition, or null: a `from` that names a layer and a `duration` */
export function transitionTypeProblem(e: Pick<EffectType, 'type' | 'props' | 'stage'>): string | null {
  if (e.stage !== 'layer') return `${e.type}: a transition goes on a layer (stage "layer")`;
  const taken = Object.keys(TRANSITION_SETTINGS).find((k) => e.props?.[k]);
  if (taken) return `${e.type}: "${taken}" is a setting every transition has, the engine's: name yours otherwise`;
  if (e.props?.from?.type !== 'layer') return `${e.type}: a transition needs a "from" setting of type layer (the outgoing shot)`;
  if (e.props?.duration?.type !== 'number') return `${e.type}: a transition needs a "duration" setting, a number of seconds`;
  return null;
}

/** an effect type the registry learned as a transition: known from now on, everywhere */
export function markTransition(type: string) { TYPES.add(type); }

/** whether effects of this type are transitions */
export const isTransitionType = (type: string) => TYPES.has(type);

/** whether this effect is a transition */
export const isTransition = (e: Pick<Effect, 'type'>) => TYPES.has(e.type);

/** the transition a layer comes in by at a cut, if any */
export const transitionEffectOf = (l: Pick<Layer, 'effects'>) => (l.effects ?? []).find(isCutTransition);

/** the transitions a layer comes in or goes out by alone: from or to nothing, a colour, the layer under it (plan G6) */
export const loneTransitionsOf = (l: Pick<Layer, 'effects'>) => (l.effects ?? []).filter((e) => isTransition(e) && !isCutTransition(e));
