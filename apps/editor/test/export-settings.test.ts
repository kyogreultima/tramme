import { describe, expect, it, vi } from 'vitest';
import { estimateBytes, videoBitrate, type Composition } from '@tramme/core';
import { DEFAULT_EXPORT_SETTINGS, keepsAlpha, transparentDoc, estimateOf, exportOptionsOf, loadExportSettings, saveExportSettings } from '../src/export-settings.ts';

const comp = { name: 'Film', width: 1920, height: 1080, fps: 30, duration: 10, background: null, layers: {}, order: [] } as Composition;

describe('the export settings', () => {
  it('a weight not to pass lowers the bitrate, never raises it (a platform\'s 4 GB is no aim)', () => {
    const big = exportOptionsOf({ ...DEFAULT_EXPORT_SETTINGS, rateBy: 'weight', maxMb: 4000 }, comp, null, 'mp4');
    expect(estimateOf('mp4', big, 30, 10, false)).toBe(estimateBytes(10, videoBitrate('max', 1920, 1080, 30)));
    const small = exportOptionsOf({ ...DEFAULT_EXPORT_SETTINGS, rateBy: 'weight', maxMb: 8 }, comp, null, 'mp4');
    expect(estimateOf('mp4', small, 30, 10, true)!).toBeLessThanOrEqual(8e6);
  });

  it('a size, ×2 for a picture, and a GIF\'s own weight', () => {
    expect(exportOptionsOf({ ...DEFAULT_EXPORT_SETTINGS, size: '720p' }, comp, null, 'mp4')).toMatchObject({ width: 1280, height: 720 });
    expect(exportOptionsOf({ ...DEFAULT_EXPORT_SETTINGS, imageScale: 2 }, comp, null, 'image')).toMatchObject({ width: 3840, scale: 2 });
    expect(exportOptionsOf({ ...DEFAULT_EXPORT_SETTINGS, gifMaxMb: 5, maxMb: 50, rateBy: 'weight' }, comp, null, 'gif').maxBytes).toBe(5e6);
  });

  it('keeps a thumbnail in JPEG or PNG under 2 MB (plan S14.4)', () => {
    const cover = { ...comp, width: 1280, height: 720, cover: 'film' } as Composition;
    expect(exportOptionsOf({ ...DEFAULT_EXPORT_SETTINGS, imageType: 'webp' }, cover, null, 'image').image).toEqual({ type: 'png', quality: undefined, sheet: undefined, maxBytes: 2e6, leastWidth: 640 });
    expect(exportOptionsOf({ ...DEFAULT_EXPORT_SETTINGS, imageType: 'jpeg', imageQuality: 0.9 }, cover, null, 'image').image).toMatchObject({ type: 'jpeg', maxBytes: 2e6 });
    // a film's picture, or a cover's contact sheet: no weight
    expect(exportOptionsOf({ ...DEFAULT_EXPORT_SETTINGS, imageType: 'webp' }, comp, null, 'image').image).toEqual({ type: 'webp', quality: undefined, sheet: undefined });
    expect(exportOptionsOf({ ...DEFAULT_EXPORT_SETTINGS, sheet: 9 }, cover, null, 'image').image.maxBytes).toBeUndefined();
  });

  it('are kept for each project, the unreadable left out', () => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) });
    saveExportSettings('p1', { ...DEFAULT_EXPORT_SETTINGS, level: 'light', size: '480p', soundBits: 24 });
    expect(loadExportSettings('p1')).toMatchObject({ level: 'light', size: '480p', soundBits: 24 });
    expect(loadExportSettings('p2')).toEqual(DEFAULT_EXPORT_SETTINGS);
    localStorage.setItem('tramme.export.p3', JSON.stringify({ level: 'huge', size: '9000p', fps: -1 }));
    expect(loadExportSettings('p3')).toMatchObject({ level: 'max', size: 'own', fps: undefined });
    // an animated picture's kind, quality and loop (plan D9)
    saveExportSettings('p4', { ...DEFAULT_EXPORT_SETTINGS, animatedType: 'avif', animatedQuality: 0.7, animatedLoop: 2 });
    expect(exportOptionsOf(loadExportSettings('p4'), comp, null, 'animated').animated).toEqual({ type: 'avif', quality: 0.7, loop: 2 });
    localStorage.setItem('tramme.export.p5', JSON.stringify({ animatedType: 'hevc', animatedQuality: 4 }));
    expect(exportOptionsOf(loadExportSettings('p5'), comp, null, 'animated').animated).toEqual({ type: 'webp', quality: undefined, loop: undefined });
  });

  it('keeps transparency only in the formats that hold it, and leaves the background out of a copy (plan D15)', () => {
    expect(['webm', 'png', 'gif', 'animated', 'mp4'].map((f) => keepsAlpha(f as never, {}))).toEqual([true, true, true, true, false]);
    expect([keepsAlpha('image', {}), keepsAlpha('image', { imageType: 'jpeg' }), keepsAlpha('webm', {}, 10)]).toEqual([true, false, false]);
    const doc = { compositions: { main: { background: '#123456', name: 'x' }, other: { background: '#fff' } } };
    const out = transparentDoc(doc, 'main');
    expect(out.compositions.main).toEqual({ background: null, name: 'x' });
    expect(out.compositions.other.background).toBe('#fff');
    expect(doc.compositions.main.background).toBe('#123456');
  });
});
