// Which effects are transitions (plan G1): an effect type declares `transition: true` (with a `from` layer
// setting, the outgoing shot, and a `duration` in seconds from the layer's in point), and every part of Tramme
// that treats a transition apart (the sound that crosses, the overlap a track allows, a shot taken away with
// the transitions that come from it, the timeline's band) asks here. The built-in fx.transition is one; the
// types a registry learns are added as it learns them, so a document read without a registry (the sound mix,
// the montage operations) knows them too.

import type { EffectType, PropSchema } from './registry.ts';
import type { Effect, Layer } from './types.ts';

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
};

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

/** the transition a layer comes in by, if any */
export const transitionEffectOf = (l: Pick<Layer, 'effects'>) => (l.effects ?? []).find(isTransition);
