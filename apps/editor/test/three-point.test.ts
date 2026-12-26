// Three-point editing and a clip replaced (plan L17.2).

import { describe, expect, it } from 'vitest';
import { applyOps, type TrammeDoc } from '@tramme/core';
import { replaceClipOps, threePoint, timelineMarks } from '../src/three-point.ts';

describe('three-point editing (plan L17.2)', () => {
  it('source in and out, at the playhead', () => {
    expect(threePoint({ srcIn: 2, srcOut: 5, playhead: 10 })).toEqual({ from: 2, to: 5, at: 10 });
  });
  it('source in and out, ending on the timeline out (backtimed)', () => {
    expect(threePoint({ srcIn: 2, srcOut: 5, tlOut: 12, playhead: 0 })).toEqual({ from: 2, to: 5, at: 9 });
  });
  it('source in and the timeline in and out: the source out follows', () => {
    expect(threePoint({ srcIn: 1, srcOut: null, tlIn: 4, tlOut: 7, playhead: 0, length: 60 })).toEqual({ from: 1, to: 4, at: 4 });
  });
  it('source out and the timeline in and out: the source in follows', () => {
    expect(threePoint({ srcIn: null, srcOut: 10, tlIn: 4, tlOut: 7, playhead: 0 })).toEqual({ from: 7, to: 10, at: 4 });
  });
  it('four marks: the source part is cut to the timeline span', () => {
    expect(threePoint({ srcIn: 1, srcOut: 9, tlIn: 4, tlOut: 6, playhead: 0 })).toEqual({ from: 1, to: 3, at: 4 });
  });
  it('a source in alone runs to the end of the file; nothing to place gives nothing', () => {
    expect(threePoint({ srcIn: 3, srcOut: null, playhead: 1, length: 8 })).toEqual({ from: 3, to: 8, at: 1 });
    expect(threePoint({ srcIn: 3, srcOut: null, playhead: 1 })).toBeNull();
    expect(threePoint({ srcIn: null, srcOut: null, playhead: 1 })).toBeNull();
    expect(threePoint({ srcIn: 5, srcOut: 2, playhead: 1 })).toBeNull();
    // backtimed before the start of the film
    expect(threePoint({ srcIn: 0, srcOut: 5, tlOut: 2, playhead: 0 })).toBeNull();
  });
  it('reads the timeline marks', () => {
    expect(timelineMarks({ markers: [{ id: 'i', t: 2, kind: 'in' }, { id: 'o', t: 6, kind: 'out' }] } as never)).toEqual({ tlIn: 2, tlOut: 6 });
    expect(timelineMarks({} as never)).toEqual({});
  });
});

describe('a clip replaced (plan L17.2)', () => {
  const doc = (): TrammeDoc => ({
    schema: 'tramme/1', meta: { title: 'r' }, root: 'm', tokens: {}, assets: { v: { type: 'video', src: 'v.mp4' }, w: { type: 'video', src: 'w.mp4' }, s: { type: 'audio', src: 's.wav' } },
    compositions: { m: { name: 'M', width: 100, height: 100, fps: 10, duration: 20, tracks: [{ id: 'v1', kind: 'video' }, { id: 'a1', kind: 'audio' }], order: ['clip', 'snd'], layers: {
      clip: { type: 'video', track: 'v1', link: 'k', in: 2, out: 6, props: { video: 'v', start: 1 }, effects: [{ id: 'e', type: 'blur', props: {} }] },
      snd: { type: 'audio', track: 'a1', link: 'k', in: 2, out: 6, props: { audio: 'v', start: 1 } },
    } } },
  } as unknown as TrammeDoc);
  it('plays the new media from the in mark, its place, length and effects kept, its sound following', () => {
    const d = applyOps(doc(), replaceClipOps(doc(), 'm', 'clip', 'w', 10, null)).doc, L = d.compositions.m.layers;
    expect([L.clip.props!.video, L.clip.props!.start, L.clip.in, L.clip.out, L.clip.effects?.length]).toEqual(['w', 10, 2, 6, 1]);
    expect([L.snd.props!.audio, L.snd.props!.start]).toEqual(['w', 10]);
  });
  it('ends on the out mark when only that is set', () => {
    const d = applyOps(doc(), replaceClipOps(doc(), 'm', 'clip', 'w', null, 9)).doc;
    expect(d.compositions.m.layers.clip.props!.start).toBe(5);
  });
  it('takes nothing of another kind', () => {
    expect(replaceClipOps(doc(), 'm', 'clip', 's', 0, null)).toEqual([]);
  });
});
