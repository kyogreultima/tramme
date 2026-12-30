// Histogram, box plot, population pyramid and pictograms (plan P4.4) drawn by Chrome and read on their pixels: the
// bins as tall as their counts, the box between its quartiles with the median across it, the two sides as long as
// their values, the symbols filled as many as asked. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

describe.skipIf(!CHROME)('histogram, box plot, pyramid and pictograms', () => {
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
  const red = (px: Uint8Array | number[], i: number) => px[i * 3] > 180 && px[i * 3 + 1] < 80 && px[i * 3 + 2] < 80;
  const blue = (px: Uint8Array | number[], i: number) => px[i * 3 + 2] > 180 && px[i * 3] < 80 && px[i * 3 + 1] < 80;
  const columns = (px: Uint8Array | number[], pick: typeof red) => { const out: number[] = []; let run = 0; for (let x = 0; x < W; x++) { let n = 0; for (let y = 0; y < H; y++) if (pick(px, y * W + x)) n++; if (n > 2) run = Math.max(run, n); else if (run) { out.push(run); run = 0; } } if (run) out.push(run); return out; };

  it('draws each bin of a histogram as tall as its count', async () => {
    const px = await draw('chart.histogram', { size: [800, 440], values: [12, 15, 17, 18, 21, 22, 22, 24, 25, 27, 28, 31, 33, 38, 45], fill: '#FF0000' });
    const bars = columns(px, red);
    expect(bars).toHaveLength(4);
    bars.forEach((b, i) => expect(b / bars[1]).toBeCloseTo([4, 7, 3, 1][i] / 7, 1));
  }, 60_000);

  it('draws a box between its quartiles', async () => {
    const values = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((v) => ({ label: 'A', value: v }));
    const px = await draw('chart.box', { size: [600, 440], values, fill: '#FF0000' });
    // the red box spans q1 3 to q3 7 of a scale from 1 to 9 (padded by 8 %)
    let top = H, bottom = 0;
    for (let y = 0; y < H; y++) if (red(px, y * W + W / 2 - 20)) { top = Math.min(top, y); bottom = Math.max(bottom, y); }
    const size = Math.round(440 * 0.04), y1 = H / 2 + 220 - size * 1.6, y0 = H / 2 - 220 + size, a = 1 - 8 * 0.08, b = 9 + 8 * 0.08;
    const yOf = (v: number) => y1 - ((v - a) / (b - a)) * (y1 - y0);
    expect(Math.abs(top - yOf(7))).toBeLessThan(3);
    expect(Math.abs(bottom - yOf(3))).toBeLessThan(3);
  }, 60_000);

  it('runs a pyramid\'s two sides as long as their values', async () => {
    const values = [{ label: 'a', L: 10, R: 5 }, { label: 'b', L: 4, R: 8 }];
    const px = await draw('chart.pyramid', { size: [800, 440], values, left: '#0000FF', right: '#FF0000' });
    const rowLen = (pick: typeof red) => { const out: number[] = []; let run = 0; for (let y = 0; y < H; y++) { let n = 0; for (let x = 0; x < W; x++) if (pick(px, y * W + x)) n++; if (n > 2) run = Math.max(run, n); else if (run) { out.push(run); run = 0; } } if (run) out.push(run); return out; };
    // drawn from the bottom: b over a
    const l = rowLen(blue), r = rowLen(red);
    expect(l[0] / l[1]).toBeCloseTo(0.4, 1);
    expect(r[0] / l[1]).toBeCloseTo(0.8, 1);
    expect(r[1] / l[1]).toBeCloseTo(0.5, 1);
  }, 60_000);

  it('fills as many symbols as asked, a part of one in part', async () => {
    const area = async (count: number) => { const px = await draw('chart.pictogram', { size: [800, 200], count, of: 10, symbol: 'square', fill: '#FF0000' }); let n = 0; for (let i = 0; i < W * H; i++) if (red(px, i)) n++; return n; };
    const seven = await area(7), half = await area(7.5), all = await area(10);
    expect(seven / all).toBeCloseTo(0.7, 2);
    expect(half / all).toBeCloseTo(0.75, 2);
  }, 90_000);
});
