// The tracker measured (plan N8): shots whose truth is known at every frame (track-bench.ts), followed from their
// first frame; the numbers are written in docs/editing-roadmap.md. The limits below are what it does now, held.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { followBox, followCorners, refollow, type Quad, type Vec2 } from '../src/index.ts';
import { FRAMES, SHOTS, SIDE, frameOf, measure, truthOf, type Measure } from './track-bench.ts';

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

describe('a track corrected by hand (plan N8.4)', () => {
  it('follows again from the frame corrected, both ways, and keeps the rest', () => {
    const shot = SHOTS.find((x) => x.name === 'walk')!, frames = Array.from({ length: FRAMES }, (_, i) => frameOf(shot, i));
    // a track started on the ground beside the object: wrong all along
    const t0 = truthOf(shot, 0)!, wrong = followBox(frames, 0, { ...t0, x: t0.x + 120 });
    expect(measure(shot, wrong).error).toBeGreaterThan(20);
    // drawn again on the object at frame 30: right everywhere
    const fixed = refollow(frames, wrong, 30, truthOf(shot, 30)!);
    expect(measure(shot, fixed).error).toBeLessThan(1);
    // a cut at frame 10 stops the new track going back past it: the earlier frames stay as they were
    const cuts = Array.from({ length: FRAMES }, (_, i) => i === 10);
    const kept = refollow(frames, wrong, 30, truthOf(shot, 30)!, { cuts });
    expect(kept.slice(0, 10)).toEqual(wrong.slice(0, 10));
    expect(measure(shot, kept.map((f, i) => (i >= 10 ? f : null))).error).toBeLessThan(1);
  }, 60_000);
});

describe('a plane followed by its corners (plan N8.5)', () => {
  it('keeps the four corners of a turning, growing square on it', () => {
    const shot = SHOTS.find((x) => x.name === 'turn and grow')!, frames = Array.from({ length: FRAMES }, (_, i) => frameOf(shot, i));
    const cornersAt = (i: number): Quad => {
      const p = shot.pose(i), h = (SIDE * p.scale) / 2, c = Math.cos(p.angle), s = Math.sin(p.angle);
      return ([[-h, -h], [h, -h], [h, h], [-h, h]] as Vec2[]).map(([x, y]) => [p.x + c * x - s * y, p.y + s * x + c * y]) as Quad;
    };
    const quads = followCorners(frames, 0, cornersAt(0));
    let worst = 0, sum = 0;
    for (let i = 0; i < FRAMES; i++) {
      const q = quads[i]!, truth = cornersAt(i);
      for (let k = 0; k < 4; k++) { const e = Math.hypot(q[k][0] - truth[k][0], q[k][1] - truth[k][1]); worst = Math.max(worst, e); sum += e; }
    }
    // a corner off by 2 px on average, 8 at worst, after a quarter turn and 40 % larger in 2 s
    expect(sum / FRAMES / 4).toBeLessThan(2.5);
    expect(worst).toBeLessThan(8);
  }, 120_000);

});
