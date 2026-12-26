import { describe, expect, it } from 'vitest';
import { applyOps } from '@tramme/core';
import { builtinRegistry } from '@tramme/nodes';
import { canDrawByHand, drawByHandOps } from '../src/hand-drawn.ts';

const doc = () => ({
  schema: 'tramme/1', meta: { title: 'd' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: 640, height: 360, fps: 24, duration: 1, order: ['s', 't'], layers: {
    s: { type: 'shape.star', props: {} },
    t: { type: 'text', props: { text: 'x' } },
  } } },
}) as any;

describe('a shape drawn by hand (plan J3.3)', () => {
  it('is offered only where the hand-made pack is there, to shapes', () => {
    const bare = builtinRegistry();
    const withPack = builtinRegistry();
    if (!withPack.hasEffect('fx.boil')) withPack.registerEffect({ type: 'fx.boil', title: 'Boil', category: 'Hand', props: {}, render: {} } as never);
    expect(canDrawByHand(doc(), 'main', 's', bare)).toBe(bare.hasEffect('fx.boil'));
    expect(canDrawByHand(doc(), 'main', 's', withPack)).toBe(true);
    expect(canDrawByHand(doc(), 'main', 't', withPack)).toBe(false);
    const done = applyOps(doc(), drawByHandOps(doc(), 'main', 's')).doc;
    expect(done.compositions.main.layers.s.effects).toEqual([{ id: 'boil', type: 'fx.boil', props: { fps: 24 } }]);
    expect(canDrawByHand(done, 'main', 's', withPack)).toBe(false);
  });
});
