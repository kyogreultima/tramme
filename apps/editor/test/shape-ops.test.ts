import { describe, expect, it } from 'vitest';
import { applyOps } from '@tramme/core';
import { builtinRegistry } from '@tramme/nodes';
import { applyCombineOps, canCombine, combineOps } from '../src/shape-ops.ts';

const reg = builtinRegistry();
const doc = () => ({
  schema: 'tramme/1', meta: { title: 'd' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: 640, height: 360, fps: 10, duration: 1, order: ['a', 'b', 't'], layers: {
    a: { type: 'shape.rect', transform: { position: [100, 100] }, props: { size: [100, 100], fill: '#00ff00' } },
    b: { type: 'shape.rect', transform: { position: [150, 150] }, props: { size: [100, 100], fill: '#ff0000', stroke: '#ffffff', strokeWidth: 4 } },
    t: { type: 'text', props: { text: 'x' } },
  } } },
}) as any;

describe('shapes combined from the editor (plan J4)', () => {
  it('combines two shapes or more, not a text', () => {
    expect(canCombine(doc(), 'main', ['a', 'b'], reg)).toBe(true);
    expect(canCombine(doc(), 'main', ['a', 't'], reg)).toBe(false);
    expect(canCombine(doc(), 'main', ['a'], reg)).toBe(false);
  });
  it('puts them in a boolean group painted as the top one, then makes it one path or pieces', () => {
    const made = combineOps(doc(), 'main', ['a', 'b'], 'subtract', 'Subtract')!;
    const d = applyOps(doc(), made.ops).doc;
    const g = d.compositions.main.layers[made.id];
    expect(g.type).toBe('shape.boolean');
    expect(g.children).toEqual(['a', 'b']);
    expect(g.props).toEqual({ op: 'subtract', fill: '#ff0000', stroke: '#ffffff', strokeWidth: 4 });
    expect(d.compositions.main.order).toEqual([made.id, 't']);
    const applied = applyCombineOps(d, 'main', made.id, reg, 0, () => 'Shape')!;
    const after = applyOps(d, applied.ops).doc;
    expect(applied.ids).toHaveLength(1);
    const path = after.compositions.main.layers[applied.ids[0]];
    expect(path.type).toBe('shape.path');
    expect(path.props.fill).toBe('#ff0000');
    expect(after.compositions.main.layers.a).toBeUndefined();
    expect(after.compositions.main.order).toEqual([applied.ids[0], 't']);
    // divided: one path for each piece
    const div = applyOps(doc(), combineOps(doc(), 'main', ['a', 'b'], 'divide', 'Divide')!.ops).doc;
    const gid = Object.keys(div.compositions.main.layers).find((k) => div.compositions.main.layers[k].type === 'shape.boolean')!;
    expect(applyCombineOps(div, 'main', gid, reg, 0, (k) => `Piece ${k}`)!.ids).toHaveLength(3);
  });
});
