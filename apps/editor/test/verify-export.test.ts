// The measures of the check after an export (plan D10): the frames compared, the likeness of two
// pictures and their brightness.
import { describe, expect, it } from 'vitest';
import { brightness, MIN_PSNR, psnr, sampledFrames } from '../src/verify-export.ts';

const picture = (n: number, f: (i: number) => number) => { const a = new Uint8ClampedArray(n * 4); for (let i = 0; i < n; i++) { a[i * 4] = a[i * 4 + 1] = a[i * 4 + 2] = f(i); a[i * 4 + 3] = 255; } return a; };

describe('the check after an export', () => {
  it('compares the first frame, the last and up to 30 in all', () => {
    expect(sampledFrames(5)).toEqual([0, 1, 2, 3, 4]);
    const many = sampledFrames(1800);
    expect(many).toHaveLength(30);
    expect([many[0], many.at(-1)]).toEqual([0, 1799]);
  });

  it('measures likeness in dB: equal pictures, a slight noise passes, another picture does not', () => {
    const a = picture(400, (i) => (i * 7) % 256);
    expect(psnr(a, a)).toBe(Infinity);
    // an encoder's noise of ±3 levels: well above the threshold
    expect(psnr(a, picture(400, (i) => Math.min(255, ((i * 7) % 256) + (i % 2 ? 3 : -3))))).toBeGreaterThan(MIN_PSNR + 10);
    expect(psnr(a, picture(400, (i) => 255 - ((i * 7) % 256)))).toBeLessThan(MIN_PSNR);
  });

  it('says how bright a picture is', () => {
    expect(brightness(picture(10, () => 0))).toBe(0);
    expect(brightness(picture(10, () => 200))).toBeCloseTo(200, 5);
  });
});
