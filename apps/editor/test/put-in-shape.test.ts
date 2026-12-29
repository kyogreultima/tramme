import { describe, expect, it } from 'vitest';
import { applyOps } from '@tramme/core';
import { builtinRegistry } from '@tramme/nodes';
import { canPutInShape, putInShapeOps } from '../src/put-in-shape.ts';

const reg = builtinRegistry();
const doc = () => ({
  schema: 'tramme/1', meta: { title: 'd' }, tokens: {}, assets: { pic: { type: 'image', src: 'p.png' } }, root: 'main',
  compositions: { main: { name: 'main', width: 640, height: 360, fps: 30, duration: 4, order: ['i'], layers: {
    i: { type: 'image', name: 'Photo', transform: { position: [300, 200], rotation: 10 }, props: { image: 'pic', size: [320, 180] } },
  } } },
}) as any;

describe('put a picture in a shape (plan J10)', () => {
  it('makes a hidden shape at its frame that clips it, both grouped', () => {
    const d = doc();
    expect(canPutInShape(d, 'main', 'i')).toBe(true);
    const made = putInShapeOps(d, 'main', 'i', reg, 'shape.ellipse', 0, { shape: 'Forme de Photo', group: 'Photo' })!;
    const out = applyOps(d, made.ops).doc, c = out.compositions.main;
    expect(c.order).toEqual([made.group]);
    const shape = c.layers.i.clip!;
    expect(c.layers[made.group].children).toEqual(['i', shape]);
    expect(c.layers[shape]).toMatchObject({ type: 'shape.ellipse', visible: false, props: { size: [320, 180] }, transform: { position: [300, 200], rotation: 10 } });
    expect(canPutInShape(out, 'main', 'i')).toBe(false);
  });
});
