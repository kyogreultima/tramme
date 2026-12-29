import { describe, expect, it } from 'vitest';
import { dropsFrames, exactRate, frameTimecode, nearestRate, rateArg, rateFraction, rateLabel, snap, timecodeFrame } from '../src/index.ts';

describe('frame rates as cameras record them (plan N3)', () => {
  it('keeps 23.976, 29.97 and 59.94 exact', () => {
    expect(exactRate(29.97)).toBe(30000 / 1001);
    expect(exactRate(23.98)).toBe(24000 / 1001);
    expect(exactRate(59.94)).toBe(60000 / 1001);
    expect(exactRate(25)).toBe(25);
    expect(rateFraction(29.97)).toEqual([30000, 1001]);
    expect(rateFraction(25)).toEqual([25, 1]);
    expect(rateArg(59.94)).toBe('60000/1001');
    expect(rateArg(24)).toBe('24');
    expect(rateLabel(30000 / 1001)).toBe('29.97');
    expect(nearestRate(29.969)).toBe(30000 / 1001);
    expect(nearestRate(30.01)).toBe(30);
    expect(nearestRate(12.5)).toBe(13);
    expect(dropsFrames(29.97)).toBe(true);
    expect(dropsFrames(23.976)).toBe(false);
  });

  it('puts the frames of an hour at 29.97 in step', () => {
    const fps = exactRate(29.97), frames = 107892;
    // the last frame of an hour: its time is its number over the rate, on its frame
    expect(Math.round(snap(frames / fps, fps) * fps)).toBe(frames);
    expect(frames / fps).toBeCloseTo(3599.9964, 3);
  });

  it('counts timecode without and with dropped frame numbers', () => {
    const fps = exactRate(29.97);
    expect(frameTimecode(1800, fps)).toMatchObject({ h: 0, m: 1, s: 0, f: 0, drop: false });
    // drop frame: 00:00:59;29 is followed by 00:01:00;02
    expect(frameTimecode(1799, fps, true)).toMatchObject({ m: 0, s: 59, f: 29, drop: true });
    expect(frameTimecode(1800, fps, true)).toMatchObject({ m: 1, s: 0, f: 2 });
    // the tenth minute keeps its frames
    expect(frameTimecode(17982, fps, true)).toMatchObject({ m: 10, s: 0, f: 0 });
    // an hour of frames reads one hour
    expect(frameTimecode(107892, fps, true)).toMatchObject({ h: 1, m: 0, s: 0, f: 0 });
    for (const n of [0, 1799, 1800, 17982, 54321, 107892]) expect(timecodeFrame(frameTimecode(n, fps, true), fps, true)).toBe(n);
    // 59.94 drops four
    expect(frameTimecode(3600, exactRate(59.94), true)).toMatchObject({ m: 1, s: 0, f: 4 });
    // 25 never drops
    expect(frameTimecode(1500, 25, true)).toMatchObject({ m: 1, s: 0, f: 0, drop: false });
  });
});
