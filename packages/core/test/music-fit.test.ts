import { describe, expect, it } from 'vitest';
import { fitMusicPlans, placements, planLength, type FitSource } from '../src/index.ts';

/** a music at 120 bpm (a bar every 2 s), an intro until 8 s, a chorus from 24 to 40 s, an ending from 52 s */
const song = (duration = 60): FitSource => ({
  duration,
  downbeats: Array.from({ length: Math.floor(duration / 2) }, (_, i) => i * 2),
  sections: [{ t: 8, level: 0.6 }, { t: 24, level: 1 }, { t: 40, level: 0.5 }, { t: duration - 8, level: 0.3 }],
});
const onBar = (t: number) => Math.abs(t / 2 - Math.round(t / 2)) < 1e-6;

describe('a music fitted to the film (plan M6)', () => {
  it('gives three versions of a long music, each exactly the film\'s length', () => {
    const plans = fitMusicPlans(song(), 37.5);
    expect(plans.map((p) => p.kind)).toEqual(['cut', 'end', 'edges']);
    for (const p of plans) expect(planLength(p)).toBeCloseTo(37.5, 6);
  });

  it('joins on the first beat of bars, crossed around it', () => {
    for (const p of fitMusicPlans(song(), 37.5)) {
      for (let i = 1; i < p.pieces.length; i++) {
        expect(onBar(p.pieces[i - 1].to - p.cross / 2)).toBe(true);
        expect(onBar(p.pieces[i].from + p.cross / 2) || i === 0).toBe(true);
      }
      expect(p.cross).toBeGreaterThan(0);
      expect(p.cross).toBeLessThanOrEqual(0.08);
    }
  });

  it('cuts whole bars out of the middle, the start kept and the end faded at the film\'s end', () => {
    const [cut] = fitMusicPlans(song(), 37.5);
    expect(cut.pieces).toHaveLength(2);
    expect(cut.pieces[0].from).toBe(0);
    expect(cut.removed % 2).toBe(0);
    expect(cut.fadeOut).toBeGreaterThan(0);
  });

  it('keeps the intro and the ending whole, the extra taken off the start', () => {
    const edges = fitMusicPlans(song(), 37.5).find((p) => p.kind === 'edges')!;
    expect(edges.pieces.at(-1)!.to).toBe(60);
    expect(edges.pieces.at(-1)!.from).toBeCloseTo(52 - edges.cross / 2, 6);
    expect(edges.fadeOut).toBe(0);
  });

  it('loops the strongest part of a short music, and plays it as a song twice', () => {
    const plans = fitMusicPlans(song(), 95);
    expect(plans.map((p) => p.kind)).toEqual(['loop', 'cut', 'edges']);
    const loop = plans[0];
    expect(loop.repeats).toBeGreaterThan(0);
    // the chorus (24 to 40 s) played again
    expect(loop.pieces[1].from).toBeCloseTo(24 - loop.cross / 2, 6);
    for (const p of plans) expect(planLength(p)).toBeCloseTo(95, 6);
    const at = placements(loop);
    expect(at[0]).toBe(0);
    expect(at[1]).toBeCloseTo(loop.pieces[0].to - loop.pieces[0].from - loop.cross, 6);
  });

  it('leaves a music already the right length whole, and fits one with no pulse on a grid of 2 s', () => {
    expect(fitMusicPlans(song(), 60)).toEqual([expect.objectContaining({ pieces: [{ from: 0, to: 60 }] })]);
    const free = fitMusicPlans({ duration: 30, downbeats: [], sections: [] }, 20);
    expect(free.length).toBeGreaterThan(0);
    for (const p of free) expect(planLength(p)).toBeCloseTo(20, 6);
  });
});
