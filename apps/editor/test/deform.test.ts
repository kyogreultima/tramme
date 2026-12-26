// Deforming in the picture (plan K16): resized by a corner about the anchor or the middle, in proportion by kind, flipped.

import { describe, expect, it } from 'vitest';
import { cornerResize, flipped, keepsProportion } from '../src/deform.ts';
import { editorRegistry } from '../src/vocabulary.ts';

describe('deforming in the picture (plan K16)', () => {
  const base = { centre: [0, 0] as [number, number], anchor: [0, 0] as [number, number], scale: [1, 1] as [number, number], rotation: 0, position: [500, 300] as [number, number] };
  it('scales about the anchor, the position kept', () => {
    // a 200×100 box centred on its anchor: the bottom right corner (100, 50) dragged to (200, 75)
    const r = cornerResize({ ...base, q: [200, 75], corner: [100, 50], fromCentre: false, proportional: false });
    expect(r).toEqual({ scale: [2, 1.5], position: [500, 300] });
  });
  it('keeps the middle in place with Alt, even when the anchor is at a corner', () => {
    // the anchor at the top left (-100, -50): the middle is 100, 50 from it
    const o = { ...base, anchor: [-100, -50] as [number, number], q: [300, 150] as [number, number], corner: [100, 50] as [number, number], fromCentre: true, proportional: false };
    const r = cornerResize(o);
    // the corner 100, 50 from the middle reaches 300, 100 from it: twice as large
    expect(r.scale).toEqual([2, 2]);
    // the middle stays where it was: 500 + 100, 300 + 50 in the world, before and after
    const mid = (s: [number, number], p: [number, number]) => [p[0] + s[0] * (0 - -100), p[1] + s[1] * (0 - -50)];
    expect(mid(r.scale, r.position)).toEqual(mid([1, 1], [500, 300]));
  });
  it('keeps a picture in proportion unless Shift, a shape only with Shift', () => {
    expect([keepsProportion('image', false), keepsProportion('image', true), keepsProportion('shape.rect', false), keepsProportion('shape.rect', true)]).toEqual([true, false, false, true]);
    const r = cornerResize({ ...base, q: [300, 60], corner: [100, 50], fromCentre: false, proportional: true });
    expect(r.scale).toEqual([3, 3]);
  });
  it('flips across an axis', () => {
    expect(flipped([1, 2], 'x')).toEqual([-1, 2]);
    expect(flipped([1, 2], 'y')).toEqual([1, -2]);
  });
  it('lets a set corner pin be dragged by its corners, in the composition\'s pixels', () => {
    const pin = editorRegistry().effect('fx.pin');
    expect(pin.handles!({ tl: [0, 0], tr: [0, 0], br: [0, 0], bl: [0, 0] } as never)).toEqual([]);
    const hs = pin.handles!({ tl: [10, 10], tr: [110, 0], br: [120, 90], bl: [0, 100] } as never);
    expect(hs.map((h) => [h.prop, h.space])).toEqual([['tl', 'composition'], ['tr', 'composition'], ['br', 'composition'], ['bl', 'composition']]);
    expect(hs[2].at).toEqual([120, 90]);
  });
});
