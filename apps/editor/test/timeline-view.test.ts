// Moving around a long timeline (plan L10.1): following the playhead, a zoom keeping a time in place, the chosen clips
// framed, the overview strip's window.

import { describe, expect, it } from 'vitest';
import type { Composition } from '@tramme/core';
import { followScroll, frameSpan, selectionSpan, viewWindow, zoomKeeping } from '../src/timeline-view.ts';

describe('timeline view (plan L10.1)', () => {
  it('follows the playhead a page at a time, continuously, or not', () => {
    expect(followScroll('page', 500, 0, 600)).toBeNull();
    expect(followScroll('page', 590, 0, 600)).toBe(566);
    expect(followScroll('page', 100, 400, 600)).toBe(76);
    expect(followScroll('smooth', 900, 0, 600)).toBe(700);
    expect(followScroll('smooth', 100, 0, 600)).toBeNull();
    expect(followScroll('off', 5000, 0, 600)).toBeNull();
  });
  it('keeps a time at its place on the screen through a zoom', () => {
    // 3 s was 120 px into the view; at 200 px/s with 16 px of padding it is at 616 in the content
    expect(zoomKeeping(3, 120, 200, 16)).toBe(496);
    expect(zoomKeeping(0.1, 300, 50, 16)).toBe(0);
  });
  it('frames the span of the chosen clips', () => {
    const c = { duration: 60, layers: { g: { type: 'group', in: 10, out: 12, children: ['x'] }, x: { type: 'shape.rect', in: 11, out: 14 }, y: { type: 'shape.rect' } } } as unknown as Composition;
    expect(selectionSpan(c, ['g'])).toEqual([10, 14]);
    expect(selectionSpan(c, ['nope'])).toBeNull();
    const f = frameSpan(10, 14, 848, 16, 1200);
    expect(f.pps).toBe(188);
    expect(f.scroll).toBe(1848);
  });
  it('shows the view window as a share of the whole', () => {
    expect(viewWindow(0, 500, 2000)).toEqual([0, 0.25]);
    expect(viewWindow(1900, 500, 2000)).toEqual([0.75, 0.25]);
    expect(viewWindow(0, 3000, 2000)).toEqual([0, 1]);
  });
});
