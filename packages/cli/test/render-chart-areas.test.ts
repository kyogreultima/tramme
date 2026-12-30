// Heat map, calendar, treemap and bubbles (plan P4.3) drawn by Chrome and read on their pixels: the heat map's
// cells brighter as their values grow, the calendar's days in their week and weekday, the treemap's areas as large
// as their values, the bubbles' areas too. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

describe.skipIf(!CHROME)('heat map, calendar, treemap and bubbles', () => {
  let page: AuditPage, units: typeof import('../../../scripts/audit/units.ts');
  beforeAll(async () => { units = await import('../../../scripts/audit/units.ts'); page = await units.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const W = 960, H = 540;
  const draw = async (name: string, props: Record<string, unknown>) => {
    const doc: any = units.docOf(units.units.find((x) => x.name === name)!, props);
    doc.compositions.main.background = '#000000';
    await page.call('open', doc, { raster: 'cpu' });
    const r = await page.call('still', 2);
    expect(r.errors).toEqual([]);
    return page.pixels(r.url, W, H);
  };
  const count = (px: Uint8Array | number[], pick: (r: number, g: number, b: number) => boolean) => { let n = 0; for (let i = 0; i < W * H; i++) if (pick(px[i * 3], px[i * 3 + 1], px[i * 3 + 2])) n++; return n; };
  const near = (c: [number, number, number]) => (r: number, g: number, b: number) => Math.abs(r - c[0]) < 12 && Math.abs(g - c[1]) < 12 && Math.abs(b - c[2]) < 12;

  it('brightens the heat map\'s cells with their values', async () => {
    const values = [{ label: 'x', a: 0, b: 5 }, { label: 'y', a: 10, b: 2.5 }];
    const px = await draw('chart.heatmap', { size: [800, 440], values, low: '#000000', high: '#FF0000', showValues: false });
    // four cells: their red the share of the range they hold
    const at = (x: number, y: number) => px[(y * W + x) * 3];
    const left = 80 + Math.min(800 * 0.25, 2 * Math.round(440 * 0.04) * 0.62), topH = Math.round(440 * 0.04) * 1.8;
    const cw = (880 - left) / 2, ch = (440 - topH) / 2, y0 = 50 + topH;
    const cell = (i: number, j: number) => at(Math.round(left + cw * (j + 0.5)), Math.round(y0 + ch * (i + 0.5)));
    expect(cell(0, 0)).toBeLessThan(10);
    expect(cell(1, 0)).toBeGreaterThan(245);
    expect(cell(0, 1) / 255).toBeCloseTo(0.5, 1);
    expect(cell(1, 1) / 255).toBeCloseTo(0.25, 1);
  }, 60_000);

  it('gives each day of the calendar its cell', async () => {
    const values = [{ date: '2025-01-06', value: 1 }, { date: '2025-01-08', value: 1 }, { date: '2025-01-19', value: 1 }, { date: '2025-02-03', value: 1 }];
    const px = await draw('chart.calendar', { size: [900, 220], values, low: '#00FF00', high: '#00FF00' });
    // four cells of one colour, each a square of the same size
    const green = count(px, near([0, 255, 0]));
    const weeks = 5, size = Math.round(Math.min(900 / weeks, 220 / 8) * 0.7), cell = Math.min((900 - size * 2.2) / weeks, (220 - size * 1.6) / 7);
    expect(green / ((cell - 2) ** 2)).toBeCloseTo(4, 0);
  }, 60_000);

  it('makes the treemap\'s and the bubbles\' areas as large as their values', async () => {
    const values = [{ label: '', value: 6 }, { label: '', value: 3 }, { label: '', value: 1 }];
    const colors = ['#FF0000', '#00FF00', '#0000FF'];
    const tree = await draw('chart.treemap', { size: [800, 400], values, colors });
    const t = [count(tree, near([255, 0, 0])), count(tree, near([0, 255, 0])), count(tree, near([0, 0, 255]))];
    expect(t[1] / t[0]).toBeCloseTo(0.5, 1);
    expect(t[2] / t[0]).toBeCloseTo(1 / 6, 1);
    const bubbles = await draw('chart.bubbles', { size: [600, 440], values, colors });
    const b = [count(bubbles, near([255, 0, 0])), count(bubbles, near([0, 255, 0])), count(bubbles, near([0, 0, 255]))];
    expect(b[1] / b[0]).toBeCloseTo(0.5, 1);
    expect(b[2] / b[0]).toBeCloseTo(1 / 6, 1);
  }, 60_000);
});
