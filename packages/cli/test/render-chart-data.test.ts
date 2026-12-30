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

describe.skipIf(!CHROME)('labels kept apart (plan P5.2)', () => {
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
  const lit = (px: Uint8Array | number[], x0: number, x1: number, y0: number, y1: number) => { let n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * W + x) * 3; if (px[i] > 100 && px[i + 1] > 100 && px[i + 2] > 100) n++; } return n; };

  it('tilts long names under narrow bars, the bars shorter to make room', async () => {
    const long = Array.from({ length: 10 }, (_, i) => ({ label: `Région numéro ${i + 1}`, value: 10 }));
    const flat = await draw('chart.bar', { size: [800, 440], values: long.map((d, i) => ({ ...d, label: `R${i}` })), fill: '#FF0000', showValues: false, showGrid: false });
    const tilted = await draw('chart.bar', { size: [800, 440], values: long, fill: '#FF0000', showValues: false, showGrid: false });
    const barTop = (px: Uint8Array | number[]) => { for (let y = 0; y < H; y++) { const i = (y * W + 120) * 3; if (px[i] > 180 && px[i + 1] < 80) return y; } return -1; };
    const bottom = (px: Uint8Array | number[]) => { for (let y = H - 1; y >= 0; y--) { const i = (y * W + 120) * 3; if (px[i] > 180 && px[i + 1] < 80) return y; } return -1; };
    // the tilted names need more room: the bars end higher
    expect(bottom(tilted)).toBeLessThan(bottom(flat) - 20);
    expect(barTop(tilted)).toBeGreaterThan(0);
  }, 60_000);

  it('writes every slice\'s name outside the ring, the small ones too', async () => {
    const values = [{ label: 'A', value: 90 }, { label: 'B', value: 4 }, { label: 'C', value: 3 }, { label: 'D', value: 3 }];
    const px = await draw('chart.donut', { size: [800, 520], values, labels: 'outside' });
    // text on the right of the ring (where the small slices face) and on the left
    expect(lit(px, W / 2 + 160, W / 2 + 400, 0, H)).toBeGreaterThan(200);
    expect(lit(px, W / 2 - 400, W / 2 - 160, 0, H)).toBeGreaterThan(50);
  }, 60_000);
});

describe.skipIf(!CHROME)('marks over a chart (plan P5.3)', () => {
  let page: AuditPage, units: typeof import('../../../scripts/audit/units.ts');
  beforeAll(async () => { units = await import('../../../scripts/audit/units.ts'); page = await units.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const W = 960, H = 540;

  it('draws the goal line at its value and the zone between its two', async () => {
    const values = [{ label: 'a', value: 100 }, { label: 'b', value: 100 }];
    const doc: any = units.docOf(units.units.find((x) => x.name === 'chart.bar')!, { size: [800, 440], values, fill: '#FF0000', showValues: false, showGrid: false, goal: 50, bandFrom: 0, bandTo: 25, bandColor: '#00FF00' });
    doc.compositions.main.background = '#000000';
    await page.call('open', doc, { raster: 'cpu' });
    const r = await page.call('still', 3);
    expect(r.errors).toEqual([]);
    const px = await page.pixels(r.url, W, H);
    // in the gap between the two bars: the bars' top (100) and foot (0) found on a bar, the goal's dashes halfway
    let top = -1, foot = -1;
    for (let y = 0; y < H; y++) { const i = (y * W + 280) * 3; if (px[i] > 180 && px[i + 1] < 80) { if (top < 0) top = y; foot = y; } }
    const gapX = W / 2, half = (top + foot) / 2;
    let dash = -1;
    for (let y = top; y <= foot; y++) { const i = (y * W + gapX) * 3; if (px[i] > 200 && px[i + 1] > 200 && px[i + 2] > 200) { dash = y; break; } }
    expect(Math.abs(dash - half)).toBeLessThan(4);
    // the zone: a green tint from the foot up to a quarter
    let zone = 0;
    for (let y = top; y <= foot; y++) { const i = (y * W + gapX) * 3; if (px[i + 1] > 30 && px[i] < 30) zone++; }
    expect(zone / (foot - top)).toBeCloseTo(0.25, 1);
  }, 60_000);
});

describe.skipIf(!CHROME)('the look of a chart (plan P5.4)', () => {
  let page: AuditPage, units: typeof import('../../../scripts/audit/units.ts');
  beforeAll(async () => { units = await import('../../../scripts/audit/units.ts'); page = await units.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const W = 960, H = 540;
  const shot = async (props: any, tokens?: any) => {
    const doc: any = units.docOf(units.units.find((x) => x.name === 'chart.bar')!, { size: [800, 440], values: [{ label: 'a', value: 100 }, { label: 'b', value: 100 }], fill: '#FF0000', showValues: false, showGrid: false, ...props });
    doc.compositions.main.background = '#000000';
    if (tokens) doc.tokens = tokens;
    await page.call('open', doc, { raster: 'cpu' });
    const r = await page.call('still', 3);
    expect(r.errors).toEqual([]);
    return page.pixels(r.url, W, H);
  };
  const column = (px: ArrayLike<number>, x: number) => { const out: number[][] = []; for (let y = 0; y < H; y++) { const i = (y * W + x) * 3; out.push([px[i], px[i + 1], px[i + 2]]); } return out; };

  it('draws the bars in the project colours, outlined, or fading', async () => {
    const project = column(await shot({ style: 'project' }, { brand: { type: 'color', value: '#0000FF' } }), 280);
    expect(project.some(([r, g, b]) => b > 200 && r < 40 && g < 40)).toBe(true);
    expect(project.some(([r]) => r > 200)).toBe(false);
    // drawn round: the inside of the bar stays dark
    const outline = column(await shot({ style: 'outline' }), 280);
    const lit = outline.map(([r]) => r > 150);
    const first = lit.indexOf(true), last = lit.lastIndexOf(true);
    expect(lit.slice(first + 12, last - 12).every((x) => !x)).toBe(true);
    // the gradient: bright at the top, darker at the foot
    const fade = column(await shot({ gradient: true }), 280).filter(([r]) => r > 20);
    expect(fade[0][0] - fade[fade.length - 1][0]).toBeGreaterThan(60);
  }, 90_000);

  it('shows a picture through each bar', async () => {
    const pic = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="#00FF00"/></svg>').toString('base64');
    const doc: any = units.docOf(units.units.find((x) => x.name === 'chart.bar')!, { size: [800, 440], values: [{ label: 'a', value: 100 }, { label: 'b', value: 100 }], fill: '#FF0000', showValues: false, showGrid: false, image: 'pic' });
    doc.compositions.main.background = '#000000';
    doc.assets.pic = { type: 'image', src: pic };
    await page.call('open', doc, { raster: 'cpu' });
    let r = await page.call('still', 3);
    r = await page.call('still', 3);
    expect(r.errors).toEqual([]);
    const col = column(await page.pixels(r.url, W, H), 280);
    expect(col.some(([rr, g]) => g > 200 && rr < 40)).toBe(true);
  }, 60_000);
});
