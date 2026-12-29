import { describe, expect, it } from 'vitest';
import { applyOps, Evaluator, type PathValue } from '@tramme/core';
import { builtinRegistry } from '@tramme/nodes';
import { canMorph, morphOps, morphTargets, MORPH_SECONDS } from '../src/shape-morph.ts';

const reg = builtinRegistry();
const doc = () => ({
  schema: 'tramme/1', meta: { title: 'd' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: 640, height: 360, fps: 30, duration: 4, order: ['r', 's', 'g'], layers: {
    r: { type: 'shape.rect', transform: { position: [200, 180] }, props: { size: [100, 60], fill: '#ff0000', strokeWidth: 3 } },
    s: { type: 'shape.star', transform: { position: [400, 180] }, props: { size: [80, 80] } },
    g: { type: 'group', children: [] },
  } } },
}) as any;

describe('turn into another shape (plan J8)', () => {
  it('offers the basic shapes, then the project\'s other shapes', () => {
    const d = doc();
    expect(canMorph(d, 'main', 'r', reg)).toBe(true);
    expect(canMorph(d, 'main', 'g', reg)).toBe(false);
    const all = morphTargets(d, 'main', 'r', reg);
    expect(all.filter((x) => x.kind === 'node').map((x) => (x as any).type)).toEqual(expect.arrayContaining(['shape.rect', 'shape.ellipse', 'shape.star', 'shape.heart']));
    expect(all.filter((x) => x.kind === 'layer')).toEqual([{ kind: 'layer', id: 's' }]);
  });
  it('makes the rectangle a path keyed into a heart at its size, its paint kept', () => {
    const d = doc(), ops = morphOps(d, 'main', 'r', reg, 1, { kind: 'node', type: 'shape.heart', title: 'Heart' })!;
    const out = applyOps(d, ops).doc, l = out.compositions.main.layers.r;
    expect(l.type).toBe('shape.path');
    expect(l.props.fill).toBe('#ff0000');
    expect(l.props.strokeWidth).toBe(3);
    expect(l.props.size).toBeUndefined();
    const keys = (l.props.path as any).$k;
    expect(keys.map((k: any) => k.t)).toEqual([1, 1 + MORPH_SECONDS]);
    const ev = new Evaluator(out, reg), at = (t: number) => ev.layerAt('r', t, 'main').props.path as PathValue;
    expect(at(0.5).v).toHaveLength(4);
    // half way: as many points as the larger of the two
    expect(at(1 + MORPH_SECONDS / 2).v.length).toBe(Math.max(4, (keys[1].v as PathValue).v.length));
    const xs = (keys[1].v as PathValue).v.map((p) => p[0]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(100, -1);
  });
  it('keys a path into another layer\'s outline', () => {
    const d = doc(), ops = morphOps(d, 'main', 'r', reg, 0, { kind: 'layer', id: 's' })!;
    const l = applyOps(d, ops).doc.compositions.main.layers.r;
    const end = (l.props.path as any).$k[1].v as PathValue;
    expect(end.v.length).toBeGreaterThan(4);
  });
});
