// A shape with a fill and a stroke fading (plan B10): drawn whole, then laid down at its opacity, so
// the inner half of its stroke no longer shows the fill through. A shape of one coat is drawn
// straight, as before. Contributors without Chrome skip the pictures.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { builtinRegistry } from '@tramme/nodes';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

describe('which nodes lay one coat', () => {
  const reg = builtinRegistry();
  const flat = (type: string, props: Record<string, unknown>) => { const f = reg.node(type).flat; return typeof f === 'function' ? f(props as never) : !!f; };
  it('tells a fill or a stroke alone from both', () => {
    expect(flat('shape.rect', { fill: '#FFF', stroke: null, strokeWidth: 2 })).toBe(true);
    expect(flat('shape.rect', { fill: null, stroke: '#F00', strokeWidth: 2 })).toBe(true);
    expect(flat('shape.rect', { fill: '#FFF', stroke: '#F00', strokeWidth: 0 })).toBe(true);
    expect(flat('shape.ellipse', { fill: '#FFF', stroke: '#F00', strokeWidth: 4 })).toBe(false);
    expect(flat('text', {})).toBe(true);
    expect(flat('image', {})).toBe(true);
  });
});

const W = 160, H = 90;
const doc = (stroke: string | null) => ({
  schema: 'tramme/1', meta: { title: 'fade' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 1, background: '#000000', motionBlur: { samples: 1, shutter: 0 },
    layers: { sq: { type: 'shape.rect', transform: { position: [80, 45], opacity: 0.5 }, props: { size: [80, 60], fill: '#FFFFFF', stroke, strokeWidth: 20 } } }, order: ['sq'] } },
});

describe.skipIf(!CHROME)('a shape fading', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const at = async (d: unknown, pts: [number, number][]) => {
    await page.call('open', d, { raster: 'cpu' });
    const r = await page.call('still', 0.5);
    expect(r.errors).toEqual([]);
    const px = await page.pixels(r.url, W, H);
    return pts.map(([x, y]) => [...px.subarray((y * W + x) * 3, (y * W + x) * 3 + 3)]);
  };

  it('shows its stroke in one tint, inside and outside the outline', async () => {
    // the outline at x = 40: its stroke from 30 to 50; the fill's middle at 80
    const [outer, inner, middle] = await at(doc('#FF0000'), [[34, 45], [46, 45], [80, 45]]);
    for (const c of [outer, inner]) c.forEach((v, i) => expect(Math.abs(v - [128, 0, 0][i])).toBeLessThanOrEqual(2));
    middle.forEach((v) => expect(Math.abs(v - 128)).toBeLessThanOrEqual(2));
  }, 60_000);

  it('draws a fill alone as before', async () => {
    const [middle] = await at(doc(null), [[80, 45]]);
    middle.forEach((v) => expect(Math.abs(v - 128)).toBeLessThanOrEqual(2));
  }, 60_000);

  /** two overlapping squares in a group at 50 %: red under, blue over */
  const grouped = (isolate: boolean) => ({
    schema: 'tramme/1', meta: { title: 'group' }, tokens: {}, assets: {}, root: 'main',
    compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 1, background: '#000000', motionBlur: { samples: 1, shutter: 0 },
      layers: {
        r: { type: 'shape.rect', transform: { position: [70, 45] }, props: { size: [40, 40], fill: '#FF0000' } },
        b: { type: 'shape.rect', transform: { position: [90, 45] }, props: { size: [40, 40], fill: '#0000FF' } },
        g: { type: 'group', transform: { opacity: 0.5 }, props: { isolate }, children: ['r', 'b'] },
      }, order: ['g'] } },
  });

  it('blends a group as one when asked: where its squares overlap, only the one on top', async () => {
    const [one] = await at(grouped(true), [[80, 45]]);
    [0, 0, 128].forEach((v, i) => expect(Math.abs(one[i] - v)).toBeLessThanOrEqual(2));
    // by default (decision DEC-4), each child takes the opacity: the red shows under the blue
    const [each] = await at(grouped(false), [[80, 45]]);
    expect(each[0]).toBeGreaterThan(40);
  }, 60_000);
});
