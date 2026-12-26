// What can be done to chosen keys (plan L4).

import { describe, expect, it } from 'vitest';
import { applyOps, type Keyframe, type TrammeDoc } from '@tramme/core';
import { alignKeysOps, copyAnimationOps, copyKeys, mirrorKeysOps, nextKeyTime, pasteKeysOps, reverseKeysOps, reversedEase, spreadKeysOps, stretchKeysOps, uselessKeysOps } from '../src/key-ops.ts';

const doc = (keys: Keyframe[]): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 'k' }, root: 'm', tokens: {}, assets: {},
  compositions: { m: { name: 'M', width: 100, height: 100, fps: 10, duration: 10, order: ['a', 'b'], layers: {
    a: { type: 'shape.rect', transform: { opacity: { $k: keys }, position: { $k: [{ t: 0, v: [0, 0] }, { t: 1, v: [10, 0] }] } }, props: {} },
    b: { type: 'shape.rect', transform: { rotation: 5 }, props: {} },
  } } },
} as unknown as TrammeDoc);
const all = (n: number) => Array.from({ length: n }, (_, i) => `a|transform.opacity|${i}`);
const after = (d: TrammeDoc, ops: unknown[]) => applyOps(d, ops as never).doc.compositions.m.layers.a.transform!.opacity as { $k: Keyframe[] };
const three: Keyframe[] = [{ t: 1, v: 0, ease: [0.42, 0, 1, 1] }, { t: 2, v: 0.5 }, { t: 4, v: 1 }];

describe('operations on keys (plan L4)', () => {
  it('stretches the chosen keys about an edge', () => {
    const d = doc(three);
    expect(after(d, stretchKeysOps(d, 'm', all(3), 2, 1)).$k.map((k) => k.t)).toEqual([1, 3, 7]);
  });
  it('reverses them in time, each curve read backwards', () => {
    expect(reversedEase([0.42, 0, 1, 1])).toEqual([0, 0, 0.58, 1]);
    const d = doc(three), k = after(d, reverseKeysOps(d, 'm', all(3))).$k;
    expect(k.map((x) => [x.t, x.v])).toEqual([[1, 1], [3, 0.5], [4, 0]]);
    // the ease in that led from 1 to 2 s now leaves 3 s towards 4 s, eased out
    expect(k[1].ease).toEqual([0, 0, 0.58, 1]);
  });
  it('mirrors them: there and back', () => {
    const d = doc([{ t: 0, v: 0 }, { t: 1, v: 1 }]);
    expect(after(d, mirrorKeysOps(d, 'm', all(2))).$k.map((x) => [x.t, x.v])).toEqual([[0, 0], [1, 1], [2, 0]]);
  });
  it('spreads them evenly and aligns them on the playhead', () => {
    const d = doc(three);
    expect(after(d, spreadKeysOps(d, 'm', all(3))).$k.map((k) => k.t)).toEqual([1, 2.5, 4]);
    expect(after(d, alignKeysOps(d, 'm', all(3), 5)).$k.map((k) => k.t)).toEqual([5, 6, 8]);
  });
  it('removes the keys that change nothing, only among the chosen ones', () => {
    const d = doc([{ t: 0, v: 0 }, { t: 1, v: 0.5 }, { t: 2, v: 1 }, { t: 3, v: 1 }, { t: 4, v: 1 }]);
    const r = uselessKeysOps(d, 'm', all(5));
    expect(r.removed).toBe(2);
    expect(after(d, r.ops).$k.map((k) => k.t)).toEqual([0, 2, 4]);
    expect(uselessKeysOps(d, 'm', ['a|transform.opacity|3']).removed).toBe(1);
    expect(uselessKeysOps(d, 'm', ['a|transform.opacity|0']).removed).toBe(0);
  });
  it('pastes copied keys at the playhead, or onto another property of the same kind only', () => {
    const d = doc(three), copied = copyKeys(d, 'm', ['a|transform.opacity|0', 'a|transform.opacity|1']);
    expect(after(d, pasteKeysOps(d, 'm', copied, 6)).$k.map((k) => k.t)).toEqual([1, 2, 4, 6, 7]);
    const onto = applyOps(d, pasteKeysOps(d, 'm', copied, 0, { layer: 'b', prop: 'transform.rotation' }) as never).doc.compositions.m.layers.b.transform!.rotation as { $k: Keyframe[] };
    expect(onto.$k.map((k) => [k.t, k.v])).toEqual([[0, 0], [1, 0.5]]);
    expect(pasteKeysOps(d, 'm', copied, 0, { layer: 'a', prop: 'transform.position' })).toEqual([]);
  });
  it('copies a layer\'s whole animation onto another, from the playhead', () => {
    const d = doc(three), b = applyOps(d, copyAnimationOps(d, 'm', 'a', 'b', 3) as never).doc.compositions.m.layers.b.transform as Record<string, { $k: Keyframe[] }>;
    expect(b.opacity.$k.map((k) => k.t)).toEqual([4, 5, 7]);
    expect(b.position.$k.map((k) => k.t)).toEqual([3, 4]);
  });
  it('finds the previous and the next key', () => {
    const d = doc(three);
    expect(nextKeyTime(d, 'm', ['a'], 1.5, 1)).toBe(2);
    expect(nextKeyTime(d, 'm', ['a'], 1.5, -1)).toBe(1);
    expect(nextKeyTime(d, 'm', ['a'], 4, 1)).toBeNull();
  });
});
