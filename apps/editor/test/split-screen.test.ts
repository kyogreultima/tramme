// A split screen uses every medium it is given (plan C21): its layout follows the count (2, 3, 4, 6)
// and the film's shape, columns, bands, a grid or a picture in the picture can be asked for, and a
// medium left out is said.
import { describe, expect, it } from 'vitest';
import { applyOps, validate, type Layer, type ToolContext, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import { PIP_PLACES, SPLIT_LAYOUTS, splitCells } from '../src/recipes.ts';
import { safeArea } from '@tramme/core';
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

// plan F14.4: eight layouts that fill the frame without overlapping, a picture in the picture in six places, framed or not
describe('the layouts of a split screen', () => {
  it('fill the frame without overlapping, in every shape and count', () => {
    for (const [w, h] of [[1920, 1080], [1080, 1920], [1080, 1080]]) for (const layout of SPLIT_LAYOUTS) for (const n of layout === 'triptych' ? [3] : [2, 3, 4, 5, 6]) {
      const { cells } = splitCells(n, layout, w, h, 8), what = `${layout} ×${n} on ${w}x${h}`;
      expect(cells.length, what).toBe(n);
      for (const c of cells) expect([c.x - c.w / 2 >= -0.5, c.x + c.w / 2 <= w + 0.5, c.y - c.h / 2 >= -0.5, c.y + c.h / 2 <= h + 0.5], what).toEqual([true, true, true, true]);
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const a = cells[i], b = cells[j], ox = Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2), oy = Math.min(a.y + a.h / 2, b.y + b.h / 2) - Math.max(a.y - a.h / 2, b.y - b.h / 2);
        expect(ox > 1 && oy > 1, `${what}: panels ${i + 1} and ${j + 1} overlap`).toBe(false);
      }
      // what is not covered: the gaps, and a grid's shorter last row
      const covered = cells.reduce((sum, c) => sum + c.w * c.h, 0) / (w * h);
      expect(covered, what).toBeGreaterThan(layout === 'grid' || (layout === 'columns' || layout === 'rows') ? 0.5 : 0.93);
    }
  });

  it('give the first panel two thirds of the frame in the main layouts, and the middle of a triptych half', () => {
    const left = splitCells(3, 'mainLeft', 1920, 1080, 0).cells;
    expect(left[0].w).toBe(1280);
    expect(left.slice(1).every((c) => c.x > 1280)).toBe(true);
    const bottom = splitCells(4, 'mainBottom', 1920, 1080, 0).cells;
    expect(bottom[0].y).toBeGreaterThan(540);
    expect(splitCells(3, 'triptych', 1920, 1080, 0).cells[1].w).toBe(960);
  });

  it('put the picture in the picture in six places inside the safe area, with a frame and a shadow as asked', async () => {
    const A = safeArea(1920, 1080), spots = new Set<string>();
    for (const place of PIP_PLACES) {
      const c = splitCells(2, 'pip', 1920, 1080, 8, place).cells[1];
      expect([c.x - c.w / 2 >= A.x - 0.5, c.x + c.w / 2 <= A.x + A.w + 0.5, c.y - c.h / 2 >= A.y - 0.5, c.y + c.h / 2 <= A.y + A.h + 0.5], place).toEqual([true, true, true, true]);
      spots.add(`${c.x},${c.y}`);
    }
    expect(spots.size).toBe(6);
    const framed = await run(film(1920, 1080, 2), { assets: ['m1', 'm2'], layout: 'pip', place: 'topLeft', border: 6 });
    const c = framed.after.compositions[framed.after.root], border = c.layers['split-border'];
    expect((border.props!.size as number[])[0]).toBe((framed.panels[1].props!.size as number[])[0] + 12);
    expect(border.effects?.[0].type).toBe('fx.shadow');
    expect(c.order.indexOf('split-border')).toBeLessThan(c.order.indexOf('split-panel-2'));
    const plain = await run(film(1920, 1080, 2), { assets: ['m1', 'm2'], layout: 'pip', shadow: false });
    expect(plain.panels[1].effects ?? []).toEqual([]);
    expect(plain.after.compositions[plain.after.root].layers['split-border']).toBeUndefined();
  });

  // plan N15
  it('lays a reaction on top of the game in a portrait film', async () => {
    const { panels, after } = await run(film(1080, 1920, 2), { assets: ['m1', 'm2'], layout: 'reaction' });
    const [face, game] = panels;
    expect((face.props!.size as number[])[0]).toBe(1080);
    expect((face.props!.size as number[])[1] / 1920).toBeCloseTo(0.4, 2);
    expect(end(face)[1]).toBeLessThan(end(game)[1]);
    expect((game.props!.size as number[])[1]).toBeGreaterThan((face.props!.size as number[])[1]);
    expect(validate(after, reg)).toEqual([]);
  });

  it('rounds every panel, or makes the picture in the picture a circle, with a frame to match', async () => {
    const rounded = await run(film(1920, 1080, 2), { assets: ['m1', 'm2'], radius: 24 });
    for (const l of rounded.panels) expect(l.masks?.[0]?.id).toBe('panel-shape');
    expect(validate(rounded.after, reg)).toEqual([]);
    const circle = await run(film(1920, 1080, 2), { assets: ['m1', 'm2'], layout: 'pip', shape: 'circle', border: 6 });
    const inset = circle.panels[1], size = inset.props!.size as number[];
    expect(size[0]).toBe(size[1]);
    const path = inset.masks![0].props!.path as { v: number[][]; closed: boolean };
    expect(path.closed).toBe(true);
    expect(path.v).toHaveLength(4);
    expect(Math.max(...path.v.map((v) => Math.hypot(v[0], v[1])))).toBeCloseTo(size[0] / 2, 1);
    const frame = Object.values(circle.after.compositions[circle.after.root].layers).find((l) => l.name === 'Split · border')!;
    expect(frame.props!.radius).toBe(size[0] / 2 + 6);
    expect(circle.panels[0].masks).toBeUndefined();
    expect(validate(circle.after, reg)).toEqual([]);
  });

  it('keeps the sound of the panel asked for, and a shadow under every panel when asked', async () => {
    const doc = film(1920, 1080, 0);
    for (const k of ['v1', 'v2', 'v3']) doc.assets[k] = { type: 'video', src: `assets/${k}.mp4` };
    const out = await reg.tool('split-screen').tool.run({ assets: ['v1', 'v2', 'v3'], sound: 2, shadow: true }, { doc, compId: doc.root, time: 0, selection: [], registry: reg } as unknown as ToolContext) as { ops: never[]; text: string };
    const c = applyOps(doc, out.ops).doc.compositions[doc.root];
    const vids = c.order.map((id) => c.layers[id]).filter((l) => l.type === 'video');
    expect(vids.map((l) => l.props!.muted)).toEqual([true, false, true]);
    expect(vids.every((l) => l.effects?.some((e) => e.type === 'fx.shadow'))).toBe(true);
    expect(out.text).toMatch(/Panel 2 keeps its sound/);
  });
});

