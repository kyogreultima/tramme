// The playback clock, out of Preview so the tests can drive it: where the
// time is read from (a start and the moment it started, or the audio
// context's clock), how it wraps a loop or ends at the duration, and the
// runs — a start overtaken by another one, or cancelled by a pause,
// schedules nothing (the 0.13.0 fix, now tested).

import type { AudioClip } from '@tramme/core';

/** a playback's start: the clock's time `t0` at the moment `at`, going at `rate` (1 by default; under 0 backwards, plan L10.3) */
export interface Clock { at: number; t0: number; audio: boolean; rate?: number }

/** the composition's time now, from the clock's start */
export function clockTime(c: Clock, now: number): number {
  return c.t0 + (now - c.at) * (c.rate ?? 1);
}

/**
 * A sound played at the shuttle's speed `rate` (forwards, plan L10.3) from the time `from`: its composition times drawn
 * nearer to `from`, its speed (and pitch) times `rate`, so the file plays the same seconds while the clock runs faster.
 */
export function shuttleClip(c: AudioClip, from: number, rate: number): AudioClip {
  if (rate === 1 || rate <= 0) return c;
  const at = (t: number) => from + (t - from) / rate, curve = (k: [number, number][] | null | undefined) => k?.map(([t, v]) => [at(t), v] as [number, number]) ?? k;
  return {
    ...c, at: at(c.at), duration: c.duration / rate, rate: c.rate * rate, fadeIn: c.fadeIn / rate, fadeOut: c.fadeOut / rate,
    envelope: curve(c.envelope) ?? null, lowCutCurve: curve(c.lowCutCurve) ?? null,
    rateCurve: c.rateCurve ? c.rateCurve.map(([t, v]) => [at(t), v * rate] as [number, number]) : c.rateCurve,
    cross: c.cross ? { ...c.cross, in: c.cross.in && [at(c.cross.in[0]), at(c.cross.in[1])], out: c.cross.out && [at(c.cross.out[0]), at(c.cross.out[1])] } : c.cross,
  };
}

/** the shuttle's next speed: L faster forwards (1, 2, 4), J faster backwards (-1, -2, -4), K stopped (0) */
export function shuttle(rate: number, playing: boolean, key: 'j' | 'k' | 'l'): number {
  if (key === 'k') return 0;
  if (key === 'l') return !playing || rate <= 0 ? 1 : Math.min(4, rate * 2);
  return !playing || rate >= 0 ? -1 : Math.max(-4, rate * 2);
}

/**
 * The time now, stepped past the duration: `wrap` says "start again from
 * `t`" (the loop case, `advance` replays from there), `end` says "stop at
 * `duration`" (playback over).
 */
export function step(c: Clock, now: number, duration: number, loop: boolean, range?: readonly [number, number] | null): { t: number; wrap: boolean; end: boolean } {
  const t = clockTime(c, now);
  // backwards (plan L10.3): at the start it stops, or goes round from the end of the loop
  if ((c.rate ?? 1) < 0) {
    const lo = loop && range ? range[0] : 0, hi = loop && range ? range[1] : duration;
    if (t > lo) return { t, wrap: false, end: false };
    return loop && hi - lo > 1e-3 ? { t: hi - ((lo - t) % (hi - lo)), wrap: true, end: false } : { t: lo, wrap: false, end: true };
  }
  // a loop over a part of the film (plan L10.2): past its end, again from its start
  if (loop && range && range[1] - range[0] > 1e-3 && t >= range[1]) return { t: range[0] + ((t - range[0]) % (range[1] - range[0])), wrap: true, end: false };
  if (t < duration) return { t, wrap: false, end: false };
  if (loop) return { t: t % duration, wrap: true, end: false };
  return { t: duration, wrap: false, end: true };
}

/** the playback under way: only the latest id that has not been cancelled is live */
export class Runs {
  private latest = 0;

  /** cancels the run before it and returns a new id */
  begin(): number {
    return ++this.latest;
  }

  /** a pause: the run under way is no longer live */
  cancel(): void {
    this.latest++;
  }

  live(run: number): boolean {
    return run === this.latest;
  }
}

/**
 * The sound heard while the playhead is dragged: a window from `t` to play,
 * or null when the last one is not 60 ms old yet (a stutter is worse than
 * silence). `last` and `now` are in milliseconds (performance.now()).
 */
export function scrubWindow(t: number, last: number, now: number): { from: number; dur: number } | null {
  return now - last < 60 ? null : { from: t, dur: 0.08 };
}
