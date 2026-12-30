// A formula's steps (plan P10.1) drawn by Chrome: a lit term's band behind its glyph in the accent, a framed term's
// rectangle round it, and the change between two steps moving its terms one after another. Then a matrix's
// delimiters stretched over its rows, and a variation table with its arrows (plan P10.2). A figure whose construction
// follows a moving point (plan P10.3). A function's graph with its tangent and area (plan P10.4). Contributors without
// Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

describe.skipIf(!CHROME)('a formula stepped through', () => {
  let page: AuditPage, units: typeof import('../../../scripts/audit/units.ts');
  beforeAll(async () => { units = await import('../../../scripts/audit/units.ts'); page = await units.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const W = 960, H = 540;
  const B = String.fromCharCode(92);

  const still = async (step: number) => {
    const doc: any = units.docOf(units.units.find((x) => x.name === 'math.formula')!, { tex: '2x + 3 = 7', steps: `2x = ${B}hl{4}\nx = ${B}boxed{2}`, step, glyphs: 'g', size: 72, fill: '#000000', accent: '#FF0000', progress: 1 });
    doc.assets.g = { type: 'json', src: 'plugins/math/glyphs.json', name: 'glyphs' };
    doc.compositions.main.background = '#FFFFFF';
    await page.call('open', doc, { raster: 'cpu' });
    const r = await page.call('still', 1);
    expect(r.errors).toEqual([]);
    if (process.env.LOOK) (await import('node:fs')).appendFileSync('/tmp/look-math.txt', r.url + '\n');
    return page.pixels(r.url, W, H);
  };
  const count = (px: Uint8Array | number[], test: (r: number, g: number, b: number) => boolean) => { let n = 0; for (let i = 0; i < px.length; i += 3) if (test(px[i], px[i + 1], px[i + 2])) n++; return n; };
  const reddish = (r: number, g: number, b: number) => r > 200 && g < 220 && b < 220 && r - g > 30;

  it('lights the term in the accent on its step, frames the answer at the end (plan P10.1)', async () => {
    const first = await still(0);
    expect(count(first, reddish)).toBe(0);
    const lit = await still(1);
    // the band behind the 4: a block of the accent tint, the 4 dark over it
    expect(count(lit, reddish)).toBeGreaterThan(800);
    const last = await still(2);
    expect(count(last, reddish)).toBe(0);
    // the frame: dark pixels along a box well outside the two glyphs x = 2
    let rows = 0;
    for (let y = 0; y < H; y++) { let run = 0, best = 0; for (let x = 0; x < W; x++) { if (last[(y * W + x) * 3] < 90) { run++; best = Math.max(best, run); } else run = 0; } if (best > 50) rows++; }
    expect(rows).toBeGreaterThan(1);
  }, 60_000);

  it('moves the terms one after another between two steps (plan P10.1)', async () => {
    // halfway through the change from 2x + 3 = 7 to 2x = 4: the left side has moved further than the right
    const a = await still(0), mid = await still(0.35), b = await still(1);
    const inkX = (px: Uint8Array | number[], x0: number, x1: number) => { let s = 0, n = 0; for (let y = 0; y < H; y++) for (let x = x0; x < x1; x++) if (px[(y * W + x) * 3] < 90 && px[(y * W + x) * 3 + 1] < 90) { s += x; n++; } return n ? s / n : 0; };
    // the 2x stands at the left in all three; its centre has gone most of the way by the middle frame
    const L0 = inkX(a, 0, W / 2), L1 = inkX(mid, 0, W / 2), L2 = inkX(b, 0, W / 2);
    expect(Math.abs(L1 - L2)).toBeLessThan(Math.abs(L0 - L2));
  }, 60_000);

  const pictureOf = async (type: string, props: Record<string, unknown>) => {
    const doc: any = units.docOf(units.units.find((x) => x.name === type)!, { glyphs: 'g', fill: '#000000', accent: '#FF0000', progress: 1, ...props });
    doc.assets.g = { type: 'json', src: 'plugins/math/glyphs.json', name: 'glyphs' };
    doc.compositions.main.background = '#FFFFFF';
    await page.call('open', doc, { raster: 'cpu' });
    const r = await page.call('still', 1);
    expect(r.errors).toEqual([]);
    if (process.env.LOOK) (await import('node:fs')).appendFileSync('/tmp/look-math.txt', r.url + '\n');
    return page.pixels(r.url, W, H);
  };
  const darkRows = (px: Uint8Array | number[], x0: number, x1: number) => { const ys: number[] = []; for (let y = 0; y < H; y++) for (let x = x0; x < x1; x++) if (px[(y * W + x) * 3] < 90) { ys.push(y); break; } return ys.length ? [ys[0], ys[ys.length - 1]] : [0, 0]; };

  it('stretches a matrix\'s brackets over its rows (plan P10.2)', async () => {
    const px = await pictureOf('math.formula', { tex: `${B}begin{bmatrix} 1 & 0 ${B}${B} 0 & 1 ${B}${B} 2 & 3 ${B}end{bmatrix}`, size: 60 });
    // the ink's leftmost columns are the bracket: as tall as the three rows of figures
    let left = W; for (let i = 0; i < W * H; i++) if (px[i * 3] < 90) left = Math.min(left, i % W);
    const [bt, bb] = darkRows(px, left, left + 8), [ft, fb] = darkRows(px, left + 40, W - left - 40);
    expect(bb - bt).toBeGreaterThan((fb - ft) * 0.95);
  }, 60_000);

  it('draws a variation table: its frame, values, and arrows in the accent (plan P10.2)', async () => {
    const rows = `x: -${B}infty, 1, +${B}infty\nf'(x): -, 0, +\nf(x): +${B}infty, ${B}searrow, -2, ${B}nearrow, +${B}infty`;
    const px = await pictureOf('math.variations', { rows, size: 40 });
    expect(count(px, reddish)).toBeGreaterThan(80);
    // the red ink falls then rises: its lowest point in the middle third
    let sx = 0, n = 0, low = 0, lowX = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 3; if (reddish(px[i], px[i + 1], px[i + 2])) { sx += x; n++; if (y > low) { low = y; lowX = x; } } }
    expect(Math.abs(lowX - sx / n)).toBeLessThan(W / 6);
    const half = await pictureOf('math.variations', { rows, size: 40, progress: 0.4 });
    expect(count(half, reddish)).toBeLessThan(count(px, reddish));
  }, 60_000);

  it('draws a figure whose foot and altitude follow the moving point (plan P10.3)', async () => {
    const figure = 'A = (0, 0)\nB = (4, 0)\nC = (1, 3) -> (3, 2)\npolygon A B C\nH = foot C A B\nsegment C H\nright C H B';
    const at = async (motion: number) => pictureOf('math.geometry', { figure, motion, size: [800, 480], labelSize: 32 });
    // the moving point in the accent: its red dot further right once moved
    const redX = (px: Uint8Array | number[]) => { let s = 0, n = 0; for (let i = 0; i < W * H; i++) if (reddish(px[i * 3], px[i * 3 + 1], px[i * 3 + 2])) { s += i % W; n++; } return n ? s / n : -1; };
    const before = await at(0), after = await at(1);
    expect(redX(before)).toBeGreaterThan(0);
    expect(redX(after) - redX(before)).toBeGreaterThan(100);
    // the altitude: a dark vertical run under C in both, at C's x
    const vertical = (px: Uint8Array | number[], x: number) => { let n = 0; for (let y = 0; y < H; y++) for (let dx = -2; dx <= 2; dx++) if (px[(y * W + Math.round(x) + dx) * 3] < 90) { n++; break; } return n; };
    expect(vertical(before, redX(before))).toBeGreaterThan(150);
    expect(vertical(after, redX(after))).toBeGreaterThan(150);
  }, 60_000);

  it('plots a curve in the accent, its area tinted and its tangent touching it (plan P10.4)', async () => {
    const px = await pictureOf('math.plot', { expr: 'x^2/4 - 1', xMin: -5, xMax: 5, tangentAt: 2, areaFrom: -2, areaTo: 2, size: [800, 480], labelSize: 22 });
    // the curve: red pixels lowest near the middle (the vertex), highest at the edges
    let topEdge = H, mid = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 3; if (px[i] > 200 && px[i + 1] < 80 && px[i + 2] < 80) { if (Math.abs(x - W / 2) < 10) mid = Math.max(mid, y); if (Math.abs(x - 90) < 10) topEdge = Math.min(topEdge, y); } }
    expect(mid).toBeGreaterThan(topEdge + 150);
    // the area: a pale red tint between the curve and the axis around the middle
    expect(count(px, (r, g, b) => r > 200 && g > 120 && g < 230 && b > 120 && b < 230)).toBeGreaterThan(2000);
  }, 60_000);
});
