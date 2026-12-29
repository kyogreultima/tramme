import { describe, expect, it } from 'vitest';
import { frameImage, interpolate, validate, type Paint } from '../src/index.ts';
import { builtinRegistry } from '../../nodes/src/index.ts';

describe('an image fill (plan J10)', () => {
  const box = { x: -100, y: -50, w: 200, h: 100 };
  it('frames the image as an image layer does', () => {
    // a square image covering a wide box: as wide as the box, its middle kept
    expect(frameImage(100, 100, box, 'cover', [0.5, 0.5])).toEqual({ x: -100, y: -100, sx: 2, sy: 2 });
    expect(frameImage(100, 100, box, 'contain', [0.5, 0.5])).toEqual({ x: -50, y: -50, sx: 1, sy: 1 });
    expect(frameImage(100, 100, box, 'fill', [0.5, 0.5])).toEqual({ x: -100, y: -50, sx: 2, sy: 1 });
    // covering, its top kept at the top: never past its own edge
    expect(frameImage(100, 100, box, 'cover', [0.5, 0])).toMatchObject({ y: -50 });
  });
  it('moves its focus between two keys of one image, and is a valid fill', () => {
    const a: Paint = { type: 'image', asset: 'pic', fit: 'cover', focus: [0, 0] }, b: Paint = { type: 'image', asset: 'pic', fit: 'cover', focus: [1, 0.5] };
    expect(interpolate('paint', a, b, 0.5)).toMatchObject({ focus: [0.5, 0.25] });
    const doc = (fill: unknown) => ({ schema: 'tramme/1', meta: { title: 'd' }, tokens: {}, assets: { pic: { type: 'image', src: 'p.png' } }, root: 'm', compositions: { m: { name: 'm', width: 10, height: 10, fps: 10, duration: 1, order: ['s'], layers: { s: { type: 'shape.rect', props: { fill } } } } } });
    expect(validate(doc(a), builtinRegistry()).filter((x) => x.message.includes('image fill'))).toEqual([]);
    expect(validate(doc({ ...a, fit: 'zoom' }), builtinRegistry()).some((x) => x.message.includes('image fill: fit'))).toBe(true);
  });
});
