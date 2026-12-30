// What a person sees at once (plan R8): pure figures on small frames and on the document.
import { describe, expect, it } from 'vitest';
import type { Layer, TrammeDoc } from '@tramme/core';
import { cutTimes, emptiness, frameDiff, jumps, lumaOf, repeatedEntrance, type Luma } from '../src/viewer-sense.ts';

const W = 60, H = 36;
/** a dark frame with a bright noisy block where `at` says */
function frame(at: (x: number, y: number) => boolean, tone = 20): Luma {
  const data = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data[y * W + x] = at(x, y) ? 120 + ((x * 7 + y * 13) % 120) : tone;
  return { width: W, height: H, data };
}

describe('the picture left empty', () => {
  it('reads a flat background as empty, and names a whole empty band', () => {
    expect(emptiness(frame(() => false)).share).toBe(1);
    const low = emptiness(frame((_, y) => y > H * 0.6));
    expect(low.share).toBeGreaterThanOrEqual(0.5);
    expect(low.where).toBe('top');
    const full = emptiness(frame(() => true));
    expect(full.share).toBeLessThan(0.1);
    expect(full.where).toBe(null);
  });
  it('reads RGBA pixels as luminance', () => {
    expect(Array.from(lumaOf({ width: 1, height: 1, data: [255, 255, 255, 255] }).data)).toEqual([255]);
  });
});

describe('a jump between neighbouring frames', () => {
  const still = frame((x) => x < 20), moved = frame((x) => x >= 40);
  it('measures the difference', () => {
    expect(frameDiff(still, still)).toBe(0);
    expect(frameDiff(still, moved)).toBeGreaterThan(0.2);
  });
  it('finds a spike that is no cut, and leaves a cut', () => {
    const times = [0, 0.25, 0.5, 0.75, 1, 1.25];
    const diffs = [0.01, 0.012, 0.3, 0.01, 0.011];
    expect(jumps(times, diffs, [], 0.25)).toEqual([0.75]);
    expect(jumps(times, diffs, [0.7], 0.25)).toEqual([]);
    // a film that moves a lot all the time has no spike
    expect(jumps(times, [0.2, 0.22, 0.25, 0.2, 0.21], [], 0.25)).toEqual([]);
  });
});

const doc = (kinds: string[]) => ({
  schema: 'tramme/1', meta: { title: 'x' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'Main', width: 1280, height: 720, fps: 30, duration: 6, order: kinds.map((_, i) => `l${i}`), layers: Object.fromEntries(kinds.map((k, i) => [`l${i}`, {
    type: 'text', in: i, out: 6, props: {}, transform: { position: { value: [0, 0], $mod: [{ type: 'motion', role: 'in', kind: k, duration: 0.5 }] } },
  } as unknown as Layer])) } },
}) as unknown as TrammeDoc;

describe('the same entrance again and again', () => {
  it('is told from four layers, seven in ten', () => {
    expect(repeatedEntrance(doc(['fade', 'fade', 'fade', 'fade', 'rise']), 'main')).toEqual({ kind: 'fade', layers: ['l0', 'l1', 'l2', 'l3'], of: 5 });
    expect(repeatedEntrance(doc(['fade', 'fade', 'fade', 'rise', 'rise']), 'main')).toBe(null);
    expect(repeatedEntrance(doc(['fade', 'fade', 'fade']), 'main')).toBe(null);
  });
  it('knows the cuts', () => {
    expect(cutTimes(doc(['a', 'b', 'c']), 'main').sort()).toEqual([1, 2]);
  });
});
