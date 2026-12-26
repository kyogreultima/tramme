// A cascade (plan L3): the orders, the gaps and their curve, written as times or laid live, a text's letters.

import { describe, expect, it } from 'vitest';
import type { TrammeDoc } from '@tramme/core';
import { cascadeLettersOps, cascadeLiveOps, cascadeOffsets, cascadeOrder, cascadeTimesOps } from '../src/cascade.ts';

const items = [{ id: 'a', at: [500, 100] as [number, number] }, { id: 'b', at: [100, 300] as [number, number] }, { id: 'c', at: [300, 200] as [number, number] }];
const doc = (): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 'c' }, root: 'm', tokens: {}, assets: {},
  compositions: { m: { name: 'M', width: 600, height: 400, fps: 30, duration: 4, order: ['a', 'b', 't'], layers: {
    a: { type: 'shape.rect', transform: { opacity: { $k: [{ t: 0, v: 0 }, { t: 0.5, v: 1 }] } }, props: {} },
    b: { type: 'shape.rect', transform: { opacity: { $k: [{ t: 0, v: 0 }, { t: 0.5, v: 1 }] } }, props: {} },
    t: { type: 'text', props: { text: 'Hello', animators: [{ unit: 'letter', time: { duration: 1 }, values: { opacity: 0 } }] } },
  } } },
} as unknown as TrammeDoc);

describe('a cascade (plan L3)', () => {
  it('orders the layers as listed, by place, from the centre or shuffled the same way each time', () => {
    expect(cascadeOrder(items, 'list')).toEqual(['a', 'b', 'c']);
    expect(cascadeOrder(items, 'leftToRight')).toEqual(['b', 'c', 'a']);
    expect(cascadeOrder(items, 'topToBottom')).toEqual(['a', 'c', 'b']);
    expect(cascadeOrder(items, 'fromCenter', { center: [300, 200] })[0]).toBe('c');
    const shuffled = cascadeOrder(items, 'random', { seed: 7 });
    expect(shuffled).toEqual(cascadeOrder(items, 'random', { seed: 7 }));
    expect([...shuffled].sort()).toEqual(['a', 'b', 'c']);
  });
  it('spaces the starts evenly, or with gaps shrinking or growing, over the same span', () => {
    expect(cascadeOffsets(4, 0.1)).toEqual([0, 0.1, 0.2, 0.3]);
    const up = cascadeOffsets(4, 0.1, 'speedUp'), down = cascadeOffsets(4, 0.1, 'slowDown');
    expect(up[3]).toBeCloseTo(0.3); expect(down[3]).toBeCloseTo(0.3);
    expect(up[1] - up[0]).toBeGreaterThan(up[3] - up[2]);
    expect(down[1] - down[0]).toBeLessThan(down[3] - down[2]);
  });
  it('writes the times: each layer\'s keys and start moved by its delay', () => {
    const ops = cascadeTimesOps(doc(), 'm', ['a', 'b'], [0, 0.2]);
    expect(ops.some((o) => o.path.includes('/b/'))).toBe(true);
    expect(ops.some((o) => o.path.includes('/a/'))).toBe(false);
    expect(ops).toContainEqual({ op: 'add', path: '/compositions/m/layers/b/in', value: 0.2 });
  });
  it('lays a live time field on each animated property, its mode read from the order', () => {
    const ops = cascadeLiveOps(doc(), 'm', ['a', 'b'], 'leftToRight', 0.1);
    expect(ops).toHaveLength(2);
    expect(JSON.stringify(ops[0])).toContain('"mode":"angle"');
    expect(JSON.stringify(cascadeLiveOps(doc(), 'm', ['a'], 'list', 0.1))).toContain('"mode":"rank","amount":0.1');
  });
  it('sweeps a text\'s letters in the order asked, the gap from one letter to the next', () => {
    const [op] = cascadeLettersOps(doc(), 'm', 't', 'fromCenter', 0.05, 5);
    expect(op.path).toBe('/compositions/m/layers/t/props/animators');
    expect((op as { value: { order: string; time: { duration: number } }[] }).value[0]).toMatchObject({ order: 'center', time: { duration: 0.2 } });
    expect(cascadeLettersOps(doc(), 'm', 'a', 'list', 0.05, 5)).toEqual([]);
  });
});
