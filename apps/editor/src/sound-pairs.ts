// A sound that goes with an animation or a transition (plan F13.2): a swoosh with a slide, a soft hit with
// a drop, a swell under a crossfade. When the gallery's box « Sounds with animations » is ticked, taking
// one of these also places its sound (with the sfx tool, so it is brought into the project and balanced
// like any other): on the middle of a motion that passes, on the moment a motion lands, at the start of
// one that begins with a click, on the cut of a transition.

import { motionSettings, type MotionEntrance, type MotionRole, type TrammeDoc } from '@tramme/core';
import { animated, STAGGER } from './motion-tool.ts';
import type { TransitionKind } from './transitions.ts';

/** where the sound's peak goes: the middle of the motion, its landing (the end of an entrance, the start of an exit), or its start */
export type PairMoment = 'pass' | 'land' | 'start';
export interface SoundPair { sound: string; moment: PairMoment }

const AIR = 'recorded-whoosh-air-swoosh';
export const MOTION_SOUNDS: Record<MotionEntrance, SoundPair> = {
  fade: { sound: 'synth-swell', moment: 'land' }, rise: { sound: AIR, moment: 'pass' }, fall: { sound: AIR, moment: 'pass' },
  slide: { sound: AIR, moment: 'pass' }, zoomIn: { sound: 'synth-swoosh', moment: 'pass' }, zoomOut: { sound: 'synth-swoosh', moment: 'pass' },
  bounce: { sound: 'interface-drop-002', moment: 'land' }, elastic: { sound: 'interface-drop-004', moment: 'land' }, drop: { sound: 'impact-impact-generic-light-000', moment: 'land' },
  spin: { sound: 'synth-whoosh', moment: 'pass' }, flipX: { sound: 'synth-swoosh', moment: 'pass' }, flipY: { sound: 'synth-swoosh', moment: 'pass' },
  wipe: { sound: 'synth-swoosh', moment: 'pass' }, iris: { sound: 'synth-swell', moment: 'land' }, blur: { sound: 'synth-swell', moment: 'land' },
  typewriter: { sound: 'interface-click-001', moment: 'start' }, draw: { sound: 'synth-sparkle', moment: 'start' }, stretch: { sound: 'digital-phaser-up2', moment: 'pass' },
  glitch: { sound: 'synth-glitch', moment: 'start' }, dissolve: { sound: 'synth-sparkle', moment: 'start' }, slam: { sound: 'synth-impact', moment: 'land' },
};

export const TRANSITION_SOUNDS: Record<TransitionKind, string> = {
  crossfade: 'synth-swell', dip: 'synth-swell', push: AIR, slide: AIR, zoom: 'synth-swoosh', whip: 'synth-whoosh', luma: 'synth-swell', glitch: 'synth-glitch',
};

const r3 = (x: number) => Math.round(x * 1000) / 1000;

/**
 * The moments an animation's sound lands on, one for each layer it moves (staggered as the animation
 * is), read from the document before the animation is laid: none for a loop or a kind with no sound.
 */
export function motionSoundTimes(doc: TrammeDoc, compId: string, ids: readonly string[], role: MotionRole, kind: string): { sound: string; times: number[] } | null {
  const pair = role === 'loop' ? undefined : MOTION_SOUNDS[kind as MotionEntrance];
  const c = doc.compositions[compId];
  if (!pair || !c) return null;
  const list = animated(doc, compId, ids), stagger = list.length > 1 ? STAGGER : 0, base = motionSettings(kind as MotionEntrance);
  const times = list.map((id, i) => {
    const l = c.layers[id], from = l.in ?? 0, to = l.out ?? c.duration, delay = base.delay + i * stagger;
    const [start, end] = role === 'in' ? [from + delay, from + delay + base.duration] : [to - delay - base.duration, to - delay];
    const t = pair.moment === 'pass' ? (start + end) / 2 : pair.moment === 'start' ? start : role === 'in' ? end : start;
    return r3(Math.max(0, Math.min(c.duration, t)));
  });
  return { sound: pair.sound, times: [...new Set(times)] };
}
