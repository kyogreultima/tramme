// A point's way through space in Lottie (plan K8): tangents as `to` and `ti`, a layer turned with its path as `ao`;
// read back the same.
import { describe, expect, it } from 'vitest';
import type { TrammeDoc } from '@tramme/core';
import { builtinRegistry } from '@tramme/nodes';
import { fromLottie, toLottie } from '../src/index.ts';

const reg = builtinRegistry();
const doc: TrammeDoc = { schema: 'tramme/1', meta: { title: 'path' }, root: 'm', tokens: {}, assets: {}, compositions: { m: { name: 'M', width: 400, height: 300, fps: 30, duration: 2, order: ['a'], layers: {
  a: { type: 'shape.rect', transform: { orient: true, rotation: 10, position: { $k: [{ t: 0, v: [50, 150], bend: { out: [0, -120] } }, { t: 2, v: [350, 150], bend: { in: [0, -120] } }] } }, props: { size: [40, 20], fill: '#FF0000' } },
} } } } as unknown as TrammeDoc;

describe('a curved path in Lottie', () => {
  it('writes the tangents and the turn, and reads them back', () => {
    const out = toLottie(doc, reg).lottie as any;
    const layer = out.layers[0];
    expect(layer.ao).toBe(1);
    expect(layer.ks.r).toEqual({ a: 0, k: 10 });
    expect(layer.ks.p.k[0]).toMatchObject({ to: [0, -120, 0], ti: [0, -120, 0] });
    const back = fromLottie(out).doc;
    // the shape layer read back as a group, turned with its path
    const l = Object.values(Object.values(back.compositions)[0].layers).find((x) => x.transform?.orient);
    expect(l).toBeDefined();
    const keys = (l!.transform!.position as { $k: { bend?: unknown }[] }).$k;
    expect(keys[0].bend).toEqual({ out: [0, -120] });
    expect(keys[1].bend).toEqual({ in: [0, -120] });
  });
});
