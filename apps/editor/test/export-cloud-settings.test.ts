// The online render asked for with the export panel's settings (plan D20), what it does not take
// named, and a film long for this device said.
import { beforeEach, describe, expect, it } from 'vitest';
import { cloudRequestOf, DEFAULT_EXPORT_SETTINGS, type ExportSettings } from '../src/export-settings.ts';
import { DEFAULT_MS_PER_MEGAPIXEL, exportPace, heavyHere, recordExportPace } from '../src/export-pace.ts';

const s = (over: Partial<ExportSettings>): ExportSettings => ({ ...DEFAULT_EXPORT_SETTINGS, ...over });

describe('the online render from the panel', () => {
  it('carries the format, quality, size, rate, part and transparency', () => {
    const ask = cloudRequestOf('webm', s({ level: 'normal', size: '720p', fps: 24, transparent: true }), { range: [1, 3], samples: 'fast' });
    expect(ask).toEqual({ settings: { format: 'webm', level: 'normal', size: '720p', fps: 24, from: 1, to: 3, transparent: true }, render: 'fast', unsupported: [] });
  });

  it('names what it does not take', () => {
    expect(cloudRequestOf('svg', s({})).unsupported).toEqual(['format']);
    expect(cloudRequestOf('svg', s({})).settings.format).toBe('mp4');
    expect(cloudRequestOf('mp4', s({ transparent: true, codec: 'hevc', rateBy: 'weight', maxMb: 8, subtitles: 'separate' }), { depth: 10, samples: '8' }).unsupported)
      .toEqual(['transparent', 'codec', 'rate', 'depth', 'subtitles', 'blur']);
    expect(cloudRequestOf('gif', s({ gifDither: 'bayer' })).unsupported).toEqual(['gif']);
  });
});

describe('a film long for this device', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } };
  });

  it('is said from the pace measured here, the default before', () => {
    expect(exportPace()).toBe(DEFAULT_MS_PER_MEGAPIXEL);
    // a 10 s film of 1080p at 30 fps: about 75 s at the default pace, not long
    expect(heavyHere(1920, 1080, 300)).toBeNull();
    // 20 minutes of 1080p: long
    expect(heavyHere(1920, 1080, 36_000)?.why).toBe('long');
    // a slower device measured: 300 frames of 1080p in 600 s
    recordExportPace(1920, 1080, 300, 600);
    expect(exportPace()).toBeCloseTo(964.5, 0);
    expect(heavyHere(1920, 1080, 300)?.why).toBe('long');
  });

  it('says when a frame may be more than the memory holds', () => {
    expect(heavyHere(3840, 2160, 30, 1, { memoryGb: 2 })?.why).toBe('memory');
    expect(heavyHere(3840, 2160, 30, 1, { memoryGb: 8 })).toBeNull();
  });
});
