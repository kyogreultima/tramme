import { describe, expect, it } from 'vitest';
import { applyOps, fitContentOps, type TrammeDoc } from '../src/index.ts';

const doc = (): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 't' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: 1920, height: 1080, fps: 30, duration: 4, background: null, order: ['bg', 'g', 'fly', 'code'], layers: {
    bg: { type: 'shape.rect', transform: { position: [960, 540] }, props: { size: [1920, 1080] } },
    g: { type: 'group', children: ['in'] },
    in: { type: 'shape.rect', transform: { position: [100, 100] }, props: { size: [40, 40] } },
    fly: { type: 'text', transform: { position: { $k: [{ t: 0, v: [0, 0] }, { t: 1, v: [1920, 1080] }] }, scale: { $v: [2, 2] } }, props: { text: 'x' } },
    code: { type: 'text', transform: { position: { $expr: 'wiggle(2, 10)' } }, props: { text: 'y' } },
  } } },
} as unknown as TrammeDoc);

describe('a composition given a new frame, its content carried along (plan D1)', () => {
  it('scales the top level by the smaller factor about the centre, keyframes too, a group\'s children left to it', () => {
    const before = doc(), r = fitContentOps(before, 'main', 1080, 1920);
    const c = applyOps(before, r.ops).doc.compositions.main;
    expect(r.factor).toBeCloseTo(0.5625, 6);
    expect([c.width, c.height]).toEqual([1080, 1920]);
    expect(c.layers.bg.transform).toEqual({ position: [540, 960], scale: [0.5625, 0.5625] });
    // a group without a position is at the origin: it moves with the frame, its children inside it
    expect(c.layers.g.transform).toEqual({ position: [0, 656.25], scale: [0.5625, 0.5625] });
    expect(c.layers.in).toEqual(before.compositions.main.layers.in);
    expect(c.layers.fly.transform).toEqual({ position: { $k: [{ t: 0, v: [0, 656.25] }, { t: 1, v: [1080, 1263.75] }] }, scale: { $v: [1.125, 1.125] } });
    expect(r.left).toEqual(['code']);
    expect(c.layers.code).toEqual(before.compositions.main.layers.code);
  });

  it('a frame of the same size changes nothing', () => {
    expect(fitContentOps(doc(), 'main', 1920, 1080).ops).toEqual([]);
  });
});
