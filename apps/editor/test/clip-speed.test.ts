// A clip frozen, reversed or played at another speed (plan L14): the same part of its file shown, its length following.

import { describe, expect, it } from 'vitest';
import { applyOps, type TrammeDoc } from '@tramme/core';
import { freezeOps, rampOps, readSpeed, reverseOps, speedOps } from '../src/clip-speed.ts';

const doc = (): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 'c' }, root: 'm', tokens: {}, assets: { v: { type: 'video', src: 'v.mp4' } },
  compositions: { m: { name: 'M', width: 100, height: 100, fps: 10, duration: 20, order: ['clip', 'after'], layers: {
    clip: { type: 'video', in: 2, out: 6, props: { video: 'v', start: 1 } },
    after: { type: 'shape.rect', in: 8, out: 9, props: {} },
  } } },
} as unknown as TrammeDoc);
const L = (d: TrammeDoc, id: string) => d.compositions.m.layers[id];

describe('clip speed (plan L14)', () => {
  it('plays a clip at another speed, its length following', () => {
    const d = applyOps(doc(), speedOps(doc(), 'm', 'clip', 2, true)).doc;
    expect([L(d, 'clip').props!.rate, L(d, 'clip').out, L(d, 'clip').props!.keepPitch]).toEqual([2, 4, true]);
    const back = applyOps(d, speedOps(d, 'm', 'clip', 0.5, false)).doc;
    expect([L(back, 'clip').props!.rate, L(back, 'clip').out, L(back, 'clip').props!.keepPitch]).toEqual([0.5, 10, undefined]);
  });
  it('reverses a clip: the same part of the file, from its end', () => {
    const d = applyOps(doc(), reverseOps(doc(), 'm', 'clip')).doc;
    expect([L(d, 'clip').props!.rate, L(d, 'clip').props!.start]).toEqual([-1, 5]);
    // reversed twice: as it was
    const again = applyOps(d, reverseOps(d, 'm', 'clip')).doc;
    expect([L(again, 'clip').props!.rate, L(again, 'clip').props!.start]).toEqual([1, 1]);
    // a reversed clip sped up stays reversed
    expect(L(applyOps(d, speedOps(d, 'm', 'clip', 2)).doc, 'clip').props!.rate).toBe(-2);
  });
  it('freezes a clip: cut, the picture held, the rest after it', () => {
    const r = freezeOps(doc(), 'm', 'clip', 3, 2)!;
    const d = applyOps(doc(), r.ops).doc, c = d.compositions.m;
    expect([L(d, 'clip').in, L(d, 'clip').out]).toEqual([2, 3]);
    expect([L(d, r.frozen).in, L(d, r.frozen).out, L(d, r.frozen).props!.rate, L(d, r.frozen).props!.start]).toEqual([3, 5, 0, 2]);
    expect([L(d, 'clip-2').in, L(d, 'clip-2').out, L(d, 'clip-2').props!.start]).toEqual([5, 8, 2]);
    expect(c.order).toEqual(['clip', r.frozen, 'clip-2', 'after']);
    expect(freezeOps(doc(), 'm', 'clip', 7)).toBeNull();
  });
  it('ramps the speed between two moments, and reads a speed typed', () => {
    const d = applyOps(doc(), rampOps(doc(), 'm', 'clip', 3, 4, 2)).doc;
    expect(L(d, 'clip').props!.rate).toEqual({ $k: [{ t: 3, v: 1 }, { t: 4, v: 2 }] });
    expect([readSpeed('150 %', 4, 1), readSpeed('2x', 4, 1), readSpeed('8 s', 4, 1), readSpeed('nope', 4, 1)]).toEqual([1.5, 2, 0.5, null]);
  });
});

describe('a time-lapse (plan N5)', () => {
  it('goes up to ×100 forwards, ×4 backwards', async () => {
    const { applyOps } = await import('@tramme/core');
    const { newProject } = await import('@tramme/project');
    const { speedOps } = await import('../src/clip-speed.ts');
    const d = newProject({ name: 'T', width: 100, height: 100, fps: 30, duration: 200 }).doc;
    d.assets.v = { type: 'video', src: 'v.mp4' } as never;
    d.compositions.main.layers.f = { type: 'video', in: 0, out: 100, props: { video: 'v' } } as never;
    d.compositions.main.layers.b = { type: 'video', in: 0, out: 4, props: { video: 'v', rate: -1 } } as never;
    d.compositions.main.order = ['f', 'b'];
    const f = applyOps(d, speedOps(d, 'main', 'f', 100)).doc.compositions.main.layers.f;
    expect([f.props!.rate, f.out]).toEqual([100, 1]);
    const b = applyOps(d, speedOps(d, 'main', 'b', 100)).doc.compositions.main.layers.b;
    expect([b.props!.rate, b.out]).toEqual([-4, 1]);
  });
});
