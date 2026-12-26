// Lists in the text layer drawn by Chrome (plan I14): numbered items indented with their marks in the margin, and
// items entering one after another. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TEXT_ANIMATIONS } from '@tramme/core';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const W = 640, H = 360;
const doc = (props: Record<string, unknown>) => ({
  schema: 'tramme/1', meta: { title: 'list' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 3, background: '#000000', order: ['t'], layers: { t: { type: 'text', transform: { position: [100, 80] }, props: { text: 'First\nSecond\nThird', size: 40, lineHeight: 1.6, color: '#FFFFFF', width: 400, list: 'numbered', listIndent: 2, ...props } } } } },
});

describe.skipIf(!CHROME)('lists in the text layer, in Chrome', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  /** the columns lit on each line band */
  const still = async (d: unknown, t: number) => {
    await page.call('open', d, { raster: 'cpu' });
    const r = await page.call('still', t);
    expect(r.errors).toEqual([]);
    const px = await page.pixels(r.url, W, H);
    const band = (y0: number, y1: number) => { const xs: number[] = []; for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) if (px[(y * W + x) * 3] > 128) xs.push(x); return xs; };
    // lines at baselines 80, 144, 208: their type above each
    return [band(45, 85), band(109, 149), band(173, 213)];
  };
  it('writes the marks in the margin, the items indented after them', async () => {
    const lines = await still(doc({}), 0);
    for (const xs of lines) {
      expect(xs.length).toBeGreaterThan(50);
      // a mark left of x = 100 + 80 (2 em), the item's letters from there on
      expect(Math.min(...xs)).toBeLessThan(180);
      expect(xs.some((x) => x >= 182)).toBe(true);
    }
    // and nothing in the margin when it is no list
    const plain = await still(doc({ list: 'none' }), 0);
    expect(Math.min(...plain[0])).toBeGreaterThanOrEqual(99);
  }, 60_000);
  it('brings the items in one after another, with their marks', async () => {
    // the lines' rise, by item
    const fade = { animators: TEXT_ANIMATIONS.find((x) => x.id === 'lines-rise')!.make(40).map((a) => ({ ...a, unit: 'item' })) };
    const early = await still(doc(fade), 0.3), late = await still(doc(fade), 2.5);
    const lit = (xs: number[]) => xs.length;
    expect(lit(early[0])).toBeGreaterThan(lit(early[2]));
    expect(lit(late[2])).toBeGreaterThan(50);
  }, 60_000);
  it('sets six lines on two columns of three, and prices on their tab stops', async () => {
    const cols = doc({ text: 'ONE\nTWO\nSIX\nAAA\nBBB\nCCC', list: 'none', width: 440, columns: 2, columnGap: 1 });
    const [r0, r1, r2] = await still(cols, 0);
    // three rows, each with letters in both columns (from 100, and from 100 + 200 + 40)
    for (const xs of [r0, r1, r2]) { expect(xs.some((x) => x < 300)).toBe(true); expect(xs.some((x) => x >= 340)).toBe(true); }
    const prices = doc({ text: 'Tea\t2,50\nHot chocolate\t3,80', list: 'none', width: null, tabSize: 8 });
    const [p0, p1] = await still(prices, 0);
    // both prices start at the same stop: 100 + 8 em of 40 px
    const after = (xs: number[]) => Math.min(...xs.filter((x) => x >= 400));
    expect(Math.abs(after(p0) - after(p1))).toBeLessThan(3);
    expect(after(p0)).toBeGreaterThanOrEqual(419);
  }, 60_000);
  it('raises a drop cap as tall as its two lines, the third line back at the margin', async () => {
    const text = 'Once upon a time there was a small town by a river where every morning the bakers sang and the boats came in.';
    await page.call('open', doc({ text, list: 'none', width: 440, size: 30, lineHeight: 1.4, dropCap: 2 }), { raster: 'cpu' });
    const r = await page.call('still', 0);
    expect(r.errors).toEqual([]);
    const px = await page.pixels(r.url, W, H);
    const lit = (x0: number, x1: number, y0: number, y1: number) => { let n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (px[(y * W + x) * 3] > 128) n++; return n; };
    // the cap's letter from the first line's capitals (about 80 - 22) down to the second line's baseline (80 + 42)
    const cols = (y0: number, y1: number) => { const xs: number[] = []; for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) if (px[(y * W + x) * 3] > 128) xs.push(x); return xs; };
    const capRows: number[] = [];
    for (let y = 40; y < 140; y++) if (lit(100, 130, y, y + 1)) capRows.push(y);
    expect(Math.min(...capRows)).toBeLessThan(62);
    expect(Math.max(...capRows)).toBeGreaterThan(115);
    expect(Math.max(...capRows)).toBeLessThan(128);
    // the third line (baseline 164) starts at the margin again, under the cap
    expect(Math.min(...cols(140, 166))).toBeLessThan(104);
  }, 60_000);
});
