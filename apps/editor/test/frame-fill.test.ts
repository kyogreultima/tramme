// plan F10.2: what is dropped on a mockup frame finds the frame, and covers its screen through the frame's pack
import { describe, expect, it } from 'vitest';
import { applyOps } from '@tramme/core';
import { newProject } from '@tramme/project';
import * as walkthrough from '../../../plugins/walkthrough.js';
import { fillFrameOps, fillsScreen, frameUnder } from '../src/frame-fill.ts';
import { editorRegistry } from '../src/vocabulary.ts';

const reg = editorRegistry().use(walkthrough as never, 'walkthrough.js');

describe('a drop on a mockup frame', () => {
  it('finds the frame from the device layer, from any layer inside a frame built in parts, and nothing elsewhere', async () => {
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 6 });
    doc.assets.shot = { type: 'image', src: 'assets/shot.png' } as never;
    const c = doc.compositions[doc.root];
    c.layers.phone = { type: 'ui.device', transform: { position: [960, 540] }, props: { device: 'phone', size: [400, 800] } } as never;
    c.layers.box = { type: 'shape.rect', props: { size: [10, 10] } } as never;
    c.order.push('phone', 'box');
    expect(frameUnder(c, 'phone')).toBe('phone');
    expect(frameUnder(c, 'box')).toBeNull();
    expect(frameUnder(c, null)).toBeNull();
    const r = await fillFrameOps(doc, doc.root, 'phone', 'shot', reg);
    const next = applyOps(doc, r!.ops).doc, n = next.compositions[next.root];
    const media = n.layers[n.layers[n.layers.phone.children![2]].children![0]];
    expect(media).toMatchObject({ type: 'image', props: { image: 'shot' } });
    // a layer inside the frame now built: the frame
    expect(frameUnder(n, n.layers[n.layers.phone.children![2]].children![0])).toBe('phone');
    expect(frameUnder(n, n.layers.phone.children![3])).toBe('phone');
    expect(fillsScreen(doc, doc.root, 'shot')).toBe(true);
    expect(fillsScreen(doc, doc.root, doc.root)).toBe(false);
    expect(await fillFrameOps(doc, doc.root, 'phone', 'nope', reg)).toBeNull();
  });
});
