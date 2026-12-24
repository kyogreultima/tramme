import { describe, expect, it } from 'vitest';
import { bitrateForBytes, DEFAULT_EXPORT_LEVEL, estimateBytes, EXPORT_LEVELS, exportSizeOf, videoBitrate } from '../src/index.ts';

describe('the qualities of an export (plan D3)', () => {
  it('are 4, 8, 14 and 26 Mb/s for 1080p at 30 fps, the highest by default as before', () => {
    expect(EXPORT_LEVELS.map((l) => videoBitrate(l, 1920, 1080, 30) / 1e6)).toEqual([4, 8, 14, 26]);
    expect(DEFAULT_EXPORT_LEVEL).toBe('max');
  });

  it('follow the pixels to the power 0.75 and the square root of the rate', () => {
    expect(videoBitrate('normal', 3840, 2160, 30) / videoBitrate('normal', 1920, 1080, 30)).toBeCloseTo(4 ** 0.75, 3);
    expect(videoBitrate('normal', 1920, 1080, 60) / videoBitrate('normal', 1920, 1080, 30)).toBeCloseTo(Math.SQRT2, 3);
    expect(videoBitrate('normal', 1920, 1080, 30, 'av1')).toBeLessThan(videoBitrate('normal', 1920, 1080, 30));
  });

  it('estimate a weight, and a bitrate for a weight not to pass', () => {
    // 10.5 s at 26 Mb/s with a 192 kb/s sound: about 34.4 MB
    expect(estimateBytes(10.5, 26e6, 192e3) / 1e6).toBeCloseTo(34.7, 0);
    const bps = bitrateForBytes(25e6, 60, 128e3);
    expect(estimateBytes(60, bps, 128e3)).toBeLessThanOrEqual(25e6);
    expect(estimateBytes(60, bps, 128e3)).toBeGreaterThan(24.9e6);
  });
});

describe('the size of an export', () => {
  it('puts the short side at the size named, a portrait film too, or scales by a percentage', () => {
    expect(exportSizeOf(1920, 1080, '720p')).toEqual({ width: 1280, height: 720, scale: 2 / 3 });
    expect(exportSizeOf(1080, 1920, '720p')).toMatchObject({ width: 720, height: 1280 });
    expect(exportSizeOf(1920, 1080, '4K')).toMatchObject({ width: 3840, height: 2160, scale: 2 });
    expect(exportSizeOf(1920, 1080, '50%')).toEqual({ width: 960, height: 540, scale: 0.5 });
    expect(exportSizeOf(1000, 750, '480p')).toEqual({ width: 640, height: 480, scale: 0.64 });
    expect(exportSizeOf(1920, 1080, 'big')).toBeNull();
  });
});
