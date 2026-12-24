import { describe, expect, it } from 'vitest';
import { applyOps, type Composition, type TrammeDoc } from '@tramme/core';
import { exportTargetOf, fixOps, presetIssues, PUBLISH_PRESETS, reframeOps, type PublishPreset } from '../src/publish.ts';

const comp = (over: Partial<Composition> = {}): Composition => ({ name: 'Film', width: 1920, height: 1080, fps: 30, duration: 30, background: null, layers: {}, order: [], ...over });
const preset = (id: string) => PUBLISH_PRESETS.find((p) => p.id === id) as PublishPreset;
const codes = (c: Composition, id: string) => presetIssues(c, preset(id)).map((i) => i.code);
const doc = (c: Composition) => ({ schema: 'tramme/1', meta: { title: 't' }, tokens: {}, assets: {}, root: 'main', compositions: { main: c } }) as TrammeDoc;

describe('the presets of a publication', () => {
  it('start with a vertical short, a square, a landscape film, a 4K master and a GIF, then the platforms of one data file, each with its source (plan D8)', () => {
    expect(PUBLISH_PRESETS.slice(0, 5).map((p) => p.id)).toEqual(['short', 'square', 'landscape', 'master', 'gif']);
    expect(PUBLISH_PRESETS.map((p) => p.id)).toEqual(expect.arrayContaining(['youtube-shorts', 'tiktok', 'reels', 'story', 'instagram-portrait', 'facebook', 'linkedin', 'x', 'whatsapp', 'discord', 'email', 'web-loop', 'banner']));
    expect(new Set(PUBLISH_PRESETS.map((p) => p.id)).size).toBe(PUBLISH_PRESETS.length);
    for (const p of PUBLISH_PRESETS) { expect(p.source.url).toMatch(/^https:\/\//); expect(p.source.checked).toMatch(/^\d{4}-\d{2}-\d{2}$/); }
    // a message's weight is aimed at by the export; a website's loop has no sound
    expect(exportTargetOf(comp({ width: 1280, height: 720 }), preset('whatsapp'))).toMatchObject({ width: 1280, height: 720, maxBytes: 15.5e6 });
    expect(exportTargetOf(comp(), preset('web-loop'))).toMatchObject({ mute: true, format: 'mp4' });
    expect(preset('short')).toMatchObject({ width: 1080, height: 1920, format: 'mp4', maxSeconds: 60 });
  });
});

describe('what stands between a film and a preset', () => {
  it('nothing, for a landscape film at the landscape preset', () => {
    expect(codes(comp({ sound: { loudness: -14 } }), 'landscape')).toEqual([]);
  });

  it('flags a 90 s film for a 60 s preset, the film cut to the limit as the fix', () => {
    const issues = presetIssues(comp({ width: 1080, height: 1920, duration: 90, sound: { loudness: -14 } }), preset('short'));
    expect(issues).toEqual([{ code: 'long', fix: 'trim', params: { seconds: 90, max: 60 } }]);
    const c = applyOps(doc(comp({ duration: 90 })), fixOps(comp({ duration: 90 }), 'main', preset('short'), 'trim')).doc.compositions.main;
    expect(c.duration).toBe(60);
  });

  it('reports an aspect mismatch, a version of the place\'s proportions as the fix', () => {
    const issues = presetIssues(comp({ sound: { loudness: -14 } }), preset('short'));
    expect(issues.find((i) => i.code === 'aspect')).toEqual({ code: 'aspect', fix: 'reframe', params: { from: '16:9', to: '9:16' } });
    expect(exportTargetOf(comp(), preset('short'))).toBeNull();
  });

  it('leaves the size and the rate to the export: a 720p film at 24 fps is rendered at 1080p and 30 fps, the composition unchanged (plan D1)', () => {
    const c = comp({ width: 1280, height: 720, fps: 24, sound: { loudness: -14 } });
    expect(presetIssues(c, preset('landscape'))).toEqual([]);
    expect(exportTargetOf(c, preset('landscape'))).toEqual({ scale: 1.5, fps: 30, width: 1920, height: 1080, format: 'mp4' });
    expect(exportTargetOf(comp(), preset('master'))).toEqual({ scale: 2, fps: 30, width: 3840, height: 2160, format: 'mp4' });
    expect(exportTargetOf(comp(), preset('gif'))).toEqual({ scale: 1 / 3, fps: 15, width: 640, height: 360, format: 'gif' });
  });

  it('makes a version of other proportions as a new composition holding the film, which stays as it was', () => {
    const before = doc(comp({ width: 1080, height: 1920, background: '#223344' }));
    for (const mode of ['fill', 'blur', 'plate', 'gradient'] as const) {
      const r = reframeOps(before, 'main', { width: 1920, height: 1080 }, mode, 'Film');
      const after = applyOps(before, r.ops).doc;
      expect(after.compositions.main).toEqual(before.compositions.main);
      const v = after.compositions[r.compId];
      expect([v.width, v.height, v.duration, v.fps]).toEqual([1920, 1080, 30, 30]);
      expect(v.layers.film).toMatchObject({ type: 'comp', props: { comp: 'main' }, transform: { position: [960, 540] } });
      const k = (v.layers.film.transform!.scale as number[])[0];
      expect(k).toBeCloseTo(mode === 'fill' ? 1920 / 1080 : 1080 / 1920, 3);
      expect(!!v.layers.ground).toBe(mode === 'blur' || mode === 'gradient');
      if (mode === 'gradient') expect(v.layers.ground).toMatchObject({ type: 'shape.rect', props: { size: [1920, 1080], fill: { type: 'linear' } } });
      if (mode === 'blur') expect(v.layers.ground.props).toMatchObject({ comp: 'main', muted: true });
      expect(v.background).toBe(mode === 'plate' ? '#223344' : '#000000');
    }
  });

  it('reports a loudness other than the preset\'s, the target set as the fix', () => {
    const c = comp({ sound: { loudness: -23 } }), issues = presetIssues(c, preset('landscape'));
    expect(issues).toEqual([{ code: 'loudness', fix: 'loudness', params: { from: -23, to: -14 } }]);
    expect(applyOps(doc(c), fixOps(c, 'main', preset('landscape'), 'loudness')).doc.compositions.main.sound!.loudness).toBe(-14);
    expect(codes(comp(), 'landscape')).toContain('loudness');
  });

  it('all the fixes at once make a film that meets the preset', () => {
    let c = comp({ width: 1080, height: 1080, duration: 90 });
    for (const issue of presetIssues(c, preset('square'))) if ((issue.fix === 'trim' || issue.fix === 'loudness')) c = applyOps(doc(c), fixOps(c, 'main', preset('square'), issue.fix)).doc.compositions.main;
    expect(presetIssues(c, preset('square'))).toEqual([]);
  });
});
