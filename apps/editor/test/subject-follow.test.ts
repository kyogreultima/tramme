// plan N4: « Follow the subject » on any clip: whom, a dead zone, the fastest move, a clean cut when the subject
// changes, and the clip shown whole over a blurred copy when the subject doesn't fit its cropped frame.
import { describe, expect, it } from 'vitest';
import { applyOps, type Subjects } from '@tramme/core';
import { newProject } from '@tramme/project';
import { followKeys, subjectFits, subjectPath } from '../src/subject-follow.ts';
import { FACE_FOLLOW_TOOLS, subjectFocusOps, wholeOverBlurOps } from '../src/face-follow.ts';

type B = Subjects['frames'][number]['boxes'][number];
const person = (x: number, w = 0.1, h = 0.4): B => ({ x, y: 0.3, w, h, label: 'person', score: 0.9 });
const of = (frames: B[][]): Subjects => ({ version: 1, kind: 'subjects', source: 'clip', width: 1920, height: 1080, frames: frames.map((boxes, i) => ({ t: i * 0.5, boxes })) });

function tall() {
  const d = newProject({ name: 'T', width: 1080, height: 1920, fps: 30, duration: 8 }).doc;
  d.assets.clip = { type: 'video', src: 'clip.mp4' } as never;
  return applyOps(d, [
    { op: 'add', path: '/compositions/main/layers/v', value: { type: 'video', name: 'Interview', in: 0, out: 6, link: 'snd', transform: { position: [540, 960] }, props: { video: 'clip', size: [1080, 1920], fit: 'cover', start: 0 } } },
    { op: 'add', path: '/compositions/main/order/-', value: 'v' },
  ]).doc;
}

describe('following a subject', () => {
  it('chooses whom to follow, then keeps that person', () => {
    // two people; on the third look the left one leaves
    const s = of([[person(0.1), person(0.7)], [person(0.12), person(0.7)], [person(0.7)]]);
    expect(subjectPath(s, 0, 9, { who: 'left', on: 'body' })[0].v[0]).toBeCloseTo(0.15);
    expect(subjectPath(s, 0, 9, { who: 'right', on: 'body' }).map((p) => p.changed)).toEqual([false, false, false]);
    const left = subjectPath(s, 0, 9, { who: 'left', on: 'body' });
    expect(left.map((p) => p.changed)).toEqual([false, false, true]);
  });

  it('stays still within the dead zone and glides no faster than allowed', () => {
    const s = of([[person(0.2)], [person(0.22)], [person(0.6)], [person(0.6)]]);
    const path = subjectPath(s, 0, 9, { on: 'body' });
    const free = followKeys(path, { deadZone: 0.04 });
    expect(free.map((k) => +k.v[0].toFixed(2))).toEqual([0.25, 0.65]);
    // 0.2 of the picture a second: a second still in the dead zone lets 0.2, the next half second 0.1 more
    const slow = followKeys(path, { deadZone: 0.04, maxSpeed: 0.2 });
    expect(slow.map((k) => +k.v[0].toFixed(2))).toEqual([0.25, 0.45, 0.55]);
  });

  it('cuts cleanly where the subject changes, or glides when no cut is asked', () => {
    const s = of([[person(0.1), person(0.7, 0.05, 0.2)], [person(0.1), person(0.7, 0.05, 0.2)], [person(0.7)]]);
    const path = subjectPath(s, 0, 9, { on: 'body' });
    const cut = followKeys(path, { cut: true });
    expect(cut.filter((k) => k.hold)).toHaveLength(1);
    const hold = cut.find((k) => k.hold)!, after = cut[cut.length - 1];
    expect(after.t - hold.t).toBeLessThan(0.01);
    expect(followKeys(path, { cut: false }).some((k) => k.hold)).toBe(false);
    const d = tall(), { ops } = subjectFocusOps(d, 'main', 'v', s, { on: 'body' });
    const keys = (applyOps(d, ops).doc.compositions.main.layers.v.props!.focus as { $k: { ease?: unknown }[] }).$k;
    expect(keys.some((k) => k.ease === 'hold')).toBe(true);
  });

  it('tells when the subject is too big for the frame, and shows the clip whole over a blurred copy', () => {
    const wide = of([[person(0.2, 0.5)], [person(0.2, 0.5)]]);
    // a vertical frame keeps about 32 % of a landscape picture's width
    expect(subjectFits(subjectPath(wide, 0, 9), [0.68, 0])).toBe(false);
    expect(subjectFits(subjectPath(of([[person(0.4)]]), 0, 9), [0.68, 0])).toBe(true);
    const d = tall(), next = applyOps(d, wholeOverBlurOps(d, 'main', 'v')).doc, c = next.compositions.main;
    expect(c.order).toEqual(['v-ground', 'v']);
    expect(c.layers.v.props!.fit).toBe('contain');
    const g = c.layers['v-ground'];
    expect(g.props).toMatchObject({ video: 'clip', muted: true, fit: 'cover' });
    expect(g.link).toBeUndefined();
    expect(g.effects!.map((e) => e.type)).toEqual(['fx.blur', 'fx.color']);
  });

  it('is a tool of the editor', () => {
    expect(FACE_FOLLOW_TOOLS.map((x) => x.name)).toEqual(['follow-face', 'follow-subject']);
  });
});
