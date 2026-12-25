// A text on a path (plan I6), drawn in Chrome: round a circle its letters sit on the circle, centred on the top;
// inside, at the bottom; along a path layer, on that path; its offset runs it along. Contributors without Chrome
// skip it (CHROME_PATH points to one).

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const W = 640, H = 640, R = 220, SIZE = 40;
const doc = (props: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
  schema: 'tramme/1', meta: { title: 'on a path' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 2, background: '#000000', motionBlur: { samples: 1, shutter: 0 }, order: [...Object.keys(extra), 't'], layers: {
    ...extra,
    t: { type: 'text', transform: { position: [W / 2, H / 2] }, props: { text: 'AROUND AND AROUND', size: SIZE, color: '#FFFFFF', align: 'center', weight: 800, ...props } },
  } } },
});

describe.skipIf(!CHROME)('text on a path in Chrome', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const ink = async (d: unknown, t = 0) => {
    await page.call('open', d, { raster: 'cpu' });
    const r = await page.call('still', t);
    expect(r.errors).toEqual([]);
    const px = await page.pixels(r.url, W, H), out: [number, number][] = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (px[(y * W + x) * 3] > 128) out.push([x - W / 2, y - H / 2]);
    return out;
  };
  const mean = (pts: [number, number][]) => [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];

  it('sits on a circle, centred on its top', async () => {
    const pts = await ink(doc({ onPath: 'circle', pathRadius: R }));
    expect(pts.length).toBeGreaterThan(1000);
    // every letter between the circle and a type size outside it
    const far = pts.filter(([x, y]) => { const d = Math.hypot(x, y); return d < R - 4 || d > R + SIZE; });
    expect(far.length).toBeLessThan(pts.length * 0.02);
    const [mx, my] = mean(pts);
    expect(Math.abs(mx)).toBeLessThan(20);
    expect(my).toBeLessThan(-R * 0.5);
  }, 60_000);

  it('inside, reads at the bottom, inside the circle', async () => {
    const pts = await ink(doc({ onPath: 'circle', pathRadius: R, pathSide: 'inside' }));
    const [mx, my] = mean(pts);
    expect(Math.abs(mx)).toBeLessThan(20);
    expect(my).toBeGreaterThan(R * 0.5);
    expect(pts.filter(([x, y]) => Math.hypot(x, y) > R + 4).length).toBeLessThan(pts.length * 0.02);
  }, 60_000);

  it('runs along as its offset moves, and spreads round the circle', async () => {
    const half = mean(await ink(doc({ onPath: 'circle', pathRadius: R, pathOffset: 0.75 })));
    // a quarter further round, clockwise: the right side
    expect(half[0]).toBeGreaterThan(R * 0.5);
    const spread = await ink(doc({ onPath: 'circle', pathRadius: R, pathFit: true }));
    const quarters = [spread.filter(([x, y]) => x < 0 && y < 0), spread.filter(([x, y]) => x > 0 && y < 0), spread.filter(([x, y]) => x < 0 && y > 0), spread.filter(([x, y]) => x > 0 && y > 0)];
    for (const q of quarters) expect(q.length).toBeGreaterThan(spread.length * 0.12);
  }, 60_000);

  it('follows a path layer where it sits', async () => {
    const line = { type: 'shape.path', transform: { position: [W / 2, H / 2 + 150] }, props: { path: { v: [[-280, 0], [280, 0]] }, fill: null, stroke: null } };
    const pts = await ink(doc({ onPath: 'path', pathLayer: 'line' }, { line }));
    expect(pts.length).toBeGreaterThan(500);
    // the letters stand on the line, 150 px below the text's own position
    expect(pts.every(([, y]) => y <= 152 && y >= 150 - SIZE)).toBe(true);
  }, 60_000);
});
