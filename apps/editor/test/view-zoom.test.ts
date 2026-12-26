// The picture's view (plan K11): the zoom about the pointer, its steps, a box framed, and the keys read by their place.

import { describe, expect, it } from 'vitest';
import { clampZoom, frameBoxView, panAbout, viewKey, zoomStep, MAX_ZOOM } from '../src/view-zoom.ts';

const key = (code: string, o: { key?: string; ctrl?: boolean; shift?: boolean; alt?: boolean } = {}) => ({ key: o.key ?? '', code, ctrlKey: !!o.ctrl, metaKey: false, shiftKey: !!o.shift, altKey: !!o.alt });

describe('the view (plan K11)', () => {
  it('keeps the point under the pointer where it is', () => {
    // a 1000×500 picture at scale 0.5 with its corner at (100, 50); the pointer at (350, 175) is the picture's (500, 250)
    const origin = (w: number, h: number): [number, number] => [(1200 - w) / 2, (700 - h) / 2];
    const pan = panAbout([350, 175], 0.5, 2, 100, 50, origin(2000, 1000));
    const left = origin(2000, 1000)[0] + pan[0], top = origin(2000, 1000)[1] + pan[1];
    expect([left + 500 * 2, top + 250 * 2]).toEqual([350, 175]);
  });
  it('goes by steps up to 3200 %', () => {
    expect(zoomStep(1, 1)).toBe(1.5);
    expect(zoomStep(1, -1)).toBe(0.75);
    expect(zoomStep(0.9, 1)).toBe(1);
    expect(zoomStep(32, 1)).toBe(MAX_ZOOM);
    expect(clampZoom(100)).toBe(32);
  });
  it('frames a box in the middle of the room, with a margin', () => {
    const origin = (w: number, h: number): [number, number] => [(1000 - w) / 2, (600 - h) / 2];
    const v = frameBoxView({ x: 100, y: 100, w: 200, h: 100 }, [1920, 1080], { w: 1000, h: 600, mid: [500, 300] }, origin);
    expect(v.scale).toBeCloseTo(4, 6);
    const o = origin(1920 * v.scale, 1080 * v.scale);
    expect([o[0] + v.pan[0] + 200 * v.scale, o[1] + v.pan[1] + 150 * v.scale]).toEqual([500, 300]);
  });
  it('reads its keys by their place, on any layout', () => {
    // Shift+1 on a French keyboard types 1, on an English one !
    expect(viewKey(key('Digit1', { key: '!', shift: true }))).toBe('fit');
    expect(viewKey(key('Digit1', { key: '1', shift: true }))).toBe('fit');
    expect(viewKey(key('Digit2', { key: '2', shift: true }))).toBe('selection');
    expect(viewKey(key('Digit0', { key: 'à', ctrl: true }))).toBe('actual');
    expect(viewKey(key('Equal', { key: '=', ctrl: true }))).toBe('in');
    expect(viewKey(key('NumpadSubtract', { key: '-', ctrl: true }))).toBe('out');
    expect(viewKey(key('Digit1', { key: '&' }))).toBeNull();
    expect(viewKey(key('Digit0', { key: '0', ctrl: true, alt: true }))).toBeNull();
  });
});
