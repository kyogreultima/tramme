// Camera and depth (plan K17): the views from above and the side, each layer's blur, the camera moved and zoomed.

import { describe, expect, it } from 'vitest';
import { blurAt, CAMERA_DEFAULTS, depthView, pannedBy, zoomedBy } from '../src/depth-view.ts';

describe('camera and depth (plan K17)', () => {
  const cam = { ...CAMERA_DEFAULTS, focus: 500, blur: 10 };
  const items = [{ id: 'near', x0: 100, x1: 300, y0: 0, y1: 100, depth: 0 }, { id: 'far', x0: 500, x1: 900, y0: 0, y1: 100, depth: 1500 }];
  it('blurs a layer by its distance from the focus', () => {
    expect(blurAt(cam, 500)).toBe(0);
    expect(blurAt(cam, 1500)).toBe(10);
    expect(blurAt(cam, 0)).toBe(5);
    expect(blurAt(CAMERA_DEFAULTS, 2000)).toBe(0);
  });
  it('lays the layers out by depth, further up the further away, the camera below them', () => {
    const v = depthView(items, cam, [1920, 1080], 'x', [220, 150]);
    const [near, far] = v.layers;
    expect(far.a[1]).toBeLessThan(near.a[1]);
    expect(v.camera[1]).toBeGreaterThan(near.a[1]);
    // a depth read back from where it is drawn
    expect(Math.round(v.fromView(0, far.a[1]))).toBe(1500);
    // what the camera frames widens behind the screen
    const width = (d: number) => Math.abs(v.frame[1][1][0] - v.frame[0][1][0]) * (d ? 1 : 1);
    expect(width(1)).toBeGreaterThan(Math.abs(v.screen[1][0] - v.screen[0][0]));
    expect(near.blur).toBe(5);
  });
  it('moves the camera so the picture follows the pointer, and zooms it within bounds', () => {
    expect(pannedBy({ ...CAMERA_DEFAULTS, zoom: 2 }, [100, -40])).toEqual([-50, 20]);
    expect(zoomedBy(CAMERA_DEFAULTS, 1.5)).toBe(1.5);
    expect(zoomedBy(CAMERA_DEFAULTS, 1000)).toBe(20);
  });
});
