// Sankey, Gantt and bump chart (plan P4.5) drawn by Chrome and read on their pixels: the Sankey's nodes as tall as
// their flows, the Gantt's bars from their start to their end, the bump chart's points at their ranks. Contributors
// without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

describe.skipIf(!CHROME)('Sankey, Gantt and bump chart', () => {
  let page: AuditPage, units: typeof import('../../../scripts/audit/units.ts');
  beforeAll(async () => { units = await import('../../../scripts/audit/units.ts'); page = await units.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const W = 960, H = 540;
  const draw = async (name: string, props: Record<string, unknown>) => {
    const doc: any = units.docOf(units.units.find((x) => x.name === name)!, props);
    doc.compositions.main.background = '#000000';
    await page.call('open', doc, { raster: 'cpu' });
    const r = await page.call('still', 3);
    expect(r.errors).toEqual([]);
    return page.pixels(r.url, W, H);
  };
  const is = (c: [number, number, number]) => (px: Uint8Array | number[], x: number, y: number) => { const i = (y * W + x) * 3; return Math.abs(px[i] - c[0]) < 25 && Math.abs(px[i + 1] - c[1]) < 25 && Math.abs(px[i + 2] - c[2]) < 25; };
  const span = (px: Uint8Array | number[], x: number, pick: ReturnType<typeof is>) => { let a = -1, b = -1; for (let y = 0; y < H; y++) if (pick(px, x, y)) { if (a < 0) a = y; b = y; } return b - a + 1; };

  it('makes each Sankey node as tall as what flows through it', async () => {
    const values = [{ source: 'B', target: 'S', value: 50 }, { source: 'B', target: 'M', value: 30 }];
    const px = await draw('chart.sankey', { size: [800, 440], values, colors: ['#FF0000', '#00FF00', '#0000FF'] });
    const nodeW = Math.max(8, 800 * 0.018), left = W / 2 - 400 + 4, right = W / 2 + 400 - nodeW / 2;
    const b = span(px, Math.round(left), is([255, 0, 0])), s2 = span(px, Math.round(right), is([0, 255, 0])), m = span(px, Math.round(right), is([0, 0, 255]));
    expect(s2 / b).toBeCloseTo(50 / 80, 1);
    expect(m / b).toBeCloseTo(30 / 80, 1);
  }, 60_000);

  it('runs each Gantt bar from its start to its end', async () => {
    const values = [{ task: 'a', start: '2025-03-01', end: '2025-03-11' }, { task: 'b', start: '2025-03-06', end: '2025-03-21' }];
    const px = await draw('chart.gantt', { size: [800, 300], values, fill: '#FF0000' });
    const red = is([255, 0, 0]);
    const row = (y: number) => { let a = -1, b = -1; for (let x = 0; x < W; x++) if (red(px, x, y)) { if (a < 0) a = x; b = x; } return [a, b]; };
    const size = Math.round(Math.min(800, 300 / 4) * 0.45), r = (300 - size * 1.6) / 2, top = H / 2 - 150 + size * 1.6;
    const [a0, b0] = row(Math.round(top + r * 0.5)), [a1, b1] = row(Math.round(top + r * 1.5));
    // twenty days from the first start to the last end: a 0 to 10, b 5 to 20
    const day = (b1 - a0) / 20;
    expect((b0 - a0) / day).toBeCloseTo(10, 0);
    expect((a1 - a0) / day).toBeCloseTo(5, 0);
  }, 60_000);

  it('puts the bump chart\'s points at their ranks', async () => {
    const values = [{ label: '1', A: 30, B: 50 }, { label: '2', A: 45, B: 40 }];
    const px = await draw('chart.bump', { size: [800, 440], values, colors: ['#FF0000', '#0000FF'] });
    const centre = (pick: ReturnType<typeof is>, x0: number, x1: number) => { let sy = 0, n = 0; for (let y = 0; y < H; y++) for (let x = x0; x < x1; x++) if (pick(px, x, y)) { sy += y; n++; } return sy / n; };
    const left = W / 2 - 400, size = Math.round(440 * 0.04);
    // around the first moment's x: blue (B leads) above red; around the second: the other way
    const x0 = Math.round(left + size * 2);
    expect(centre(is([0, 0, 255]), x0 - 6, x0 + 6)).toBeLessThan(centre(is([255, 0, 0]), x0 - 6, x0 + 6));
    const right = Math.min(800 * 0.22, 1 * size * 0.62 + size), x1 = Math.round(left + 800 - right);
    expect(centre(is([255, 0, 0]), x1 - 6, x1 + 6)).toBeLessThan(centre(is([0, 0, 255]), x1 - 6, x1 + 6));
  }, 60_000);
});
