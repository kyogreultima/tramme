// A map coloured by values, a word cloud and an animated table (plan P4.6) drawn by Chrome and read on their pixels:
// the countries between the lowest and the highest colour, the words bigger as they come more often, the table's
// rows coming in one after the other, the lit one in its colour. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

describe.skipIf(!CHROME)('a map by values, a word cloud and an animated table', () => {
  let page: AuditPage, units: typeof import('../../../scripts/audit/units.ts');
  beforeAll(async () => { units = await import('../../../scripts/audit/units.ts'); page = await units.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const W = 960, H = 540;
  const open = async (doc: any, t: number) => {
    doc.compositions.main.background = '#000000';
    await page.call('open', doc, { raster: 'cpu' });
    const r = await page.call('still', t);
    expect(r.errors).toEqual([]);
    return page.pixels(r.url, W, H);
  };
  const count = (px: Uint8Array | number[], c: [number, number, number], tol = 14) => { let n = 0; for (let i = 0; i < W * H; i++) if (Math.abs(px[i * 3] - c[0]) < tol && Math.abs(px[i * 3 + 1] - c[1]) < tol && Math.abs(px[i * 3 + 2] - c[2]) < tol) n++; return n; };

  it('colours the countries of a table between its lowest and highest colour', async () => {
    const doc: any = units.docOf(units.units.find((x) => x.name === 'map.view')!, { data: 'values', low: '#0000FF', high: '#FF0000', legend: false, land: '#202020', plate: '#000000', labels: false });
    doc.assets.shapes = { type: 'json', src: 'plugins/maps/countries-110m.json' };
    doc.assets.values = { type: 'json', src: `data:application/json,${encodeURIComponent(JSON.stringify([{ iso: 'BR', v: 10 }, { iso: 'AU', v: 0 }]))}` };
    doc.compositions.main.layers.a.props.shapes = 'shapes';
    const px = await open(doc, 1);
    // Brazil, the highest, all red; Australia, the lowest, all blue; nothing in between
    expect(count(px, [255, 0, 0])).toBeGreaterThan(1500);
    expect(count(px, [0, 0, 255])).toBeGreaterThan(1500);
    expect(count(px, [128, 0, 128], 30)).toBe(0);
  }, 60_000);

  it('draws more often words bigger, and the table\'s rows one after the other, the lit one coloured', async () => {
    const cloud: any = units.docOf(units.units.find((x) => x.name === 'chart.wordcloud')!, { size: [800, 450], values: [{ label: 'MMMM', value: 100 }, { label: 'MMMM', value: 25 }], colors: ['#FF0000', '#0000FF'] });
    const px = await open(cloud, 3);
    const big = count(px, [255, 0, 0], 60), small = count(px, [0, 0, 255], 60);
    expect(small).toBeGreaterThan(0);
    expect(big / small).toBeGreaterThan(3);
    const values = [{ n: 'a', v: 1 }, { n: 'b', v: 2 }, { n: 'c', v: 3 }];
    const table = (t: number) => { const d: any = units.docOf(units.units.find((x) => x.name === 'chart.table')!, { size: [800, 400], values, highlight: 'n = b', accent: '#FF0000', each: 0.5 }); return open(d, t); };
    const early = await table(0.3), late = await table(3);
    // at 0.3 s only the first row has begun; the lit row b is not there yet, and is at the end
    expect(count(early, [77, 0, 0], 30)).toBe(0);
    expect(count(late, [77, 0, 0], 30)).toBeGreaterThan(5000);
  }, 90_000);
});
