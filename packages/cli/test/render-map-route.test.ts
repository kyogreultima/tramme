// A route brought in and values as bubbles on a map (plan P7.3), drawn by Chrome and read on their pixels: half the
// route drawn on at half its progress, a bubble four times the value twice as wide. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

describe.skipIf(!CHROME)('a route and bubbles on a map', () => {
  let page: AuditPage, units: typeof import('../../../scripts/audit/units.ts');
  beforeAll(async () => { units = await import('../../../scripts/audit/units.ts'); page = await units.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const W = 960, H = 540;
  const json = (v: unknown) => `data:application/json,${encodeURIComponent(JSON.stringify(v))}`;
  const open = async (props: any, assets: Record<string, unknown>) => {
    const doc: any = units.docOf(units.units.find((x) => x.name === 'map.view')!, { projection: 'equirect', centerX: 0, centerY: 0, zoom: 1, land: '#202020', plate: '#000000', labels: false, legend: false, accent: '#FF0000', ...props });
    doc.assets.shapes = { type: 'json', src: json({ countries: [] }) };
    for (const [id, v] of Object.entries(assets)) doc.assets[id] = { type: 'json', src: json(v) };
    doc.compositions.main.layers.a.props.shapes = 'shapes';
    doc.compositions.main.background = '#000000';
    await page.call('open', doc, { raster: 'cpu' });
    const r = await page.call('still', 1);
    expect(r.errors).toEqual([]);
    return page.pixels(r.url, W, H);
  };
  const reds = (px: ArrayLike<number>, x0: number, x1: number) => { let n = 0; for (let y = 0; y < H; y++) for (let x = x0; x < x1; x++) { const i = (y * W + x) * 3; if (px[i] > 180 && px[i + 1] < 80) n++; } return n; };

  it('draws a route brought in along its length', async () => {
    // a straight route from 90° west to 90° east along the equator: at half its progress, only the western half
    const track = { format: 'tramme/track', name: 'r', lines: [[[-90, 0], [0, 0], [90, 0]]], points: [] };
    const px = await open({ track: 'route', trackProgress: 0.5 }, { route: track });
    expect(reds(px, 260, 470)).toBeGreaterThan(300);
    expect(reds(px, 500, 700)).toBe(0);
  }, 60_000);

  it('sizes the bubbles by their value: four times the value, twice as wide', async () => {
    const values = { columns: [{ key: 'name' }, { key: 'lon' }, { key: 'lat' }, { key: 'v' }], rows: [{ name: 'a', lon: -90, lat: 0, v: 400 }, { name: 'b', lon: 90, lat: 0, v: 100 }] };
    const px = await open({ data: 'values', valueShape: 'bubbles', high: '#FF0000' }, { values });
    const width = (x0: number, x1: number) => { let lo = 1e9, hi = -1; for (let x = x0; x < x1; x++) { const i = (270 * W + x) * 3; if (px[i] > 100 && px[i + 1] < 60) { lo = Math.min(lo, x); hi = Math.max(hi, x); } } return hi - lo; };
    const big = width(0, 480), small = width(480, 960);
    expect(small).toBeGreaterThan(5);
    expect(big / small).toBeCloseTo(2, 0);
  }, 60_000);
});

describe.skipIf(!CHROME)('a turning globe and the relief', () => {
  let page: AuditPage, units: typeof import('../../../scripts/audit/units.ts');
  beforeAll(async () => { units = await import('../../../scripts/audit/units.ts'); page = await units.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const W = 960, H = 540;
  const json = (v: unknown) => `data:application/json,${encodeURIComponent(JSON.stringify(v))}`;
  const shot = async (props: any, assets: Record<string, string>, t = 1) => {
    const doc: any = units.docOf(units.units.find((x) => x.name === 'map.view')!, { centerX: 0, centerY: 0, zoom: 1, plate: '#000000', labels: false, legend: false, accent: '#FF0000', ...props });
    for (const [id, src] of Object.entries(assets)) doc.assets[id] = { type: 'json', src };
    doc.compositions.main.layers.a.props.shapes = 'shapes';
    doc.compositions.main.background = '#000000';
    await page.call('open', doc, { raster: 'cpu' });
    const r = await page.call('still', t);
    expect(r.errors).toEqual([]);
    return page.pixels(r.url, W, H);
  };

  it('turns the globe by its spin', async () => {
    // a pin at 90° east on the equator: off to the right at the start, in the middle after a second at 90°/s
    const props = { projection: 'ortho', spin: 90, pins: [{ name: 'p', lon: 90, lat: 0 }], land: '#202020' };
    const assets = { shapes: json({ countries: [] }) };
    const red = (px: ArrayLike<number>) => { let n = 0, sx = 0; for (let i = 0; i < W * H; i++) if (px[i * 3] > 180 && px[i * 3 + 1] < 80) { n++; sx += i % W; } return n ? sx / n : -1; };
    const start = await shot(props, assets, 0), later = await shot(props, assets, 1);
    expect(red(start)).toBeGreaterThan(W / 2 + 100);
    expect(Math.abs(red(later) - W / 2)).toBeLessThan(6);
  }, 60_000);

  it('shades the land with the relief', async () => {
    // Tibet (85 to 95° east, 30 to 34° north) on a flat grey land: even without the relief, varied with it
    const assets = { shapes: 'plugins/maps/countries-110m.json', relief: 'plugins/maps/relief-1024.json' };
    const spread = (px: ArrayLike<number>) => { const vs: number[] = []; for (let y = 178; y < 190; y++) for (let x = 707; x < 735; x++) vs.push(px[(y * W + x) * 3]); const m = vs.reduce((a, b) => a + b, 0) / vs.length; return Math.sqrt(vs.reduce((a, b) => a + (b - m) ** 2, 0) / vs.length); };
    const plain = await shot({ projection: 'equirect', land: '#808080' }, assets);
    const shaded = await shot({ projection: 'equirect', land: '#808080', relief: 'relief', reliefAmount: 1 }, assets);
    expect(spread(plain)).toBeLessThan(3);
    expect(spread(shaded)).toBeGreaterThan(8);
  }, 90_000);
});

describe.skipIf(!CHROME)('a street plan and insets', () => {
  let page: AuditPage, units: typeof import('../../../scripts/audit/units.ts');
  beforeAll(async () => { units = await import('../../../scripts/audit/units.ts'); page = await units.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const W = 960, H = 540;
  const json = (v: unknown) => `data:application/json,${encodeURIComponent(JSON.stringify(v))}`;
  const shot = async (props: any, assets: Record<string, string>) => {
    const doc: any = units.docOf(units.units.find((x) => x.name === 'map.view')!, { plate: '#000000', land: '#202020', labels: false, legend: false, accent: '#FF0000', ink: '#FFFFFF', ...props });
    for (const [id, src] of Object.entries(assets)) doc.assets[id] = { type: 'json', src };
    doc.compositions.main.layers.a.props.shapes = 'shapes';
    doc.compositions.main.background = '#000000';
    await page.call('open', doc, { raster: 'cpu' });
    const r = await page.call('still', 1);
    expect(r.errors).toEqual([]);
    return page.pixels(r.url, W, H);
  };

  it('draws the streets of an OpenStreetMap export, with its credit', async () => {
    const plan = { format: 'tramme/streets', name: 'q', bounds: [2.42, 6.36, 2.44, 6.37], ways: { major: [[[2.42, 6.365], [2.44, 6.365]]], minor: [[[2.43, 6.36], [2.43, 6.37]]] }, attribution: '© OpenStreetMap contributors' };
    const px = await shot({ projection: 'mercator', centerX: 2.43, centerY: 6.365, zoom: 12000, streets: 'plan' }, { shapes: json({ countries: [] }), plan: json(plan) });
    const lit = (x: number, y: number) => px[(y * W + x) * 3] > 100;
    // the boulevard across the middle, the street down it
    expect(lit(200, 270) || lit(200, 269) || lit(200, 271)).toBe(true);
    expect(lit(480, 120) || lit(479, 120) || lit(481, 120)).toBe(true);
    // the credit written in the bottom right corner
    let credit = 0; for (let y = H - 30; y < H; y++) for (let x = W - 260; x < W; x++) if (px[(y * W + x) * 3] > 120) credit++;
    expect(credit).toBeGreaterThan(80);
  }, 60_000);

  it('sets a far place in an inset, drawn from the same shapes', async () => {
    const fr = (await import('node:fs')).readFileSync(new URL('../../../plugins/maps/regions/FR.json', import.meta.url), 'utf8');
    const regions = JSON.parse(fr).regions.map((r: any) => ({ ...r, country: 'France' }));
    const px = await shot({ projection: 'mercator', centerX: 2.5, centerY: 46.6, zoom: 14, highlight: ['Guadeloupe'], insets: [{ name: 'Guadeloupe', lon: -61.45, lat: 16.15, zoom: 300, at: 'bottom-left' }] }, { shapes: json({ countries: [], regions }) });
    // the highlighted island only in the box at the bottom left
    let inBox = 0, outside = 0;
    const box = { x0: 21.6, y0: H - 21.6 - H * 0.22, x1: 21.6 + H * 0.22 * 1.15, y1: H - 21.6 };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 3; if (px[i] > 180 && px[i + 1] < 80) { if (x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1) inBox++; else outside++; } }
    expect(inBox).toBeGreaterThan(300);
    expect(outside).toBe(0);
  }, 60_000);
});
