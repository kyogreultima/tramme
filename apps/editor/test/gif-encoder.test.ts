// The GIF made scene by scene (plan D5): an animated gradient beside a still one no longer flickers
// (two neighbouring frames are the same in the still area), with each dithering; the loop is written;
// a cut starts a new palette; transparent pixels are kept.
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { applyPalette, GIFEncoder, quantize } from 'gifenc';
import { GifScenes, type GifDither } from '../src/gif/encoder.ts';

const W = 160, H = 90, FRAMES = 12;
/** a still gradient on the left; on the right, a gradient whose colours turn as the film goes */
function frame(k: number): Uint8Array {
  const f = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    if (x < W / 2) { f[i] = (x * 255) / (W / 2); f[i + 1] = (y * 255) / H; f[i + 2] = 128; }
    else { const u = ((x - W / 2) / (W / 2) + k / FRAMES) % 1; f[i] = 255 * u; f[i + 1] = 255 * (1 - u); f[i + 2] = (k * 37 + y * 2) % 256; }
    f[i + 3] = 255;
  }
  return f;
}

/** the frames of a GIF as a player shows them */
async function decode(gif: Uint8Array) {
  const { data, info } = await sharp(Buffer.from(gif), { pages: -1 }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const n = info.pages ?? 1, size = W * H * 4;
  return Array.from({ length: n }, (_, p) => data.subarray(p * size, (p + 1) * size));
}

/** how much the still area changes between neighbouring frames, at most */
function flicker(frames: Uint8Array[]) {
  let most = 0;
  for (let k = 1; k < frames.length; k++) for (let y = 0; y < H; y++) for (let x = 0; x < W / 2; x++) {
    const i = (y * W + x) * 4;
    most = Math.max(most, Math.abs(frames[k][i] - frames[k - 1][i]), Math.abs(frames[k][i + 1] - frames[k - 1][i + 1]), Math.abs(frames[k][i + 2] - frames[k - 1][i + 2]));
  }
  return most;
}

/** the GIF as it was made before: a palette for each frame, each frame whole */
function before() {
  const gif = GIFEncoder();
  for (let k = 0; k < FRAMES; k++) {
    const px = frame(k), palette = quantize(px, 256, { format: 'rgba4444', oneBitAlpha: true });
    gif.writeFrame(applyPalette(px, palette, 'rgba4444'), W, H, { palette, delay: 100 });
  }
  gif.finish();
  return gif.bytes();
}

describe('a GIF made scene by scene', () => {
  it('before, the still area flickered (a palette for each frame)', async () => {
    expect(flicker(await decode(before()))).toBeGreaterThan(0);
  });

  for (const dither of ['none', 'bayer', 'diffusion'] as GifDither[]) {
    it(`an animated gradient beside a still one: the still area never changes (${dither})`, async () => {
      const gif = new GifScenes({ width: W, height: H, delay: 100, dither });
      for (let k = 0; k < FRAMES; k++) gif.add(frame(k));
      const frames = await decode(gif.finish());
      expect(frames).toHaveLength(FRAMES);
      expect(flicker(frames)).toBe(0);
      // the moving part is still drawn, close to its colours
      const k = 7, i = (40 * W + 130) * 4, src = frame(k);
      expect(Math.abs(frames[k][i] - src[i])).toBeLessThan(40);
    });
  }

  it('is lighter than a GIF whose frames are whole', () => {
    const gif = new GifScenes({ width: W, height: H, delay: 100 });
    for (let k = 0; k < FRAMES; k++) gif.add(frame(k));
    expect(gif.finish().length).toBeLessThan(before().length * 0.85);
  });

  it('frames that change nothing lengthen the one before; the loop count is written', async () => {
    const gif = new GifScenes({ width: W, height: H, delay: 100, loop: 3 });
    for (let k = 0; k < 6; k++) gif.add(frame(k < 3 ? 0 : 1));
    const bytes = gif.finish();
    const meta = await sharp(Buffer.from(bytes), { pages: -1 }).metadata();
    expect(meta.pages).toBe(2);
    expect(meta.delay).toEqual([300, 300]);
    expect(meta.loop).toBe(3);
  });

  it('keeps the film\'s length at a rate that is not whole hundredths (30 fps: 3, 3, 4 hundredths, plan E8)', async () => {
    const gif = new GifScenes({ width: W, height: H, delay: 1000 / 30 });
    for (let k = 0; k < FRAMES; k++) gif.add(frame(k));
    const meta = await sharp(Buffer.from(gif.finish()), { pages: -1 }).metadata();
    const delays = meta.delay as number[];
    expect(delays.reduce((a, b) => a + b, 0)).toBe(Math.round((FRAMES * 1000) / 30 / 10) * 10);
    expect(new Set(delays)).toEqual(new Set(FRAMES >= 3 ? [30, 40] : delays));
  });

  it('keeps the transparent pixels of a film with alpha', async () => {
    const gif = new GifScenes({ width: W, height: H, delay: 100 });
    for (let k = 0; k < 3; k++) { const f = frame(k); for (let p = 0; p < W * 10; p++) f[p * 4 + 3] = 0; gif.add(f); }
    const frames = await decode(gif.finish());
    expect(frames[2][3]).toBe(0);
    expect(frames[2][(50 * W + 10) * 4 + 3]).toBe(255);
  });
});
