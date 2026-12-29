import { describe, expect, it } from 'vitest';
import { interpolate, validate, type Paint } from '../src/index.ts';
import { builtinRegistry } from '../../nodes/src/index.ts';

describe('a conic gradient (plan J9.1)', () => {
  const a: Paint = { type: 'conic', center: [0, 0], angle: 0, stops: [[0, '#ff0000'], [1, '#0000ff']] };
  const b: Paint = { type: 'conic', center: [100, 50], angle: 90, stops: [[0, '#ff0000'], [1, '#0000ff']] };
  it('moves its centre and turns between two keys', () => {
    expect(interpolate('paint', a, b, 0.5)).toMatchObject({ type: 'conic', center: [50, 25], angle: 45 });
  });
  it('is a valid fill, and asks for its centre and angle', () => {
    const doc = (fill: unknown) => ({ schema: 'tramme/1', meta: { title: 'd' }, tokens: {}, assets: {}, root: 'm', compositions: { m: { name: 'm', width: 10, height: 10, fps: 10, duration: 1, order: ['s'], layers: { s: { type: 'shape.rect', props: { fill } } } } } });
    expect(validate(doc(a), builtinRegistry()).filter((x) => x.message.includes('conic'))).toEqual([]);
    expect(validate(doc({ type: 'conic', stops: [[0, '#fff']] }), builtinRegistry()).some((x) => x.message.includes('conic gradient: center'))).toBe(true);
  });
});
