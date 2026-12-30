// plan P6: data in motion, read on the pixels of the drawn chart
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

describe.skipIf(!CHROME)('data in motion (plan P6)', () => {
  let page: AuditPage, units: typeof import('../../../scripts/audit/units.ts');
  beforeAll(async () => { units = await import('../../../scripts/audit/units.ts'); page = await units.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const W = 960, H = 540;
  const shot = async (type: string, props: any, t = 3) => {
    const doc: any = units.docOf(units.units.find((x) => x.name === type)!, { size: [800, 440], ...props });
    doc.compositions.main.background = '#000000';
    await page.call('open', doc, { raster: 'cpu' });
    const r = await page.call('still', t);
    expect(r.errors).toEqual([]);
    return page.pixels(r.url, W, H);
  };
  const red = (px: ArrayLike<number>, x: number, y: number) => { const i = (y * W + x) * 3; return px[i] > 150 && px[i + 1] < 90 && px[i + 2] < 90; };
  const height = (px: ArrayLike<number>, x: number) => { let n = 0; for (let y = 0; y < H; y++) if (red(px, x, y)) n++; return n; };
  const bars = { fill: '#FF0000', showValues: false, showGrid: false };

  it('slides each bar to its next value as « Change » runs', async () => {
    const values = [{ label: 'a', value: 40 }, { label: 'b', value: 100 }];
    const then = [{ label: 'a', value: 80 }, { label: 'b', value: 100 }];
    const before = height(await shot('chart.bar', { ...bars, values }), 280);
    const after = height(await shot('chart.bar', { ...bars, values, thenValues: then, change: 1 }), 280);
    const half = height(await shot('chart.bar', { ...bars, values, thenValues: then, change: 0.5 }), 280);
    expect(after / before).toBeCloseTo(2, 1);
    // halfway in time is past halfway in height: the change eases out
    expect(half).toBeGreaterThan((before + after) / 2);
    expect(half).toBeLessThan(after);
  }, 90_000);

  it('turns the bars into a donut', async () => {
    const px = await shot('chart.bar', { ...bars, values: [{ label: 'a', value: 50 }, { label: 'b', value: 50 }], toDonut: 1 });
    // the ring: lit at the top and the bottom of a circle round the centre, the centre dark
    const r = 440 / 2 - 440 * 0.06, mid = r * (1 - 0.16);
    const lit = (x: number, y: number) => { const i = (Math.round(y) * W + Math.round(x)) * 3; return px[i] + px[i + 1] + px[i + 2] > 150; };
    expect(lit(480, 270 - mid)).toBe(true);
    expect(lit(480, 270 + mid)).toBe(true);
    expect(lit(480, 270)).toBe(false);
  }, 60_000);

  it('dims all but the label put forward', async () => {
    const values = [{ label: 'a', value: 100 }, { label: 'b', value: 100 }];
    const px = await shot('chart.bar', { ...bars, values, focus: 'b', focusAmount: 1 });
    const at = (x: number) => { let m = 0; for (let y = 0; y < H; y++) m = Math.max(m, px[(y * W + x) * 3]); return m; };
    expect(at(680)).toBeGreaterThan(230);
    expect(at(280)).toBeLessThan(80);
  }, 60_000);

  it('zooms the line on a period', async () => {
    const values = [0, 0, 0, 0, 100];
    const lit = (px: ArrayLike<number>, x0: number, x1: number) => { let n = 0; for (let y = 0; y < 430; y++) for (let x = x0; x < x1; x++) { const i = (y * W + x) * 3; if (px[i] > 150 && px[i + 1] < 90) n++; } return n; };
    // the whole line: the rise in its last quarter, above the flat start (y < 430); zoomed on points 1 to 3, the rise slides off the plot
    const whole = await shot('chart.line', { values, fill: '#FF0000', area: false, dots: false, drawFor: 0.2, max: 100 });
    const zoomed = await shot('chart.line', { values, fill: '#FF0000', area: false, dots: false, drawFor: 0.2, max: 100, zoomTo: 3 });
    expect(lit(whole, 700, 860)).toBeGreaterThan(200);
    expect(lit(zoomed, 700, 860)).toBeLessThan(lit(whole, 700, 860) / 4);
  }, 60_000);
});
