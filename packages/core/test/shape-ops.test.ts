import { describe, expect, it } from 'vitest';
import { combineShapes, Evaluator, movedPath, pathBounds, shapeOutline } from '../src/index.ts';
import { builtinRegistry } from '@tramme/nodes';

const square = (x: number, y: number, s: number) => ({ v: [[x, y], [x + s, y], [x + s, y + s], [x, y + s]] as [number, number][], closed: true });
const area = (pv: { v: [number, number][]; contours?: { v: [number, number][] }[] } | null) => {
  if (!pv) return 0;
  // signed: a hole runs the other way and takes its area off
  const one = (v: [number, number][]) => v.reduce((a, [x, y], k) => { const [x2, y2] = v[(k + 1) % v.length]; return a + x * y2 - x2 * y; }, 0) / 2;
  return Math.abs([pv.v, ...(pv.contours ?? []).map((c) => c.v)].reduce((a, v) => a + one(v), 0));
};

describe('operations between shapes (plan J4)', () => {
  const a = square(0, 0, 100), b = square(50, 50, 100);
  it('unites, subtracts, intersects and excludes', () => {
    expect(area(combineShapes([a, b], 'union').path)).toBeCloseTo(17500, 0);
    expect(area(combineShapes([a, b], 'subtract').path)).toBeCloseTo(7500, 0);
    expect(area(combineShapes([a, b], 'intersect').path)).toBeCloseTo(2500, 0);
    const x = combineShapes([a, b], 'exclude');
    expect(x.pieces).toHaveLength(2);
    expect(x.pieces.reduce((s, p) => s + area(p), 0)).toBeCloseTo(15000, 0);
  });
  it('divides two shapes into the three pieces they make', () => {
    const d = combineShapes([a, b], 'divide');
    expect(d.pieces).toHaveLength(3);
    expect(d.pieces.map(area).sort((p, q) => p - q)).toEqual([2500, 7500, 7500]);
  });
  it('keeps a shape\'s hole and moves a shape by its transform', () => {
    const ring = { ...square(0, 0, 100), contours: [square(25, 25, 50)] };
    expect(area(combineShapes([ring], 'union').path)).toBeCloseTo(7500, 0);
    const moved = movedPath(square(0, 0, 10), { anchor: [0, 0], position: [100, 0], scale: [2, 2], rotation: 0 });
    expect(pathBounds(moved)).toMatchObject({ x: 100, y: 0, w: 20, h: 20 });
  });
  it('reads the outline of every kind of shape', () => {
    const reg = builtinRegistry();
    expect(shapeOutline(reg, 'shape.rect', { size: [10, 10], radius: 0 })!.v).toHaveLength(4);
    expect(shapeOutline(reg, 'shape.ellipse', { size: [10, 10] })!.closed).toBe(true);
    expect(shapeOutline(reg, 'shape.star', reg.node('shape.star').props && { size: [10, 10], points: 5, inner: 0.5, roundness: 0 })!.v).toHaveLength(10);
    expect(shapeOutline(reg, 'text', {})).toBeNull();
  });
  it('gives a boolean group its children\'s shapes combined, where they are', () => {
    const doc: any = { schema: 'tramme/1', meta: { title: 'd' }, tokens: {}, assets: {}, root: 'main', compositions: { main: { name: 'main', width: 640, height: 360, fps: 10, duration: 1, order: ['g'], layers: {
      g: { type: 'shape.boolean', children: ['a', 'b'], props: { op: 'subtract' } },
      a: { type: 'shape.rect', transform: { position: [50, 50] }, props: { size: [100, 100] } },
      b: { type: 'shape.rect', transform: { position: [100, 100] }, props: { size: [100, 100] } },
    } } } };
    const g = new Evaluator(doc, builtinRegistry()).layerAt('g', 0);
    expect(area(g.props.$path as any)).toBeCloseTo(7500, 0);
  });
});
