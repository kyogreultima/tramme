// plan F14.2: a wide shot in a vertical frame keeps the face at the centre, without jolts, inside the picture
import { describe, expect, it } from 'vitest';
import { applyOps, evaluate, pictureRect, type Subjects } from '@tramme/core';
import { newProject } from '@tramme/project';
import { cropOf, faceFocusOps } from '../src/face-follow.ts';
import { FACE_FOLLOW_TOOLS } from '../src/face-follow.ts';
import { editorRegistry } from '../src/vocabulary.ts';

const reg = editorRegistry();
/** a speaker walking from the left third to the right third of a 1920 × 1080 picture over 6 s, seen every half second */
const walk: Subjects = { version: 1, kind: 'subjects', source: 'clip', width: 1920, height: 1080, frames: Array.from({ length: 13 }, (_, i) => ({ t: i * 0.5, boxes: [{ x: 0.2 + (i / 12) * 0.5, y: 0.2, w: 0.12, h: 0.7, label: 'person', score: 0.9 }] })) } as Subjects;

function tall() {
  const d = newProject({ name: 'T', width: 1080, height: 1920, fps: 30, duration: 8 }).doc;
  d.assets.clip = { type: 'video', src: 'clip.mp4' } as never;
  return applyOps(d, [
    { op: 'add', path: '/compositions/main/layers/v', value: { type: 'video', in: 1, out: 7, transform: { position: [540, 960] }, props: { video: 'clip', size: [1080, 1920], fit: 'cover', start: 0 } } },
    { op: 'add', path: '/compositions/main/order/-', value: 'v' },
  ]).doc;
}

describe('following a face', () => {
  it('keeps the face at the centre of a vertical frame, eased, inside the picture', () => {
    const d = tall(), { ops, keys } = faceFocusOps(d, 'main', 'v', walk), next = applyOps(d, ops).doc;
    expect(keys).toBeGreaterThan(3);
    const k = (next.compositions.main.layers.v.props!.focus as { $k: { t: number; ease?: unknown }[] }).$k;
    expect(k[0].t).toBe(1);
    expect(k.slice(0, -1).every((x) => x.ease)).toBe(true);
    // the face (the top of the box) lands at the frame's centre, the picture never showing past its edges
    for (const ft of [0.5, 2, 3.5, 5]) {
      const f = evaluate(next, reg, 1 + ft).layers.find((l) => l.id === 'v')!, focus = f.props.focus as [number, number];
      const r = pictureRect('cover', 1080, 1920, 1920, 1080, focus), box = walk.frames.find((x) => x.t === ft)!.boxes[0];
      const faceX = r.x + (box.x + box.w / 2) * r.w;
      expect(Math.abs(faceX), `at ${ft} s`).toBeLessThan(1080 * 0.06);
      expect(r.x).toBeLessThanOrEqual(-540 + 1e-6);
      expect(r.x + r.w).toBeGreaterThanOrEqual(540 - 1e-6);
    }
  });

  it('sees whether a frame crops its picture', () => {
    expect(cropOf('cover', [1080, 1920], [1920, 1080])[0]).toBeGreaterThan(0.6);
    expect(cropOf('cover', [1920, 1080], [1920, 1080])).toEqual([0, 0]);
    expect(cropOf('contain', [1080, 1920], [1920, 1080])).toEqual([0, 0]);
  });

  it('asks for the people to be found first', async () => {
    const d = tall(), tool = FACE_FOLLOW_TOOLS[0];
    const r = await tool.run({}, { doc: d, compId: 'main', selection: ['v'], time: 0, registry: reg, readText: async () => null } as never) as { text: string; ops?: unknown[] };
    expect(r.text).toMatch(/subjects tool/);
    expect(r.ops ?? []).toEqual([]);
  });
});
