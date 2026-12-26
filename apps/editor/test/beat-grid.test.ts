// The music's beats in the timeline (plan L7): in the composition's time where a layer plays the file, one in 1, 2 or
// 4, and the chosen clips put on the nearest beat.

import { describe, expect, it } from 'vitest';
import { applyOps, type TrammeDoc } from '@tramme/core';
import { editorRegistry } from '../src/vocabulary.ts';
import { compBeats, everyNth, musicBed, nearestBeat, onBeatsOps } from '../src/beat-grid.ts';

const analysis = { kind: 'audio-analysis', source: 'song', duration: 8, tempo: 120, beats: [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4], downbeats: [1, 3], onsets: [], sections: [], rms: [], low: [], mid: [], high: [], rate: 50 };
const doc = (): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 'b' }, root: 'm', tokens: {},
  assets: { song: { type: 'audio', src: 'song.wav' }, 'analysis-song': { type: 'json', src: 'a.json' } },
  compositions: { m: { name: 'M', width: 100, height: 100, fps: 10, duration: 10, order: ['music', 'a', 'b'], layers: {
    music: { type: 'audio', in: 1, props: { audio: 'song' } },
    a: { type: 'shape.rect', in: 2.2, out: 4, transform: { opacity: { $k: [{ t: 2.2, v: 0 }, { t: 3, v: 1 }] } }, props: {} },
    b: { type: 'shape.rect', in: 4.4, out: 6, props: {} },
  } } },
} as unknown as TrammeDoc);
const data = (id: string) => (id === 'analysis-song' ? analysis : undefined);

describe('beat grid (plan L7)', () => {
  it('reads the beats in the composition, where the layer plays the file', () => {
    expect(compBeats(doc(), 'm', editorRegistry(), data)).toEqual([1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5]);
    expect(compBeats(doc(), 'm', editorRegistry(), () => undefined)).toEqual([]);
    expect(musicBed(doc(), 'm', data)?.id).toBe('music');
  });
  it('keeps one beat in 2 or 4, from the first bar', () => {
    expect(everyNth(analysis.beats, analysis.downbeats, 2)).toEqual([1, 2, 3, 4]);
    expect(everyNth(analysis.beats, analysis.downbeats, 4)).toEqual([1, 3]);
    expect(compBeats(doc(), 'm', editorRegistry(), data, 4)).toEqual([2, 4]);
  });
  it('puts each chosen clip on the beat nearest its start, its keys with it', () => {
    const beats = compBeats(doc(), 'm', editorRegistry(), data);
    expect(nearestBeat(2.2, beats)).toBe(2);
    expect(nearestBeat(9, beats, 0.5)).toBeNull();
    const d = applyOps(doc(), onBeatsOps(doc(), 'm', ['a', 'b'], beats)).doc, l = d.compositions.m.layers;
    expect([l.a.in, l.a.out, l.b.in, l.b.out]).toEqual([2, 3.8, 4.5, 6.1]);
    expect((l.a.transform!.opacity as { $k: { t: number }[] }).$k.map((k) => k.t)).toEqual([2, 2.8]);
  });
});
