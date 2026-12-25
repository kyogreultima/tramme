// Thirty text animations (plan I5.3): entrances, exits and loops made of text animators, the ones the Text
// layer draws letter by letter, word by word or line by line. Each is plain data once laid on a layer, so it
// can be changed afterwards (where the sweep starts, how long it lasts, what it moves). Lengths are in the
// text's own size (1: its type size), so a preset reads the same on a caption and on a title.

import type { AnimatorValues, TextAnimator } from './text-animator.ts';

export type TextAnimationRole = 'in' | 'out' | 'loop';

export interface TextAnimation {
  id: string;
  role: TextAnimationRole;
  /** its name, in English (the editor shows it translated) */
  title: string;
  description: string;
  /** its animators for a text of this size (px) */
  make: (size: number) => TextAnimator[];
}

/** the range's width over the pieces: how many pieces move at once, as a share of the text */
const W = 0.45;
/** how long an entrance or an exit sweeps across the text (s) */
const SWEEP = 0.9;

type Piece = Omit<TextAnimator, 'values' | 'time'> & { values: AnimatorValues; duration?: number; repeat?: number };

/** an animator from a piece, its sweep timed */
const timed = ({ duration, repeat, ...a }: Piece, d: number, time: Partial<NonNullable<TextAnimator['time']>>): TextAnimator => ({ ...a, time: { at: 0, duration: duration ?? d, ease: 'linear', ...time, ...(repeat ? { repeat } : {}) } });
/** an entrance: every piece starts moved by its values and comes to rest, in turn */
const enter = (a: Piece) => timed({ start: 0, end: W, shape: 'ramp', ...a }, SWEEP, {});
/** an exit: every piece leaves its place by its values, in turn, ending as the layer ends */
const leave = (a: Piece) => timed({ start: 0, end: W, shape: 'ramp', ...a }, SWEEP, { role: 'out' });
/** a loop: a bump of its values runs across the text, then again, at rest between two runs */
const loop = (a: Piece) => timed({ start: 0, end: 0.35, shape: 'triangle', repeat: 2, ...a }, 1.2, {});

const fade = { opacity: 0 };

