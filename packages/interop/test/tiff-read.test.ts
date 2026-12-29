import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { readTiff } from '../src/tiff-read.ts';

/** a 37×23 picture whose every pixel differs: red across, green down, blue mixed, alpha on a diagonal */
const W = 37, H = 23;
const source = Buffer.alloc(W * H * 4);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = (y * W + x) * 4; source[o] = x * 7; source[o + 1] = y * 11; source[o + 2] = (x * y) & 255; source[o + 3] = 255 - ((x + y) * 4); }

describe('reading a TIFF (plan N1.4)', () => {
  for (const compression of ['none', 'lzw', 'deflate', 'packbits'] as const) {
    for (const predictor of ['none', 'horizontal'] as const) {
      if (compression === 'none' && predictor === 'horizontal') continue;
      if (compression === 'packbits' && predictor === 'horizontal') continue;
      it(`reads RGBA packed as ${compression}, predictor ${predictor}`, async () => {
        const tiff = await sharp(source, { raw: { width: W, height: H, channels: 4 } }).tiff({ compression, predictor }).toBuffer();
        const p = readTiff(new Uint8Array(tiff));
        expect([p.width, p.height]).toEqual([W, H]);
        expect(Buffer.from(p.rgba)).toEqual(source);
      });
    }
  }

  it('reads grey and RGB without alpha', async () => {
    const rgb = await sharp(source, { raw: { width: W, height: H, channels: 4 } }).removeAlpha().tiff({ compression: 'lzw' }).toBuffer();
    const p = readTiff(new Uint8Array(rgb));
    expect([p.rgba[4 * 5], p.rgba[4 * 5 + 1], p.rgba[4 * 5 + 3]]).toEqual([35, 0, 255]);
    const grey = await sharp(source, { raw: { width: W, height: H, channels: 4 } }).removeAlpha().greyscale().tiff({ compression: 'deflate' }).toBuffer();
    const g = readTiff(new Uint8Array(grey));
    expect(g.rgba[0]).toBe(g.rgba[1]);
    expect(g.rgba[3]).toBe(255);
  });

  it('refuses what it does not read, by name', async () => {
    const tiled = await sharp(source, { raw: { width: W, height: H, channels: 4 } }).tiff({ tile: true, tileWidth: 16, tileHeight: 16 }).toBuffer();
    expect(() => readTiff(new Uint8Array(tiled))).toThrow(/tiled/);
    expect(() => readTiff(new Uint8Array([1, 2, 3, 4]))).toThrow(/not a TIFF/);
  });
});
