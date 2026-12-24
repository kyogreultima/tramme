// Several selected layers dragged together (plan C13): the same move in the frame, each layer moved
// as seen from its own parent.
import { describe, expect, it } from 'vitest';
import { deltaIn, movedPositions, type Affine } from '../src/move-many.ts';

const I: Affine = [1, 0, 0, 1, 0, 0];
const turned: Affine = [0, 1, -1, 0, 500, 300]; // a parent turned 90° clockwise, moved
const doubled: Affine = [2, 0, 0, 2, 0, 0];

describe('a move of several layers', () => {
  it('moves each by the drag, seen from its parent', () => {
    const out = movedPositions([{ pos0: [100, 100], parent: I }, { pos0: [10, 20], parent: turned }, { pos0: [0, 0], parent: doubled }], [0, 0], [30, 0]);
    expect(out[0]).toEqual([130, 100]);
    // 30 px to the right of the frame is 30 px "down" in a parent turned 90°
    expect(out[1]).toEqual([10, -10]);
    expect(out[2]).toEqual([15, 0]);
  });

  it('keeps to one axis with Shift, and a move and its reverse land where they started', () => {
    expect(movedPositions([{ pos0: [0, 0], parent: I }], [0, 0], [40, 12], true)).toEqual([[40, 0]]);
    const there = movedPositions([{ pos0: [5, 5], parent: turned }], [0, 0], [17, -9]);
    expect(movedPositions([{ pos0: there[0], parent: turned }], [17, -9], [0, 0])).toEqual([[5, 5]]);
    expect(deltaIn([0, 0, 0, 0, 0, 0], [3, 4])).toEqual([0, 0]);
  });
});
