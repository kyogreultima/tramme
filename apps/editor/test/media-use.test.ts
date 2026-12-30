// plan N14: where a medium is used, what nothing uses, and which files changed elsewhere.
import { describe, expect, it } from 'vitest';
import type { TrammeDoc } from '@tramme/core';
import { assetUses, changedMedia, gatherPlan, unusedMedia } from '../src/media-use.ts';

const doc = (): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 'm' }, tokens: {}, root: 'main',
  assets: {
    shot: { type: 'video', src: 'assets/shot.mp4', proxy: 'shot-light' },
    'shot-light': { type: 'video', src: 'assets/shot-light.mp4' },
    old: { type: 'video', src: 'assets/old.mp4', proxy: 'old-light' },
    'old-light': { type: 'video', src: 'assets/old-light.mp4' },
    'transcription-old': { type: 'json', src: 'assets/old.transcript.json' },
    logo: { type: 'image', src: 'assets/logo.png' },
    mask: { type: 'image', src: 'assets/mask.png' },
    spare: { type: 'audio', src: 'assets/spare.wav' },
    board: { type: 'image', src: 'assets/board.png', reference: true },
  },
  compositions: {
    main: { name: 'main', width: 100, height: 100, fps: 25, duration: 5, background: null, order: ['v', 'l', 't'], layers: {
      v: { type: 'video', name: 'Interview', transform: {}, props: { video: 'shot' }, effects: [{ id: 'm', type: 'fx.matte', props: { source: 'mask' } }] },
      l: { type: 'shape.rect', transform: {}, props: { opacity: { expr: "asset('logo') ? 1 : 0" } } },
      t: { type: 'text', transform: {}, props: { text: 'old' } },
    } },
  },
} as unknown as TrammeDoc);

describe('media in use', () => {
  it('finds the layers that use a medium, by prop, effect or expression', () => {
    expect(assetUses(doc(), 'shot').map((u) => u.name)).toEqual(['Interview']);
    expect(assetUses(doc(), 'mask').map((u) => u.layerId)).toEqual(['v']);
    expect(assetUses(doc(), 'logo').map((u) => u.layerId)).toEqual(['l']);
  });

  it('gathers what nothing uses, with its lighter copy and transcription; a reference and a used light copy stay', () => {
    const d = doc();
    // the word 'old' in a text is no use of the asset named old... unless it is the whole string: a text of exactly the id counts, kept to be safe
    d.compositions.main.layers.t.props!.text = 'an old film';
    expect(unusedMedia(d).sort()).toEqual(['old', 'old-light', 'spare', 'transcription-old']);
    const plan = gatherPlan(d, unusedMedia(d), [{ path: 'assets/old.mp4', size: 3e8 }, { path: 'assets/old-light.mp4', size: 2e7 }, { path: 'assets/spare.wav', size: 1e6 }, { path: 'assets/shot.mp4', size: 9e8 }]);
    expect(plan.paths.sort()).toEqual(['assets/old-light.mp4', 'assets/old.mp4', 'assets/old.transcript.json', 'assets/spare.wav']);
    expect(plan.bytes).toBe(3e8 + 2e7 + 1e6);
  });

  it('tells which media changed elsewhere since last seen', () => {
    const seen = new Map<string, string>();
    expect(changedMedia(doc(), seen, [{ path: 'assets/shot.mp4', etag: 'a' }, { path: 'assets/logo.png', etag: 'b' }])).toEqual([]);
    expect(changedMedia(doc(), seen, [{ path: 'assets/shot.mp4', etag: 'a2' }, { path: 'assets/logo.png', etag: 'b' }])).toEqual(['shot']);
  });
});
