// The tracker measured (plan N8): shots whose truth is known at every frame (track-bench.ts), followed from their
// first frame; the numbers are written in docs/editing-roadmap.md. The limits below are what it does now, held.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { followBox } from '../src/index.ts';
import { FRAMES, SHOTS, frameOf, measure, truthOf, type Measure } from './track-bench.ts';

const run = (): Measure[] => SHOTS.map((shot) => {
  const frames = Array.from({ length: FRAMES }, (_, i) => frameOf(shot, i));
  return measure(shot, followBox(frames, 0, truthOf(shot, 0)!));
});

describe('the tracker on the bench', () => {
  it('reads how far the object turned and grew (plan N8.2)', () => {
    const shot = SHOTS.find((x) => x.name === 'turn and grow')!, frames = Array.from({ length: FRAMES }, (_, i) => frameOf(shot, i));
    const track = followBox(frames, 0, truthOf(shot, 0)!), last = track[FRAMES - 1]!, pose = shot.pose(FRAMES - 1);
    // within 7° after a quarter turn
    expect(Math.abs(last.angle! - pose.angle)).toBeLessThan(0.12);
    expect(last.box.w / truthOf(shot, 0)!.w).toBeCloseTo(pose.scale, 1);
  }, 60_000);

  it('follows each shot', () => {
    const results = run();
    if (process.env.TRACK_BENCH) fs.writeFileSync(process.env.TRACK_BENCH, JSON.stringify(results, null, 1));
    const by = Object.fromEntries(results.map((r) => [r.name, r]));
    expect(by.walk.error).toBeLessThan(1);
    expect(by.car.error).toBeLessThan(1);
    expect(by.profile.error).toBeLessThan(1);
    expect(by['turn and grow'].error).toBeLessThan(3);
    expect(by['turn and grow'].error).toBeLessThan(1);
    // hidden, then seen again: found again where its speed carries it, nothing claimed meanwhile (plan N8.3)
    expect(by.occlusion).toMatchObject({ false: 0 });
    expect(by.occlusion.drift).toBeLessThan(1);
    expect(by.occlusion.gaps).toBeLessThanOrEqual(4);
    // out of the frame: the track ends, the edge never claimed
    expect(by.exit.false).toBe(0);
  }, 120_000);
});
