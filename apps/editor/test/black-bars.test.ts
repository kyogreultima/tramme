// plan N16.4: the picture inside black bars enlarged to fill its layer, the layer keeping its place and outline.
import { describe, expect, it } from 'vitest';
import { applyOps, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import { barsOps } from '../src/black-bars.ts';
import { passesFor } from '../src/longtools.ts';

const film = (): TrammeDoc => {
  const doc = newProject({ name: 'Bars', width: 1920, height: 1080, fps: 25, duration: 4 }).doc as TrammeDoc;
  doc.assets.v = { type: 'video', src: 'assets/v.mp4' };
  const c = doc.compositions[doc.root];
  c.layers.v = { type: 'video', transform: { position: [960, 540] }, props: { video: 'v', size: [1920, 1080] } };
  c.order = ['v'];
  return doc;
};

describe('black bars taken away', () => {
  it('enlarges the picture so a 2.39:1 film inside 16:9 fills the frame', () => {
    const doc = film(), bars = { top: 0.128, bottom: 0.128, left: 0, right: 0 };
    const l = applyOps(doc, barsOps(doc, doc.root, 'v', bars)).doc.compositions[doc.root].layers.v;
    const k = 1 / (1 - 0.256);
    expect(l.props!.size).toEqual([+(1920 * k).toFixed(2), +(1080 * k).toFixed(2)]);
    expect(l.transform!.position).toEqual([960, 540]);
    const mask = l.masks![0].props!.path as { v: number[][] };
    expect(mask.v[0]).toEqual([-960, -540]);
    expect(mask.v[2]).toEqual([960, 540]);
  });

  it('moves the picture when the bars are not even, the outline staying in place', () => {
    const doc = film(), bars = { top: 0.2, bottom: 0, left: 0, right: 0 };
    const l = applyOps(doc, barsOps(doc, doc.root, 'v', bars)).doc.compositions[doc.root].layers.v;
    const k = 1 / 0.8, off = 0.1 * 1080 * k;
    expect(l.transform!.position).toEqual([960, +(540 - off).toFixed(2)]);
    const mask = l.masks![0].props!.path as { v: number[][] };
    // the mask, in the layer's own frame, sits back where the frame was on screen
    expect(mask.v[0][1] + (l.transform!.position as number[])[1]).toBeCloseTo(0, 1);
  });

  it('leaves a picture without bars, or a turned layer, as it is', () => {
    const doc = film();
    expect(barsOps(doc, doc.root, 'v', { top: 0, bottom: 0, left: 0, right: 0 })).toEqual([]);
    doc.compositions[doc.root].layers.v.transform!.rotation = 10;
    expect(barsOps(doc, doc.root, 'v', { top: 0.1, bottom: 0.1, left: 0, right: 0 })).toEqual([]);
  });
});

describe('enlarging in steps', () => {
  it('makes 4 and 8 times in steps of 2 (plan N16.1)', () => {
    expect([2, 4, 8, 3, 16].map(passesFor)).toEqual([1, 2, 3, 2, 3]);
  });
});
