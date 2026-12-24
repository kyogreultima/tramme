// A split screen uses every medium it is given (plan C21): its layout follows the count (2, 3, 4, 6)
// and the film's shape, columns, bands, a grid or a picture in the picture can be asked for, and a
// medium left out is said.
import { describe, expect, it } from 'vitest';
import { applyOps, validate, type Layer, type ToolContext, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import { splitCells } from '../src/recipes.ts';
import { editorRegistry } from '../src/vocabulary.ts';

const reg = editorRegistry();
const film = (w: number, h: number, n: number) => {
  const doc = newProject({ name: 'Split', width: w, height: h, fps: 30, duration: 6 }).doc as TrammeDoc;
  for (let i = 1; i <= n; i++) doc.assets[`m${i}`] = { type: 'image', src: `assets/m${i}.png` };
  return doc;
};
const run = async (doc: TrammeDoc, input: Record<string, unknown>) => {
  const out = await reg.tool('split-screen').tool.run(input, { doc, compId: doc.root, time: 0, selection: [], registry: reg } as unknown as ToolContext) as { ops: never[]; text: string };
  const after = applyOps(doc, out.ops).doc, c = after.compositions[after.root];
  const panels = c.order.map((id) => c.layers[id]).filter((l): l is Layer => l.type === 'image');
  return { after, text: out.text, panels };
};
const end = (l: Layer) => { const p = l.transform!.position as { $k?: { v: number[] }[] } | number[]; return Array.isArray(p) ? p : p.$k!.at(-1)!.v; };

describe('a split screen', () => {
  it('uses the three media it is given, side by side in a landscape film', async () => {
    const { panels, after } = await run(film(1920, 1080, 3), { assets: ['m1', 'm2', 'm3'] });
    expect(panels.map((l) => l.props!.image)).toEqual(['m1', 'm2', 'm3']);
    expect(new Set(panels.map((l) => end(l)[1]))).toEqual(new Set([540]));
    expect(validate(after, reg)).toEqual([]);
  });

  it('lays three in bands in a portrait film, four and six in grids', async () => {
    const three = await run(film(1080, 1920, 3), { assets: ['m1', 'm2', 'm3'] });
    expect(new Set(three.panels.map((l) => end(l)[0]))).toEqual(new Set([540]));
    const four = await run(film(1920, 1080, 4), { assets: ['m1', 'm2', 'm3', 'm4'] });
    expect(new Set(four.panels.map((l) => (l.props!.size as number[]).join('×'))).size).toBe(1);
    expect(new Set(four.panels.map((l) => end(l)[0])).size).toBe(2);
    const six = await run(film(1920, 1080, 6), { assets: ['m1', 'm2', 'm3', 'm4', 'm5', 'm6'] });
    expect([new Set(six.panels.map((l) => end(l)[0])).size, new Set(six.panels.map((l) => end(l)[1])).size]).toEqual([3, 2]);
  });

  it('puts the second in a corner of the first, and says what it left out', async () => {
    const { panels, text } = await run(film(1920, 1080, 3), { assets: ['m1', 'm2', 'm3'], layout: 'pip' });
    expect(panels.map((l) => l.props!.image)).toEqual(['m1', 'm2']);
    expect(panels[0].props!.size).toEqual([1920, 1080]);
    expect((panels[1].props!.size as number[])[0]).toBeLessThan(700);
    expect(text).toMatch(/Left out.*m3/);
    const seven = await run(film(1920, 1080, 7), { assets: ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7'] });
    expect(seven.panels.length).toBe(6);
    expect(seven.text).toMatch(/six at most.*m7/);
  });

  it('keeps every panel inside the picture, the last row of a grid centred', () => {
    for (const [w, h] of [[1920, 1080], [1080, 1920], [1080, 1080]]) for (const n of [2, 3, 4, 5, 6]) {
      const { cells } = splitCells(n, 'auto', w, h, 8);
      expect(cells.length).toBe(n);
      for (const c of cells) expect([c.x - c.w / 2 >= -0.5, c.x + c.w / 2 <= w + 0.5, c.y - c.h / 2 >= -0.5, c.y + c.h / 2 <= h + 0.5]).toEqual([true, true, true, true]);
    }
    const five = splitCells(5, 'grid', 1920, 1080, 0).cells;
    expect(five.slice(3).map((c) => c.x)).toEqual([640, 1280]);
  });
});
