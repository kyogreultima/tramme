import { describe, expect, it } from 'vitest';
import { applyOps, Evaluator } from '@tramme/core';
import { builtinRegistry } from '@tramme/nodes';
import { canLink, linkLayersOps } from '../src/link-layers.ts';

const doc = () => ({
  schema: 'tramme/1', meta: { title: 'd' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: 1280, height: 720, fps: 30, duration: 2, order: ['a', 'g', 'b'], layers: {
    a: { type: 'shape.rect', transform: { position: [200, 360] }, props: { size: [200, 100] } },
    b: { type: 'shape.rect', transform: { position: [1000, 360] }, props: { size: [200, 100] } },
    g: { type: 'group', children: ['c'] },
    c: { type: 'shape.rect', transform: { position: [0, 0] }, props: { size: [50, 50] } },
  } } },
}) as any;

describe('two layers joined by an arrow (plan J1.3)', () => {
  it('joins two layers of the same group only', () => {
    expect(canLink(doc(), 'main', ['a', 'b'])).toBe(true);
    expect(canLink(doc(), 'main', ['a', 'c'])).toBe(false);
    expect(canLink(doc(), 'main', ['a'])).toBe(false);
  });
  it('puts the arrow above the higher of the two, its ends held to them', () => {
    const d = doc();
    const { ops, id } = linkLayersOps(d, 'main', ['a', 'b'], 'shape.arrow', 'Arrow');
    const next = applyOps(d, ops).doc;
    expect(next.compositions.main.order).toEqual(['a', 'g', 'b', id]);
    const layer = next.compositions.main.layers[id];
    expect(layer.props).toEqual({ startLayer: 'a', endLayer: 'b' });
    expect(layer.transform.position).toEqual([600, 360]);
    const p = new Evaluator(next, builtinRegistry()).layerAt(id, 0).props;
    // the default gap of 12 px kept at each end
    expect(p.start).toEqual([300 + 12 - 600, 0]);
    expect(p.end).toEqual([900 - 12 - 600, 0]);
  });
});
