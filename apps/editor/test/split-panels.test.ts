// plan N15: two panels of a split screen swapped, each keeping its place; the sound from one panel.
import { describe, expect, it } from 'vitest';
import { applyOps, type ToolContext, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import { panelAt, soundFromOps, swapPanelsOps } from '../src/split-panels.ts';
import { editorRegistry } from '../src/vocabulary.ts';

const reg = editorRegistry();

async function laid(): Promise<TrammeDoc> {
  const doc = newProject({ name: 'Split', width: 1920, height: 1080, fps: 30, duration: 6 }).doc as TrammeDoc;
  doc.assets.a = { type: 'video', src: 'assets/a.mp4' };
  doc.assets.b = { type: 'image', src: 'assets/b.png' };
  const out = await reg.tool('split-screen').tool.run({ assets: ['a', 'b'], radius: 20 }, { doc, compId: doc.root, time: 0, selection: [], registry: reg } as unknown as ToolContext) as { ops: never[] };
  return applyOps(doc, out.ops).doc;
}

describe('the panels of a split screen', () => {
  it('finds the panel under a point, and swaps two, each keeping its place, size and shape', async () => {
    const doc = await laid(), c = doc.compositions[doc.root];
    expect(panelAt(c, [400, 540])).toBe('split-panel-1');
    expect(panelAt(c, [1500, 540])).toBe('split-panel-2');
    expect(panelAt(c, [1500, 540], 'split-panel-2')).toBeNull();
    const after = applyOps(doc, swapPanelsOps(doc, doc.root, 'split-panel-1', 'split-panel-2')).doc.compositions[doc.root].layers;
    expect(after['split-panel-1'].type).toBe('image');
    expect(after['split-panel-1'].props!.image).toBe('b');
    expect(after['split-panel-1'].props!.video).toBeUndefined();
    expect(after['split-panel-2'].props!.video).toBe('a');
    expect(after['split-panel-1'].transform).toEqual(c.layers['split-panel-1'].transform);
    expect(after['split-panel-1'].masks).toEqual(c.layers['split-panel-1'].masks);
  });

  it('takes the sound from one panel, the others muted', async () => {
    const doc = await laid();
    doc.assets.c = { type: 'video', src: 'assets/c.mp4' };
    const c = doc.compositions[doc.root];
    c.layers['split-panel-2'] = { ...c.layers['split-panel-2'], type: 'video', props: { ...c.layers['split-panel-2'].props, image: undefined, video: 'c', muted: true } };
    const after = applyOps(doc, soundFromOps(doc, doc.root, 'split-panel-2')).doc.compositions[doc.root].layers;
    expect(after['split-panel-1'].props!.muted).toBe(true);
    expect(after['split-panel-2'].props!.muted).toBe(false);
  });
});
