// Charts of several series (plan P4.1) drawn by Chrome and read on their pixels: grouped bars as tall as their
// values, stacked bars as tall as their sums, 100 % bars all the plot's height, horizontal bars as long, stacked
// areas topped at the totals, lines through their points. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

describe.skipIf(!CHROME)('charts of several series', () => {
  let page: AuditPage, units: typeof import('../../../scripts/audit/units.ts');
  beforeAll(async () => { units = await import('../../../scripts/audit/units.ts'); page = await units.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const W = 960, H = 540;
  const RED = '#FF0000', BLUE = '#0000FF';
  const values = [{ label: 'A', r: 40, b: 20 }, { label: 'B', r: 80, b: 40 }, { label: 'C', r: 20, b: 60 }];
  const draw = async (props: Record<string, unknown>) => {
    const doc: any = units.docOf(units.units.find((x) => x.name === 'chart.series')!, { size: [800, 440], values, colors: [RED, BLUE], showGrid: false, legend: false, ...props });
    doc.compositions.main.background = '#000000';
    await page.call('open', doc, { raster: 'cpu' });
    const r = await page.call('still', 2);
    expect(r.errors).toEqual([]);
    return page.pixels(r.url, W, H);
  };
  const isRed = (px: Uint8Array | number[], i: number) => px[i * 3] > 180 && px[i * 3 + 1] < 80 && px[i * 3 + 2] < 80;
  const isBlue = (px: Uint8Array | number[], i: number) => px[i * 3 + 2] > 180 && px[i * 3] < 80 && px[i * 3 + 1] < 80;
  /** the runs of columns (or rows) holding a colour, and each run's longest extent across */
  const runs = (px: Uint8Array | number[], pick: typeof isRed, horizontal = false) => {
    const out: number[] = [];
    let run = 0;
    for (let a = 0; a < (horizontal ? H : W); a++) {
      let n = 0;
      for (let b = 0; b < (horizontal ? W : H); b++) if (pick(px, horizontal ? a * W + b : b * W + a)) n++;
      if (n > 2) run = Math.max(run, n); else if (run) { out.push(run); run = 0; }
    }
    if (run) out.push(run);
    return out;
  };
  const ratios = (xs: number[]) => xs.map((x) => x / Math.max(...xs));

  it('grouped bars stand as tall as their values, side by side', async () => {
    const px = await draw({ kind: 'grouped' });
    const r = runs(px, isRed), b = runs(px, isBlue);
    expect(r).toHaveLength(3); expect(b).toHaveLength(3);
    // the scale tops at 80: red 40, 80, 20 and blue 20, 40, 60 of it
    ratios([...r, ...b]).forEach((x, i) => expect(x).toBeCloseTo([40, 80, 20, 20, 40, 60][i] / 80, 1));
  }, 60_000);

  it('stacked bars stand as tall as their sums, 100 % bars all of the plot', async () => {
    const stacked = await draw({ kind: 'stacked' });
    const full = runs(stacked, (px, i) => isRed(px, i) || isBlue(px, i));
    ratios(full).forEach((x, i) => expect(x).toBeCloseTo([60, 120, 80][i] / 120, 1));
    const percent = await draw({ kind: 'percent' });
    const all = runs(percent, (px, i) => isRed(px, i) || isBlue(px, i));
    expect(Math.max(...all) - Math.min(...all)).toBeLessThan(3);
    // each red piece is its share of its bar: 2/3, 2/3, 1/4
    ratios(runs(percent, isRed)).map((x) => x * Math.max(...runs(percent, isRed)) / all[0]).forEach((x, i) => expect(x).toBeCloseTo([2 / 3, 2 / 3, 1 / 4][i], 1));
  }, 90_000);

  it('horizontal bars run as long as their values', async () => {
    const px = await draw({ kind: 'grouped', orientation: 'horizontal' });
    ratios(runs(px, isRed, true)).forEach((x, i) => expect(x).toBeCloseTo([40, 80, 20][i] / 80, 1));
  }, 60_000);

  it('stacked areas top out at the totals, lines pass through their points', async () => {
    const area = await draw({ kind: 'stackedArea' });
    // the blue band's top edge at each label's centre is its total: 60, 120, 80
    const topAt = (px: Uint8Array | number[], x: number, pick: typeof isRed) => { for (let y = 0; y < H; y++) if (pick(px, y * W + x)) return y; return -1; };
    // each label's centre (the last a few pixels in: the areas end on it)
    const xs = [80 + 800 / 6, 80 + 800 / 2, 80 + 800 * 5 / 6 - 4].map(Math.round);
    const tops = xs.map((x) => topAt(area, x, isBlue));
    // the baseline: the chart's bottom (centred, 440 high) less a line of labels (1.6 × 18 px)
    const base = H / 2 + 220 - Math.round(440 * 0.042) * 1.6;
    const heights = tops.map((y) => base - y);
    ratios(heights).forEach((x, i) => expect(x).toBeCloseTo([60, 120, 80][i] / 120, 1));
    const lines = await draw({ kind: 'lines' });
    const red = xs.map((x) => topAt(lines, x, isRed));
    // B's red point (80) is the highest; A's (40) and C's (20) lower in that order
    expect(red[1]).toBeLessThan(red[0]);
    expect(red[0]).toBeLessThan(red[2]);
  }, 90_000);
});
