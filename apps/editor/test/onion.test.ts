// The onion skin of any animated layer (plan L11): the frames around the playhead and their opacity, and a box's
// corners through a matrix.

import { describe, expect, it } from 'vitest';
import { boxPoints, onionTimes } from '../src/onion.ts';

describe('onion skin (plan L11)', () => {
  it('places the ghosts frames apart, fainter further away, inside the layer', () => {
    expect(onionTimes(1, 10, { before: 2, after: 1, step: 2, opacity: 0.6 })).toEqual([
      { t: 0.6, side: -1, opacity: 0.3 }, { t: 0.8, side: -1, opacity: 0.6 }, { t: 1.2, side: 1, opacity: 0.6 },
    ]);
    // the layer starts at 0.9 s and ends at 1.1 s: nothing outside
    expect(onionTimes(1, 10, { before: 3, after: 3, step: 1, opacity: 0.5 }, 0.9, 1.1).map((g) => g.t)).toEqual([0.9]);
    expect(onionTimes(1, 10, { before: 0, after: 0, step: 1, opacity: 0.5 })).toEqual([]);
  });
  it('turns a box into its corners through a matrix', () => {
    expect(boxPoints({ a: 1, b: 0, c: 0, d: 1, e: 10, f: 20 }, { x: -5, y: -5, w: 10, h: 10 })).toEqual([[5, 15], [15, 15], [15, 25], [5, 25]]);
    expect(boxPoints({ a: 0, b: 1, c: -1, d: 0, e: 0, f: 0 }, { x: 0, y: 0, w: 2, h: 1 })).toEqual([[0, 0], [0, 2], [-1, 2], [-1, 0]]);
  });
});
