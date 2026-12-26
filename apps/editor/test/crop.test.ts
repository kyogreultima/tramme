// Cropping in the picture (plan K10): where the whole picture sits, the frame dragged inside it free or at a ratio, the
// picture slid under it, and the props that keep the picture still once the frame changes.

import { describe, expect, it } from 'vitest';
import { applyOps, type TrammeDoc } from '@tramme/core';
import { cropOps, cropResult, croppable, dragFrame, frameAtRatio, frameBox, panPicture, pictureBox, type CropProps } from '../src/crop.ts';

const near = (a: object, b: object, d = 1e-6) => { for (const [k, v] of Object.entries(b)) expect(Math.abs((a as Record<string, number>)[k] - v), k).toBeLessThan(d); };

describe('cropping in the picture (plan K10)', () => {
  const img: CropProps = { size: [400, 400], fit: 'cover', focus: [0.5, 0.5], zoom: 1, offset: [0, 0], box: null };
  it('lays the whole picture out as the nodes draw it', () => {
    // a 800×400 picture covering a 400×400 frame: scaled to 400 high, centred
    near(pictureBox('image', img, 800, 400), { x: -400, y: -200, w: 800, h: 400 });
    near(pictureBox('image', { ...img, fit: 'contain' }, 800, 400), { x: -200, y: -100, w: 400, h: 200 });
    near(pictureBox('video', { size: [400, 400], fit: 'cover', focus: [0, 0.5] }, 800, 400), { x: -200, y: -200, w: 800, h: 400 });
    expect([croppable('image', { fit: 'fill' }), croppable('video', { fit: 'contain' }), croppable('video', {}), croppable('image', { fit: 'contain' })]).toEqual([false, false, true, true]);
  });
  it('drags the frame inside the picture, free or keeping a ratio', () => {
    const pic = { x: -400, y: -200, w: 800, h: 400 }, f = frameBox([400, 400]);
    near(dragFrame(f, 'e', [100, 0], pic, null), { x: -200, y: -200, w: 500, h: 400 });
    // no further than the picture's edge
    near(dragFrame(f, 'n', [0, -50], pic, null), { x: -200, y: -200, w: 400, h: 400 });
    near(dragFrame(f, 'w', [500, 0], pic, null), { x: 192, y: -200, w: 8, h: 400 });
    // a corner at 16:9 from the opposite corner, the height kept inside the picture
    const r = dragFrame(f, 'se', [-100, -200], pic, 16 / 9);
    expect(r.w / r.h).toBeCloseTo(16 / 9, 6); expect([r.x, r.y]).toEqual([-200, -200]);
    near(frameAtRatio(f, pic, 16 / 9), { w: 400 * 16 / 9, h: 400 }, 1e-6);
  });
  it('slides the picture under the frame, never uncovering it', () => {
    const pic = { x: -400, y: -200, w: 800, h: 400 }, f = frameBox([400, 400]);
    near(panPicture(pic, [150, 30], f), { x: -250, y: -200 });
    near(panPicture(pic, [400, 0], f), { x: -200 });
  });
  it('keeps the picture where it was: an image by its zoom and focus, the layer moved to the frame\'s middle', () => {
    const pic = pictureBox('image', img, 800, 400), frame = { x: 0, y: -100, w: 200, h: 200 };
    const r = cropResult('image', img, pic, frame, 800, 400);
    expect(r.shift).toEqual([100, 0]);
    const after = { ...img, ...(r.props as Partial<CropProps>) } as CropProps;
    // the same picture, seen from the new frame's middle
    near(pictureBox('image', after, 800, 400), { x: pic.x - 100, y: pic.y, w: 800, h: 400 });
    const doc = { schema: 'tramme/1', meta: { title: 'c' }, root: 'm', tokens: {}, assets: {}, compositions: { m: { name: 'M', width: 100, height: 100, fps: 10, duration: 1, order: ['i'], layers: { i: { type: 'image', transform: { position: [500, 300], rotation: 90, scale: [2, 2] } } } } } } as unknown as TrammeDoc;
    const d = applyOps(doc, cropOps(doc, 'm', 'i', r, { t: 0, position: [500, 300], rotation: 90, scale: [2, 2] })).doc;
    const l = d.compositions.m.layers.i;
    expect(l.props!.size).toEqual([200, 200]);
    // 100 px right in the layer, turned a quarter and doubled: 200 px down
    expect((l.transform!.position as number[]).map((x) => Math.round(x))).toEqual([500, 500]);
  });
  it('fills a video\'s new frame with its middle on the same point', () => {
    const v: CropProps = { size: [400, 400], fit: 'cover', focus: [0.5, 0.5] };
    const pic = pictureBox('video', v, 800, 400), r = cropResult('video', v, pic, { x: -200, y: -200, w: 200, h: 400 }, 800, 400);
    expect(r.props).toEqual({ size: [200, 400], focus: [0.375, 0.5] });
    expect(r.shift).toEqual([-100, 0]);
  });
});
