// plan N6: « Hide the faces »: every face, or every one but one, masks held before and after the face is seen,
// and the check that says where a face found shows under no mask.
import { describe, expect, it } from 'vitest';
import { applyOps, type Subjects, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import { facesUncovered, faceMasks, hideFacesOps, HIDE_FACE_TOOLS } from '../src/face-hide.ts';
import { peopleTracks } from '../src/subject-follow.ts';
import { editorRegistry } from '../src/vocabulary.ts';

type B = Subjects['frames'][number]['boxes'][number];
const person = (x: number, w = 0.12, h = 0.5): B => ({ x, y: 0.2, w, h, label: 'person', score: 0.9 });
/** two people seen every half second over 4 s; the one on the right enters at 1 s */
const two: Subjects = { version: 1, kind: 'subjects', source: 'clip', width: 1920, height: 1080, frames: Array.from({ length: 9 }, (_, i) => ({ t: i * 0.5, boxes: [person(0.15 + i * 0.01), ...(i >= 2 ? [person(0.7)] : [])] })) };

function wide(): TrammeDoc {
  const d = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 6 }).doc;
  d.assets.clip = { type: 'video', src: 'clip.mp4' } as never;
  return applyOps(d, [
    { op: 'add', path: '/compositions/main/layers/v', value: { type: 'video', name: 'Street', in: 0, out: 4, link: 'snd', transform: { position: [960, 540] }, props: { video: 'clip', size: [1920, 1080], fit: 'cover', start: 0 } } },
    { op: 'add', path: '/compositions/main/order/-', value: 'v' },
  ]).doc;
}

const check = (doc: TrammeDoc, s: Subjects = two) => facesUncovered.run({ doc, compId: 'main', comp: doc.compositions.main, data: (id: string) => (id === 'subjects-clip' ? s : undefined) } as never) as ReturnType<typeof facesUncovered.run> & unknown[];

describe('hiding faces', () => {
  it('follows each person from look to look', () => {
    const tracks = peopleTracks(two, 0, 4);
    expect(tracks.map((tr) => tr.length)).toEqual([9, 7]);
  });

  it('hides every face, each mask held half a second before the face is first seen', () => {
    const d = wide(), { masks } = faceMasks(d, 'main', 'v', two);
    expect(masks.map((m) => m.id)).toEqual(['face-1', 'face-2']);
    const enter = masks[1].props.opacity!.$k;
    expect(enter[0]).toMatchObject({ t: 0, v: 0 });
    expect(enter[1]).toMatchObject({ t: 0.5, v: 1 });
  });

  it('lays a muted, pixelated copy over the clip, and the check finds every face covered', () => {
    const d = wide(), { ops, copy, hidden } = hideFacesOps(d, 'main', 'v', two), next = applyOps(d, ops).doc, c = next.compositions.main;
    expect(hidden).toBe(2);
    expect(c.order).toEqual(['v', copy]);
    expect(c.layers[copy]).toMatchObject({ props: { muted: true, video: 'clip' }, effects: [{ id: 'hide-faces', type: 'fx.pixelate' }] });
    expect(c.layers[copy].link).toBeUndefined();
    expect(check(next)).toEqual([]);
    // made again in place, blurred this time
    const again = applyOps(next, hideFacesOps(next, 'main', 'v', two, { style: 'blur' }).ops).doc.compositions.main;
    expect(again.order).toEqual(['v', copy]);
    expect(again.layers[copy].effects![0].type).toBe('fx.blur');
  });

  it('leaves one person showing when asked, and the check knows them', () => {
    const d = wide(), r = hideFacesOps(d, 'main', 'v', two, { spare: 'right' }), next = applyOps(d, r.ops).doc;
    expect(r.hidden).toBe(1);
    expect(next.compositions.main.layers[r.copy].masks!.find((m) => m.id.startsWith('spared'))!.enabled).toBe(false);
    expect(check(next)).toEqual([]);
  });

  it('says where a face shows under no mask', () => {
    const d = wide(), next = applyOps(d, hideFacesOps(d, 'main', 'v', two).ops).doc;
    // someone the masks were not made for, in the middle at 3 s
    const later: Subjects = { ...two, frames: two.frames.map((f) => (f.t === 3 ? { ...f, boxes: [...f.boxes, person(0.45)] } : f)) };
    const issues = check(next, later);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ check: 'faces-uncovered', t: 3 });
  });

  it('is a tool and a check of the editor', () => {
    expect(HIDE_FACE_TOOLS.map((x) => x.name)).toEqual(['hide-faces']);
    expect(editorRegistry().listChecks().some((x) => x.check.name === 'faces-uncovered')).toBe(true);
  });
});
