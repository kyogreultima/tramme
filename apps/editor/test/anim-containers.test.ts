// The containers of the animated pictures (plan D9): an APNG whose chunks a reader accepts (counts,
// sequence numbers, CRCs), an animated WebP that libwebp reads back frame by frame with its loop and
// delay, and the description of a sprite sheet.
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { animatedWebp, apng, spriteSheetJson } from '../src/anim/containers.ts';

const W = 24, H = 16;
/** a frame: transparent, with an opaque square at x */
const raw = (x: number) => { const b = Buffer.alloc(W * H * 4); for (let y = 4; y < 12; y++) for (let i = x; i < x + 8; i++) b.set([255, 128, 0, 255], (y * W + i) * 4); return b; };
const frames = (kind: 'png' | 'webp') => Promise.all([0, 8, 16].map(async (x) => new Uint8Array(await sharp(raw(x), { raw: { width: W, height: H, channels: 4 } })[kind](kind === 'webp' ? { lossless: true } : {}).toBuffer())));

const crc32 = (b: Uint8Array) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };

describe('animated containers', () => {
  it('writes an APNG: one acTL, a fcTL before each frame, fdAT after the first, every CRC right', async () => {
    const png = apng(await frames('png'), 100, 2), v = new DataView(png.buffer);
    expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const chunks: { type: string; data: Uint8Array }[] = [];
    for (let at = 8; at < png.length;) {
      const n = v.getUint32(at), type = String.fromCharCode(...png.subarray(at + 4, at + 8)), data = png.subarray(at + 8, at + 8 + n);
      expect(v.getUint32(at + 8 + n), `${type} CRC`).toBe(crc32(png.subarray(at + 4, at + 8 + n)));
      chunks.push({ type, data }); at += 12 + n;
    }
    const types = chunks.map((c) => c.type);
    expect(types[0]).toBe('IHDR');
    expect(types.indexOf('acTL')).toBeLessThan(types.indexOf('IDAT'));
    const actl = new DataView(chunks.find((c) => c.type === 'acTL')!.data.slice().buffer);
    expect([actl.getUint32(0), actl.getUint32(4)]).toEqual([3, 2]);
    expect(types.filter((t) => t === 'fcTL')).toHaveLength(3);
    expect(types.filter((t) => t === 'fdAT').length).toBeGreaterThanOrEqual(2);
    expect(types.at(-1)).toBe('IEND');
    // sequence numbers run 0, 1, 2… over fcTL and fdAT; each frame 100 ms, whole, replacing the one before
    const seq = chunks.filter((c) => c.type === 'fcTL' || c.type === 'fdAT').map((c) => new DataView(c.data.slice().buffer).getUint32(0));
    expect(seq).toEqual(seq.map((_, i) => i));
    const fctl = new DataView(chunks.find((c) => c.type === 'fcTL')!.data.slice().buffer);
    expect([fctl.getUint32(4), fctl.getUint32(8), fctl.getUint16(20) / fctl.getUint16(22) * 1000]).toEqual([W, H, 100]);
  });

  it('writes an animated WebP that libwebp reads back: frames, loop, delay and transparency', async () => {
    const webp = animatedWebp(await frames('webp'), W, H, 100, 3);
    const img = sharp(Buffer.from(webp), { pages: -1 });
    const meta = await img.metadata();
    expect(meta).toMatchObject({ format: 'webp', pages: 3, loop: 3, width: W, pageHeight: H, hasAlpha: true });
    expect(meta.delay).toEqual([100, 100, 100]);
    const pixels = await img.raw().toBuffer();
    // frame 2: the square at x 16, the corner clear
    const at = (f: number, x: number, y: number) => pixels[((f * H + y) * W + x) * 4 + 3];
    expect([at(2, 20, 8), at(2, 2, 8), at(0, 2, 8)]).toEqual([255, 0, 255]);
  });

  it('describes a sprite sheet row by row, with each frame’s time', () => {
    const json = spriteSheetJson('s', 5, 3, 10, 6, 40, { width: 30, height: 12 });
    expect(json.frames.s_0004.frame).toEqual({ x: 10, y: 6, w: 10, h: 6 });
    expect(json.frames.s_0000.duration).toBe(40);
    expect(json.meta).toMatchObject({ image: 's.png', size: { w: 30, h: 12 } });
  });
});
