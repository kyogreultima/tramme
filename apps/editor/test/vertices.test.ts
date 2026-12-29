import { describe, expect, it } from 'vitest';
import { alignVertices, isCorner, moveVertices, pickedOn, pickedVertices, pickVertex, placeVertex, removeVertices, toggleSmooth } from '../src/vertices.ts';
import type { PathValue } from '@tramme/core';

const sq: PathValue = { v: [[0, 0], [100, 10], [110, 100], [0, 90]], closed: true };

describe('vertices chosen on a path (plan J7.2)', () => {
  it('picks one, adds and takes out with Shift', () => {
    pickVertex('a', 'path', 1);
    pickVertex('a', 'path', 3, true);
    expect(pickedOn('a', 'path')).toEqual([1, 3]);
    pickVertex('a', 'path', 1, true);
    expect(pickedOn('a', 'path')).toEqual([3]);
    expect(pickedOn('b', 'path')).toEqual([]);
    pickVertex('a', 'path', 0);
    expect(pickedVertices.value?.list).toEqual([0]);
  });
  it('moves, places, aligns and takes out', () => {
    expect(moveVertices(sq, [0, 1], [5, 5]).v.slice(0, 2)).toEqual([[5, 5], [105, 15]]);
    expect(placeVertex(sq, 2, [120, 120]).v[2]).toEqual([120, 120]);
    expect(alignVertices(sq, [0, 1], 'top').v.slice(0, 2).map((p) => p[1])).toEqual([0, 0]);
    expect(alignVertices(sq, [1, 2], 'right').v.slice(1, 3).map((p) => p[0])).toEqual([110, 110]);
    expect(alignVertices(sq, [0, 2], 'center').v.map((p) => p[0])).toEqual([55, 100, 55, 0]);
    expect(removeVertices(sq, [0, 2]).v).toEqual([[100, 10], [0, 90]]);
  });
  it('turns a corner smooth and back', () => {
    expect(isCorner(sq, 1)).toBe(true);
    const s = toggleSmooth(sq, 1);
    expect(s.o?.[1]).toEqual([18.3, 16.7]);
    expect(s.i?.[1]).toEqual([-18.3, -16.7]);
    expect(isCorner(toggleSmooth(s, 1), 1)).toBe(true);
  });
});
