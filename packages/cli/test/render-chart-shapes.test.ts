// Radar, gauge, waterfall and funnel (plan P4.2) drawn by Chrome and read on their pixels: a radar's points as far
// out as their values, a gauge's arc as long as its share, a waterfall's bars from the running total to the next,
// a funnel's steps as wide as their values. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

describe.skipIf(!CHROME)('radar, gauge, waterfall and funnel', () => {
  let page: AuditPage, units: typeof import('../../../scripts/audit/units.ts');
  beforeAll(async () => { units = await import('../../../scripts/audit/units.ts'); page = await units.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const W = 960, H = 540, CX = W / 2, CY = H / 2;
  const draw = async (name: string, props: Record<string, unknown>) => {
    const doc: any = units.docOf(units.units.find((x) => x.name === name)!, props);
    doc.compositions.main.background = '#000000';
    await page.call('open', doc, { raster: 'cpu' });
    const r = await page.call('still', 2);
    expect(r.errors).toEqual([]);
    return page.pixels(r.url, W, H);
  };
  const red = (px: Uint8Array | number[], x: number, y: number) => { const i = (Math.round(y) * W + Math.round(x)) * 3; return px[i] > 150 && px[i + 1] < 90 && px[i + 2] < 90; };
  const green = (px: Uint8Array | number[], x: number, y: number) => { const i = (Math.round(y) * W + Math.round(x)) * 3; return px[i + 1] > 150 && px[i] < 90 && px[i + 2] < 90; };
  const blue = (px: Uint8Array | number[], x: number, y: number) => { const i = (Math.round(y) * W + Math.round(x)) * 3; return px[i + 2] > 150 && px[i] < 90 && px[i + 1] < 90; };

  it('puts a radar\'s points as far out as their values', async () => {
    const values = [{ label: 'a', v: 10 }, { label: 'b', v: 5 }, { label: 'c', v: 8 }, { label: 'd', v: 2.5 }];
    const px = await draw('chart.radar', { size: [500, 500], values, colors: ['#FF0000'], legend: false, max: 10 });
    // along each axis (up, right, down, left from the centre), the farthest red pixel
    const reach = (dx: number, dy: number) => { let far = 0; for (let d = 0; d < 240; d++) if (red(px, CX + dx * d, CY + dy * d)) far = d; return far; };
    const r = [reach(0, -1), reach(1, 0), reach(0, 1), reach(-1, 0)];
    r.forEach((x, i) => expect(x / r[0]).toBeCloseTo([1, 0.5, 0.8, 0.25][i], 1));
  }, 60_000);

  it('draws a gauge\'s arc as long as its share', async () => {
    const px = await draw('chart.gauge', { size: [600, 360], value: 25, min: 0, max: 100, fill: '#FF0000', unit: '' });
    // the arc's centre line, from the left (0) over the top to the right (1): red up to a quarter
    const r = Math.min(300, 360 * 0.85) * 0.92, thick = r * 0.22, cy = CY + 360 * 0.32, mid = r - thick / 2;
    let last = 0;
    for (let k = 0; k <= 100; k++) { const a = Math.PI * (1 + k / 100); if (red(px, CX + Math.cos(a) * mid, cy + Math.sin(a) * mid)) last = k; }
    expect(last).toBeGreaterThanOrEqual(23);
    expect(last).toBeLessThanOrEqual(26);
  }, 60_000);

  it('draws a waterfall\'s bars from the running total to the next, and its total', async () => {
    const values = [{ label: 'a', value: 100 }, { label: 'b', value: 50 }, { label: 'c', value: -30 }];
    const px = await draw('chart.waterfall', { size: [800, 440], values, rise: '#00FF00', fall: '#FF0000', sum: '#0000FF', showValues: false });
    // each bar's top and bottom in its slot's middle
    const span = (x: number, pick: typeof red) => { let a = -1, b = -1; for (let y = 0; y < H; y++) if (pick(px, x, y)) { if (a < 0) a = y; b = y; } return [a, b]; };
    const slot = 800 / 4, x = (i: number) => CX - 400 + slot * (i + 0.5);
    const [a0, b0] = span(x(0), green), [a1, b1] = span(x(1), green), [a2, b2] = span(x(2), red), [a3, b3] = span(x(3), blue);
    const unit = (b0 - a0) / 100;
    // b rises from 100 to 150, c falls from 150 to 120, the total stands at 120 from the base
    expect(Math.abs(b1 - a0)).toBeLessThan(3);
    expect((b1 - a1) / unit).toBeCloseTo(50, -1);
    expect(Math.abs(a2 - a1)).toBeLessThan(3);
    expect((b2 - a2) / unit).toBeCloseTo(30, -1);
    expect(Math.abs(b3 - b0)).toBeLessThan(3);
    expect((b3 - a3) / unit).toBeCloseTo(120, -1);
  }, 60_000);

  it('draws a funnel\'s steps as wide as their values', async () => {
    const values = [{ label: 'a', value: 1000 }, { label: 'b', value: 500 }, { label: 'c', value: 250 }];
    const px = await draw('chart.funnel', { size: [800, 450], values, fill: '#FF0000', percents: false });
    const row = 450 / 3, width = (i: number) => { const y = CY - 225 + row * (i + 0.5); let n = 0; for (let x = 0; x < W; x++) if (red(px, x, y)) n++; return n; };
    const ws = [width(0), width(1), width(2)];
    expect(ws[1] / ws[0]).toBeCloseTo(0.5, 1);
    expect(ws[2] / ws[0]).toBeCloseTo(0.25, 1);
  }, 60_000);
});
