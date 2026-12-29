import { describe, expect, it } from 'vitest';
import { interpolate, meshColorAt, validate, type Paint } from '../src/index.ts';
import { builtinRegistry } from '../../nodes/src/index.ts';

const mesh = (colors: string[], box: [number, number, number, number] = [0, 0, 100, 100]): Extract<Paint, { type: 'mesh' }> => ({ type: 'mesh', box, columns: 2, rows: 2, colors });

describe('a mesh gradient (plan J9.2)', () => {
  const m = mesh(['#ff0000', '#00ff00', '#0000ff', '#ffffff']);
  it('has its colours at its corners and mixes between them', () => {
    expect(meshColorAt(m, 0, 0)).toBe('#ff0000');
    expect(meshColorAt(m, 1, 0)).toBe('#00ff00');
    expect(meshColorAt(m, 0, 1)).toBe('#0000ff');
    expect(meshColorAt(m, 1, 1)).toBe('#ffffff');
    expect(meshColorAt(m, 0.5, 0)).not.toBe('#ff0000');
  });
  it('moves its box and mixes each colour between two keys of one grid', () => {
    const b = mesh(['#000000', '#000000', '#000000', '#000000'], [100, 0, 100, 100]);
    const half = interpolate('paint', m, b, 0.5) as typeof m;
    expect(half.box).toEqual([50, 0, 100, 100]);
    expect(half.colors[0]).toBe('#800000');
  });
  it('is a valid fill, and asks for a colour at each crossing', () => {
    const doc = (fill: unknown) => ({ schema: 'tramme/1', meta: { title: 'd' }, tokens: {}, assets: {}, root: 'm', compositions: { m: { name: 'm', width: 10, height: 10, fps: 10, duration: 1, order: ['s'], layers: { s: { type: 'shape.rect', props: { fill } } } } } });
    expect(validate(doc(m), builtinRegistry()).filter((x) => x.message.includes('mesh'))).toEqual([]);
    expect(validate(doc({ ...m, colors: ['#fff'] }), builtinRegistry()).some((x) => x.message.includes('mesh gradient'))).toBe(true);
  });
});
