// Which effects are transitions (plan G1): an effect type declares `transition: true` (with a `from` layer
// setting, the outgoing shot, and a `duration` in seconds from the layer's in point), and every part of Tramme
// that treats a transition apart (the sound that crosses, the overlap a track allows, a shot taken away with
// the transitions that come from it, the timeline's band) asks here. The built-in fx.transition is one; the
// types a registry learns are added as it learns them, so a document read without a registry (the sound mix,
// the montage operations) knows them too.

import type { EffectType } from './registry.ts';
import type { Effect, Layer } from './types.ts';

const TYPES = new Set<string>(['fx.transition']);

/** what keeps an effect type from being a transition, or null: a `from` that names a layer and a `duration` */
export function transitionTypeProblem(e: Pick<EffectType, 'type' | 'props' | 'stage'>): string | null {
  if (e.stage !== 'layer') return `${e.type}: a transition goes on a layer (stage "layer")`;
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