export const TEXT_ANIMATIONS: readonly TextAnimation[] = [
  // entrances
  { id: 'fade-letters', role: 'in', title: 'Letters fade in', description: 'each letter fades in after the one before', make: () => [enter({ values: fade })] },
  { id: 'rise-letters', role: 'in', title: 'Letters rise', description: 'letters rise into place from just below, fading in', make: (s) => [enter({ curve: 'easeOut', values: { position: [0, 0.6 * s], opacity: 0 } })] },
  { id: 'drop-letters', role: 'in', title: 'Letters drop', description: 'letters fall from above and bounce into place', make: (s) => [enter({ curve: 'bounce', duration: 1.1, values: { position: [0, -1.2 * s] } }), enter({ end: W / 4, duration: 1.1, values: fade })] },
  { id: 'scatter-in', role: 'in', title: 'Gather from a scatter', description: 'letters fly in from everywhere and settle into the line', make: (s) => [enter({ curve: 'easeOut', spread: true, seed: 3, duration: 1.1, values: { position: [1.2 * s, 0.9 * s], rotation: 60, opacity: 0 } })] },
  { id: 'pop-letters', role: 'in', title: 'Letters pop', description: 'letters grow from nothing, one after another', make: () => [enter({ curve: 'easeOut', values: { scale: 0, opacity: 0 } })] },
  { id: 'blur-in', role: 'in', title: 'Blur into focus', description: 'letters come out of a blur', make: (s) => [enter({ shape: 'smooth', values: { blur: 0.12 * s, opacity: 0 } })] },
  { id: 'spin-letters', role: 'in', title: 'Letters spin in', description: 'letters turn half a turn as they grow into place', make: () => [enter({ curve: 'easeOut', values: { rotation: -180, scale: 0, opacity: 0 } })] },
  { id: 'word-by-word', role: 'in', title: 'Word by word', description: 'each word appears whole, one after the other', make: () => [enter({ unit: 'word', end: 0.001, duration: 1.2, values: fade })] },
  { id: 'lines-rise', role: 'in', title: 'Lines rise', description: 'each line slides up into place, the first first', make: (s) => [enter({ unit: 'line', curve: 'easeOut', end: 0.7, values: { position: [0, 0.8 * s], opacity: 0 } })] },
  { id: 'from-centre', role: 'in', title: 'From the centre', description: 'letters grow in from the middle of the line outwards', make: () => [enter({ order: 'center', curve: 'easeOut', values: { scale: 0.2, opacity: 0 } })] },
  { id: 'random-letters', role: 'in', title: 'Letters at random', description: 'letters appear in a shuffled order', make: () => [enter({ order: 'random', seed: 5, end: 0.001, values: fade })] },
  { id: 'slide-words', role: 'in', title: 'Words slide in', description: 'each word slides in from the left, fading in', make: (s) => [enter({ unit: 'word', curve: 'easeOut', end: 0.6, values: { position: [-0.8 * s, 0], opacity: 0 } })] },
  { id: 'tracking-in', role: 'in', title: 'Letters close in', description: 'wide-spaced letters draw together into the word', make: () => [enter({ shape: 'smooth', start: 0, end: 1, duration: 1.2, values: { tracking: 0.5, opacity: 0 } })] },
  { id: 'skew-in', role: 'in', title: 'Slanted slide', description: 'letters slide in slanted and straighten as they land', make: (s) => [enter({ curve: 'easeOut', values: { position: [0.7 * s, 0], skew: -25, opacity: 0 } })] },
  { id: 'colour-in', role: 'in', title: 'Colour wash', description: 'letters fade in tinted and settle to their own colour', make: () => [enter({ end: 0.6, duration: 1.2, values: { color: '#FFC857' } }), enter({ end: W / 3, duration: 1.2, values: fade })] },
  { id: 'typewriter', role: 'in', title: 'Typed on', description: 'letters appear one by one, as if typed', make: () => [enter({ end: 0.001, duration: 1.2, values: fade })] },
  // exits
  { id: 'fade-letters-out', role: 'out', title: 'Letters fade out', description: 'each letter fades out after the one before, ending as the layer ends', make: () => [leave({ values: fade })] },
  { id: 'sink-letters', role: 'out', title: 'Letters sink', description: 'letters drop away below the line, fading out', make: (s) => [leave({ curve: 'easeOut', values: { position: [0, 0.6 * s], opacity: 0 } })] },
  { id: 'words-fly-up', role: 'out', title: 'Words fly up', description: 'each word lifts away and fades', make: (s) => [leave({ unit: 'word', curve: 'easeOut', end: 0.6, values: { position: [0, -0.9 * s], opacity: 0 } })] },
  { id: 'scatter-out', role: 'out', title: 'Scatter away', description: 'letters fly apart in every direction', make: (s) => [leave({ curve: 'easeOut', spread: true, seed: 7, duration: 1.1, values: { position: [1.2 * s, 0.9 * s], rotation: 60, opacity: 0 } })] },
  { id: 'shrink-out', role: 'out', title: 'Shrink from the edges', description: 'letters shrink to nothing, the outer ones first', make: () => [leave({ order: 'edges', curve: 'easeOut', values: { scale: 0, opacity: 0 } })] },
  { id: 'blur-out', role: 'out', title: 'Blur away', description: 'letters dissolve into a blur', make: (s) => [leave({ shape: 'smooth', values: { blur: 0.12 * s, opacity: 0 } })] },
  { id: 'untype', role: 'out', title: 'Deleted', description: 'letters disappear from the end, as if deleted', make: () => [leave({ order: 'reverse', end: 0.001, duration: 1, values: fade })] },
  { id: 'lines-away', role: 'out', title: 'Lines slide away', description: 'each line slides off to the right, the first first', make: (s) => [leave({ unit: 'line', curve: 'easeOut', end: 0.7, values: { position: [1.5 * s, 0], opacity: 0 } })] },
  // loops
  { id: 'wave', role: 'loop', title: 'Wave', description: 'a ripple runs through the letters, again and again', make: (s) => [loop({ values: { position: [0, -0.18 * s] } })] },
  { id: 'shimmer', role: 'loop', title: 'Shimmer', description: 'a glint of colour runs across the text', make: () => [loop({ end: 0.3, duration: 1, repeat: 2.5, values: { color: '#FFC857' } })] },
  { id: 'pulse-words', role: 'loop', title: 'Pulsing words', description: 'each word swells a little in turn', make: () => [loop({ unit: 'word', end: 0.5, duration: 1.4, repeat: 2.4, values: { scale: 1.15 } })] },
  { id: 'jiggle', role: 'loop', title: 'Jiggle', description: 'letters tip this way and that, never all together', make: () => [loop({ order: 'random', seed: 9, spread: true, end: 0.5, duration: 1, repeat: 1, values: { rotation: 10 } })] },
  { id: 'breathe-tracking', role: 'loop', title: 'Breathing space', description: 'the letters part and close, slowly', make: () => [loop({ start: 0, end: 2, duration: 3, repeat: 3, values: { tracking: 0.06 } })] },
  { id: 'dim-sweep', role: 'loop', title: 'Dimming sweep', description: 'a shadow passes over the letters, again and again', make: () => [loop({ end: 0.4, duration: 1.4, repeat: 2.4, values: { opacity: 0.35 } })] },
];

export const textAnimation = (id: string): TextAnimation | undefined => TEXT_ANIMATIONS.find((x) => x.id === id);

/** a text animation's animators, named after it, so that laying another of its role replaces them */
export function textAnimators(id: string, size: number): TextAnimator[] {
  const x = textAnimation(id);
  return x ? x.make(size).map((a) => ({ ...a, preset: `${x.role}:${x.id}` })) : [];
}

/** a text's animators with this animation laid on: another of the same role taken off first */
export function withTextAnimation(animators: readonly TextAnimator[] | undefined, id: string, size: number): TextAnimator[] {
  const x = textAnimation(id);
  if (!x) return [...(animators ?? [])];
  return [...(animators ?? []).filter((a) => !a.preset?.startsWith(`${x.role}:`)), ...textAnimators(id, size)];
}
