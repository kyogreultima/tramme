// How an export says how it goes (plan D11): the time left over the frames, a pause not counted, the
// tab's title.
import { describe, expect, it } from 'vitest';
import { FrameClock, fmtLeft, stageText, titleWith } from '../src/export-progress.ts';

describe('the progress of an export', () => {
  it('tells the time left from the time a frame takes, once a few were timed, a pause left out', () => {
    const clock = new FrameClock();
    clock.tick(0, 0);
    for (let k = 1; k <= 3; k++) clock.tick(k, k * 100);
    expect(clock.left(3, 100)).toBeUndefined();
    for (let k = 4; k <= 10; k++) clock.tick(k, k * 100);
    expect(clock.left(10, 100)).toBeCloseTo(9, 5);
    // ten minutes paused: not a frame's time
    clock.restart();
    clock.tick(10, 601_000);
    clock.tick(11, 601_100);
    expect(clock.left(11, 100)).toBeCloseTo(8.9, 5);
  });

  it('says the time left as people do', () => {
    expect(fmtLeft(3)).toBe('about 5 s left');
    expect(fmtLeft(42)).toBe('about 40 s left');
    expect(fmtLeft(80)).toBe('about 1 min 20 s left');
    expect(fmtLeft(3599)).toBe('about 60 min 00 s left');
    expect(fmtLeft(5400)).toBe('about 1 h 30 min left');
  });

  it('says each stage, and puts how far in the tab title', () => {
    expect(stageText({ stage: 'frames', done: 12, total: 300, left: 75 })).toBe('Frame 12 of 300 · about 1 min 20 s left');
    expect(stageText({ stage: 'paused', done: 12, total: 300 })).toBe('Paused at frame 12 of 300');
    expect(stageText({ stage: 'writing', done: 300, total: 300 })).toBe('Writing the file…');
    expect(titleWith('Promo · Tramme', 0.427)).toBe('42 % · Promo · Tramme');
    expect(titleWith('42 % · Promo · Tramme', 0.5)).toBe('50 % · Promo · Tramme');
    expect(titleWith('50 % · Promo · Tramme', null)).toBe('Promo · Tramme');
  });
});
