import { describe, expect, it } from 'vitest';
import { clockTime, Runs, scrubWindow, shuttle, shuttleClip, step, type Clock } from '../src/playclock.ts';

describe('playclock', () => {
  it('reads the clock from its start', () => expect(clockTime({ at: 10, t0: 2, audio: false }, 11.5)).toBe(3.5));
  it('wraps a loop once, at the remainder', () => expect(step({ at: 0, t0: 9, audio: false }, 2, 10, true)).toEqual({ t: 1, wrap: true, end: false }));
  it('ends without a loop', () => expect(step({ at: 0, t0: 9, audio: false }, 2, 10, false)).toEqual({ t: 10, wrap: false, end: true }));
  it('a restarted clock no longer wraps', () => {
    const now = 100, restarted: Clock = { at: now, t0: 0, audio: false };
    expect(step(restarted, now + 0.016, 10, true).wrap).toBe(false);
  });
  it('a run overtaken by another is dead', () => { const r = new Runs(); const a = r.begin(); const b = r.begin(); expect(r.live(a)).toBe(false); expect(r.live(b)).toBe(true); });
  it('a pause kills the run under way', () => { const r = new Runs(); const a = r.begin(); r.cancel(); expect(r.live(a)).toBe(false); });
  it('the scrub window waits its 60 ms, then opens on 80 ms', () => {
    expect(scrubWindow(1, 0, 30)).toBeNull();
    expect(scrubWindow(1, 0, 70)).toEqual({ from: 1, dur: 0.08 });
  });
  it('loops a part of the film from its start (plan L10.2)', () => {
    expect(step({ at: 0, t0: 3.5, audio: false }, 1, 10, true, [2, 4])).toEqual({ t: 2.5, wrap: true, end: false });
    expect(step({ at: 0, t0: 2, audio: false }, 1, 10, true, [2, 4])).toEqual({ t: 3, wrap: false, end: false });
    // without the loop on, the part changes nothing
    expect(step({ at: 0, t0: 3.5, audio: false }, 1, 10, false, [2, 4])).toEqual({ t: 4.5, wrap: false, end: false });
  });
  it('runs at the shuttle speed, backwards too (plan L10.3)', () => {
    expect(step({ at: 0, t0: 2, audio: false, rate: 2 }, 1, 10, false)).toEqual({ t: 4, wrap: false, end: false });
    expect(step({ at: 0, t0: 2, audio: false, rate: -1 }, 1, 10, false)).toEqual({ t: 1, wrap: false, end: false });
    expect(step({ at: 0, t0: 1, audio: false, rate: -2 }, 1, 10, false)).toEqual({ t: 0, wrap: false, end: true });
    expect(step({ at: 0, t0: 1, audio: false, rate: -1 }, 2, 10, true)).toEqual({ t: 9, wrap: true, end: false });
  });
  it('steps the shuttle: L faster forwards, J faster backwards, K stops', () => {
    expect([shuttle(1, false, 'l'), shuttle(1, true, 'l'), shuttle(2, true, 'l'), shuttle(4, true, 'l')]).toEqual([1, 2, 4, 4]);
    expect([shuttle(1, true, 'j'), shuttle(-1, true, 'j'), shuttle(-4, true, 'j'), shuttle(2, true, 'k')]).toEqual([-1, -2, -4, 0]);
  });
  it('plays a sound at the shuttle speed: the same file seconds, sooner', () => {
    const c = { at: 4, duration: 2, rate: 1, fadeIn: 0.2, fadeOut: 0.4, envelope: [[4, -6], [6, 0]], lowCutCurve: null, offset: 1 } as never;
    const s2 = shuttleClip(c, 2, 2) as { at: number; duration: number; rate: number; fadeIn: number; envelope: [number, number][] };
    expect([s2.at, s2.duration, s2.rate, s2.fadeIn, s2.envelope]).toEqual([3, 1, 2, 0.1, [[3, -6], [4, 0]]]);
    expect(shuttleClip(c, 2, 1)).toBe(c);
  });
});
