// The regions of a country on a map (plan P7.1) drawn by Chrome and read on their pixels: a group named among the
// départements filled in the accent where it is, two départements coloured by their values. Contributors without
// Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

describe.skipIf(!CHROME)('the regions of a country on a map', () => {
  let page: AuditPage, units: typeof import('../../../scripts/audit/units.ts');
  beforeAll(async () => { units = await import('../../../scripts/audit/units.ts'); page = await units.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const W = 960, H = 540;
  const fr = JSON.parse(readFileSync(new URL('../../../plugins/maps/regions/FR.json', import.meta.url), 'utf8'));
  const france = JSON.parse(readFileSync(new URL('../../../plugins/maps/countries-110m.json', import.meta.url), 'utf8')).countries.filter((c: any) => c.name === 'France');
  const json = (v: unknown) => `data:application/json,${encodeURIComponent(JSON.stringify(v))}`;
  const open = async (props: any, extra: Record<string, unknown> = {}) => {
    const doc: any = units.docOf(units.units.find((x) => x.name === 'map.view')!, { projection: 'mercator', centerX: 2.5, centerY: 46.6, zoom: 14, land: '#202020', plate: '#000000', labels: false, legend: false, ...props });
    doc.assets.shapes = { type: 'json', src: json({ countries: france, regions: fr.regions.map((r: any) => ({ ...r, country: 'France' })) }) };
    for (const [id, v] of Object.entries(extra)) doc.assets[id] = { type: 'json', src: json(v) };
    doc.compositions.main.layers.a.props.shapes = 'shapes';
    doc.compositions.main.background = '#000000';
    await page.call('open', doc, { raster: 'cpu' });
    const r = await page.call('still', 1);
    expect(r.errors).toEqual([]);
    return page.pixels(r.url, W, H);
  };
  const where = (px: ArrayLike<number>, c: [number, number, number], tol = 20) => {
    let n = 0, sx = 0, sy = 0;
    for (let i = 0; i < W * H; i++) if (Math.abs(px[i * 3] - c[0]) < tol && Math.abs(px[i * 3 + 1] - c[1]) < tol && Math.abs(px[i * 3 + 2] - c[2]) < tol) { n++; sx += i % W; sy += Math.floor(i / W); }
    return { n, x: sx / Math.max(1, n), y: sy / Math.max(1, n) };
  };

  it('fills the départements of Bretagne in the accent, in the west', async () => {
    const px = await open({ highlight: ['Bretagne'], accent: '#FF0000' });
    const red = where(px, [255, 0, 0]);
    expect(red.n).toBeGreaterThan(500);
    // Brittany is the west of France: left of the centre, a little above it
    expect(red.x).toBeLessThan(W / 2 - 60);
    expect(red.y).toBeLessThan(H / 2);
  }, 60_000);

  it('colours départements by their values, each where it is', async () => {
    const px = await open({ data: 'values', low: '#0000FF', high: '#FF0000' }, { values: [{ code: 'FR-13', v: 1 }, { code: 'FR-59', v: 0 }] });
    const red = where(px, [255, 0, 0]), blue = where(px, [0, 0, 255]);
    expect(red.n).toBeGreaterThan(100);
    expect(blue.n).toBeGreaterThan(100);
    // Bouches-du-Rhône in the south-east, Nord at the top
    expect(red.x).toBeGreaterThan(W / 2);
    expect(red.y).toBeGreaterThan(H / 2);
    expect(blue.y).toBeLessThan(H / 2 - 60);
  }, 60_000);
});
