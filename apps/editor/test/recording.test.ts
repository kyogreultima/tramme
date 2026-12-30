// plan N11: a recording laid on the timeline: the screen filling the frame, the camera in a corner over it, each on
// its own track, in step by when each recorder began.
import { describe, expect, it } from 'vitest';
import { applyOps, validate, type Layer, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import { cornerOf, recordingOps, type Recorded } from '../src/recording.ts';
import { editorRegistry } from '../src/vocabulary.ts';

const video = (asset: string, size: [number, number]): Layer => ({ type: 'video', name: asset, props: { video: asset, size, fit: 'contain' }, transform: { position: [960, 540] } });
const rec = (asset: string, started: number, duration: number, size: [number, number] = [1920, 1080]): Recorded => ({ asset, layer: video(asset, size), duration, started });

function sequence(): TrammeDoc {
  const doc = newProject({ name: 'R', width: 1920, height: 1080, fps: 30, duration: 5 }).doc;
  doc.assets.scr = { type: 'video', src: 'assets/screen.webm' } as never;
  doc.assets.cam = { type: 'video', src: 'assets/camera.webm' } as never;
  doc.compositions.main.kind = 'sequence';
  doc.compositions.main.tracks = [{ id: 'V1', kind: 'video' }, { id: 'A1', kind: 'audio' }];
  return doc;
}

describe('a recording laid on the timeline', () => {
  it('puts the camera in a corner, a quarter of the width, its proportions kept', () => {
    const p = cornerOf({ width: 1920, height: 1080 }, [1280, 720]);
    expect(p.scale[0]).toBeCloseTo(0.39, 2);
    expect(p.position[0] + (1280 * p.scale[0]) / 2).toBeLessThan(1920);
    expect(p.position[1] + (720 * p.scale[1]) / 2).toBeLessThan(1080);
  });

  it('lays the screen and the camera in step on two video tracks, a track made for the second', () => {
    const doc = sequence();
    // the camera's recorder began 120 ms after the screen's
    const { ops, ids } = recordingOps(doc, 'main', 2, rec('scr', 1000, 8), rec('cam', 1120, 7.9, [1280, 720]));
    const out = applyOps(doc, ops).doc, c = out.compositions.main;
    expect(validate(out, editorRegistry())).toEqual([]);
    expect(c.tracks!.filter((x) => x.kind === 'video')).toHaveLength(2);
    const [scr, cam] = ids.map((id) => c.layers[id]);
    expect(scr).toMatchObject({ in: 2, out: 10, track: 'V1', props: { video: 'scr' } });
    expect(cam).toMatchObject({ in: 2.12, track: c.tracks!.filter((x) => x.kind === 'video')[1].id, props: { video: 'cam' } });
    expect(cam.out).toBeCloseTo(10.02, 3);
    expect((cam.transform!.scale as number[])[0]).toBeCloseTo(0.39, 2);
    expect(c.order.indexOf(ids[1])).toBeGreaterThan(c.order.indexOf(ids[0]));
    expect(c.duration).toBeCloseTo(10.02, 3);
  });

  it('lays one recording alone, filling the frame', () => {
    const doc = sequence(), { ops, ids } = recordingOps(doc, 'main', 0, rec('scr', 0, 3), null), c = applyOps(doc, ops).doc.compositions.main;
    expect(ids).toHaveLength(1);
    expect(c.layers[ids[0]]).toMatchObject({ in: 0, out: 3, track: 'V1', transform: { position: [960, 540] } });
    expect(c.tracks).toHaveLength(2);
  });
});
