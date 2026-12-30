// A chart bound to a table (plan P3), drawn by Chrome and read on its pixels: the rows grouped by name, sorted, the
// first two kept and the rest summed under one bar, each bar as tall as its value says. Contributors without Chrome
// skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

describe.skipIf(!CHROME)('a chart bound to its table', () => {
  let page: AuditPage, units: typeof import('../../../scripts/audit/units.ts');
  beforeAll(async () => { units = await import('../../../scripts/audit/units.ts'); page = await units.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const W = 960, H = 540;
  const red = (px: Uint8Array | number[], i: number) => px[i * 3] > 180 && px[i * 3 + 1] < 90 && px[i * 3 + 2] < 90;

  it('draws the grouped, sorted and cut rows at their heights', async () => {
    const rows = [
      { Région: 'Bretagne', Mois: 'jan', Ventes: 120 }, { Région: 'Normandie', Mois: 'jan', Ventes: 160 }, { Région: 'Bretagne', Mois: 'fév', Ventes: 80 },
      { Région: 'Corse', Mois: 'jan', Ventes: 40 }, { Région: 'Alsace', Mois: 'jan', Ventes: 60 }, { Région: 'Auvergne', Mois: 'jan', Ventes: 10 },
    ];
    const doc: any = units.docOf(units.units.find((x) => x.name === 'chart.bar')!, {
      size: [800, 440], values: rows, fill: '#FF2020', showValues: false, showGrid: false,
      labelColumn: 'Région', valueColumn: 'Ventes', group: true, sort: 'down', top: 2, othersLabel: 'Autres',
    });
    doc.compositions.main.background = '#000000';
    await page.call('open', doc, { raster: 'cpu' });
    const r = await page.call('still', 1);
    expect(r.errors).toEqual([]);
    const px = await page.pixels(r.url, W, H);
    // each run of red columns is a bar: its height, the tallest of its columns
    const bars: number[] = [];
    let run = 0;
    for (let x = 0; x < W; x++) {
      let h = 0;
      for (let y = 0; y < H; y++) if (red(px, y * W + x)) h++;
      if (h > 3) run = Math.max(run, h); else if (run) { bars.push(run); run = 0; }
    }
    // Bretagne 200, Normandie 160, the rest 110 under « Autres »
    expect(bars).toHaveLength(3);
    expect(bars[1] / bars[0]).toBeCloseTo(160 / 200, 1);
    expect(bars[2] / bars[0]).toBeCloseTo(110 / 200, 1);
  }, 60_000);
});
