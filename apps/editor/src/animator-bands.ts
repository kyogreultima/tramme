// A text's animators as bands on its clip in the timeline (plan I5.4): each sweep over its time, the animators
// of one text animation together. Moving a band moves where the sweep starts; its far edge sets how long the
// sweep lasts. An exit's band sits before the clip's end and keeps its distance to it.

import { propPath, type Op, type TextAnimator } from '@tramme/core';

export interface AnimatorBand {
  /** the animators' text animation (role and name), or the animator's own place when it has none */
  key: string;
  role: 'in' | 'out' | 'loop';
  /** where it starts and ends, in seconds from the clip's start */
  from: number;
  to: number;
  /** the animators it is made of, by their place in the list */
  indices: number[];
}

const timed = (a: TextAnimator) => !!a.time && a.time.duration > 0;
const roleOf = (a: TextAnimator): AnimatorBand['role'] => (a.time?.role === 'out' ? 'out' : a.time?.repeat ? 'loop' : 'in');

/** an animator's sweep, in seconds from the clip's start, for a clip `span` long */
function sweepOf(a: TextAnimator, span: number): [number, number] {
  const at = a.time!.at ?? 0, d = a.time!.duration;
  return a.time!.role === 'out' ? [span - at - d, span - at] : [at, at + d];
}

/** the bands of a text's animators on a clip `span` seconds long (the ones swept over a time; a loop shows its first run) */
export function animatorBands(animators: readonly TextAnimator[] | undefined, span: number): AnimatorBand[] {
  const out = new Map<string, AnimatorBand>();
  (animators ?? []).forEach((a, i) => {
    if (!timed(a)) return;
    const key = a.preset ?? `#${i}`, [from, to] = sweepOf(a, span), b = out.get(key);
    if (b) { b.from = Math.min(b.from, from); b.to = Math.max(b.to, to); b.indices.push(i); }
    else out.set(key, { key, role: roleOf(a), from, to, indices: [i] });
  });
  return [...out.values()];
}

/**
 * The band's animators moved by `shift` s (later is positive) and their sweeps made `scale` times as long, its
 * start kept (an exit's end kept, so it still ends where it ended); none starts before the clip.
 */
export function movedAnimators(animators: readonly TextAnimator[], band: AnimatorBand, shift: number, scale = 1): TextAnimator[] {
  return animators.map((a, i) => {
    if (!band.indices.includes(i) || !a.time) return a;
    const d = Math.max(1 / 60, a.time.duration * scale), at = a.time.at ?? 0;
    if (a.time.role === 'out') {
      // its end is `at` before the clip's end: the band's end kept, the sweep grows leftwards
      const end = Math.max(0, at - shift);
      return { ...a, time: { ...a.time, at: round(end), duration: round(d) } };
    }
    // a band's animators keep their places inside it as it grows
    const start = Math.max(0, band.from + shift + (at - band.from) * scale);
    return { ...a, time: { ...a.time, at: round(start), duration: round(d), ...(a.time.repeat ? { repeat: round(Math.max(a.time.repeat, d)) } : {}) } };
  });
}

const round = (x: number) => Math.round(x * 1000) / 1000;

/** the op that writes a text layer's animators */
export const animatorsOp = (compId: string, id: string, animators: TextAnimator[]): Op => ({ op: 'replace', path: propPath(compId, id, 'animators'), value: animators });
