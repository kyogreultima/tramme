// plan F14.3: a freeze frame with a title, and the « slow then fast » speed curve
import { describe, expect, it } from 'vitest';
import { applyOps } from '@tramme/core';
import { newProject } from '@tramme/project';
import { freezeOps } from '../src/freeze-frame.ts';
import { speedKeys } from '../src/speed.ts';
import { editorRegistry } from '../src/vocabulary.ts';

const reg = editorRegistry();
function film() {
  const d = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 6 }).doc;
  d.assets.clip = { type: 'video', src: 'clip.mp4' } as never;
  return applyOps(d, [
    { op: 'add', path: '/compositions/main/layers/v', value: { type: 'video', in: 0, out: 6, transform: { position: [960, 540], scale: { $k: [{ t: 0, v: [1, 1] }, { t: 5, v: [1.2, 1.2] }] } }, props: { video: 'clip', size: [1920, 1080], start: 1 } } },
    { op: 'add', path: '/compositions/main/order/-', value: 'v' },
  ]).doc;
}

describe('the freeze frame', () => {
  it('holds the picture of the moment, lays the title over it, and plays on from there', () => {
    const d = film(), { ops, still, rest, title } = freezeOps(d, 'main', 'v', 2, 1.5, reg, { text: 'Alex' });
    const next = applyOps(d, ops).doc, c = next.compositions.main;
    expect([c.layers.v.in, c.layers.v.out]).toEqual([0, 2]);
    // the still: the frame at 2 s (the file at 3 s), held, silent
    expect(c.layers[still]).toMatchObject({ in: 2, out: 3.5, props: { start: 3, rate: 0, muted: true } });
    // the rest: from the frame it stopped on, 1.5 s later, its keys moved with it
    expect(c.layers[rest]).toMatchObject({ in: 3.5, out: 7.5, props: { start: 3 } });
    expect((c.layers[rest].transform!.scale as { $k: { t: number }[] }).$k.map((k) => k.t)).toEqual([1.5, 6.5]);
    expect(c.duration).toBe(7.5);
    expect(c.order.indexOf(still)).toBeLessThan(c.order.indexOf(rest));
    // the title over the still only
    expect(JSON.stringify(c.layers[title!].children!.map((x) => c.layers[x]))).toContain('Alex');
    expect([c.layers[title!].in, c.layers[title!].out]).toEqual([2, 3.5]);
  });

  it('refuses a moment outside the clip, and what is not a video', () => {
    const d = film();
    expect(() => freezeOps(d, 'main', 'v', 7, 1, reg)).toThrow(/does not play/);
    expect(() => freezeOps(applyOps(d, [{ op: 'add', path: '/compositions/main/layers/t', value: { type: 'text', props: { text: 'x' } } }]).doc, 'main', 't', 1, 1, reg)).toThrow(/video/);
  });
});

describe('slow then fast', () => {
  it('goes from slow motion to more than normal speed', () => {
    const k = speedKeys('slowFast', 1, 0, 6);
    expect(k[0]).toMatchObject({ t: 1, v: 0.35 });
    expect(k.at(-1)!.v).toBeGreaterThan(1.5);
    expect(k.at(-1)!.t).toBeGreaterThan(k[0].t + 1);
  });
});
