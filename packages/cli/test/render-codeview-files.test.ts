// The code view drawn by Chrome (plan P13): a named theme's panel and colours (P13.1); tabs over several files, the
// marker sliding and the code crossfading from one to the next, folded blocks drawn as one line (P13.2).
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

describe.skipIf(!CHROME)('the code view drawn', () => {
  let page: AuditPage, units: typeof import('../../../scripts/audit/units.ts');
  beforeAll(async () => { units = await import('../../../scripts/audit/units.ts'); page = await units.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const W = 960, H = 540;

  const pictureOf = async (props: Record<string, unknown>) => {
    const doc: any = units.docOf(units.units.find((x) => x.name === 'codeview.code')!, { panel: [880, 480], size: 24, progress: 1, ...props });
    doc.compositions.main.layers.a.transform = { position: [W / 2, H / 2] };
    doc.compositions.main.background = '#808080';
    await page.call('open', doc, { raster: 'cpu' });
    const r = await page.call('still', 0.25);
    expect(r.errors).toEqual([]);
    if (process.env.LOOK) (await import('node:fs')).appendFileSync('/tmp/look-code.txt', r.url + '\n');
    return page.pixels(r.url, W, H);
  };
  const count = (px: Uint8Array | number[], test: (r: number, g: number, b: number) => boolean, x0 = 0, x1 = W, y0 = 0, y1 = H) => { let n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * W + x) * 3; if (test(px[i], px[i + 1], px[i + 2])) n++; } return n; };
  const near = (hex: string, tol = 12) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return (r: number, g: number, b: number) => Math.abs(r - c[0]) <= tol && Math.abs(g - c[1]) <= tol && Math.abs(b - c[2]) <= tol; };
  const at = (px: Uint8Array | number[], x: number, y: number) => { const i = (y * W + x) * 3; return [px[i], px[i + 1], px[i + 2]]; };

  it('draws a named theme: the panel in its colour, its keywords and strings in theirs (plan P13.1)', async () => {
    const px = await pictureOf({ code: 'const name = "Ada";\nfunction greet() {\n  return name;\n}', theme: 'github-dark' });
    expect(at(px, 60, 300)).toEqual([0x24, 0x29, 0x2e]);
    expect(count(px, near('#f97583', 30))).toBeGreaterThan(150);
    expect(count(px, near('#9ecbff', 30))).toBeGreaterThan(60);
  }, 60_000);

  it('puts the file names in tabs, the marker under the open one, sliding to the next (plan P13.2)', async () => {
    const files = [{ name: 'app.ts', code: 'export const a = 1;' }, { name: 'style.css', code: '.card { color: red; }' }];
    const accent = near('#2ec4b6', 40);
    // the marker: a band of the accent along the tab bar's foot, under the first tab, then the second
    const first = await pictureOf({ files, file: 0, accent: '#2ec4b6' });
    const second = await pictureOf({ files, file: 1, accent: '#2ec4b6' });
    const markerX = (px: Uint8Array | number[]) => { let sum = 0, n = 0; for (let y = 30; y < 90; y++) for (let x = 0; x < W; x++) if (accent(...(at(px, x, y) as [number, number, number]))) { sum += x; n++; } return n ? sum / n : -1; };
    expect(markerX(first)).toBeGreaterThan(0);
    expect(markerX(second)).toBeGreaterThan(markerX(first) + 40);
    // half way: the marker between the two, the two files' code both faint
    const half = await pictureOf({ files, file: 0.5, accent: '#2ec4b6' });
    expect(markerX(half)).toBeGreaterThan(markerX(first) + 10);
    expect(markerX(half)).toBeLessThan(markerX(second) - 10);
  }, 90_000);

  it('folds a block into one line that holds its count (plan P13.2)', async () => {
    const code = Array.from({ length: 12 }, (_, i) => `line${i + 1}();`).join('\n');
    const bright = (r: number, g: number, b: number) => r > 200 && g > 200 && b > 200;
    const open = await pictureOf({ code, ink: '#ffffff', accent: '#ffffff', plate: '#000000' });
    const folded = await pictureOf({ code, fold: [[3, 10]], ink: '#ffffff', accent: '#ffffff', plate: '#000000' });
    // the eight lines folded leave much less text, and the rows below the fold climb up
    expect(count(folded, bright)).toBeLessThan(count(open, bright) * 0.6);
    expect(count(folded, bright, 0, W, 380, 520)).toBeLessThan(count(open, bright, 0, W, 380, 520));
  }, 60_000);

  it('marks a word, points a note at a line, underlines an error with its message (plan P13.3)', async () => {
    const code = 'const total = price * count;\nconsole.log(totl);';
    const base = { code, ink: '#ffffff', accent: '#2ec4b6', plate: '#000000' };
    const teal = near('#2ec4b6', 40), red = (r: number, g: number, b: number) => r > 200 && g < 110 && b < 110;
    const none = await pictureOf({ ...base });
    const marked = await pictureOf({ ...base, marks: [{ line: 1, text: 'price' }] });
    // the box behind "price": a dim teal over the word's place on line 1 only
    const dimTeal = (r: number, g: number, b: number) => g > 25 && g < 80 && b > 25 && b < 80 && r < 30;
    expect(count(marked, dimTeal, 0, W, 40, 80)).toBeGreaterThan(count(none, dimTeal, 0, W, 40, 80) + 300);
    expect(count(marked, dimTeal, 0, W, 90, 140)).toBe(count(none, dimTeal, 0, W, 90, 140));
    // a note at the end of line 1: teal right of the code, its arrow and bar
    const noted = await pictureOf({ ...base, notes: [{ line: 1, text: 'the sum' }] });
    expect(count(noted, teal, 495, W, 30, 100)).toBeGreaterThan(count(none, teal, 495, W, 30, 100) + 100);
    // an error on line 2: a red wave under "totl" and a message below it; nothing red at annotate 0
    const wrong = await pictureOf({ ...base, errors: [{ line: 2, text: 'totl', message: 'totl is not defined' }] });
    const hidden = await pictureOf({ ...base, errors: [{ line: 2, text: 'totl', message: 'totl is not defined' }], annotate: 0 });
    expect(count(wrong, red, 0, W, 100, 200)).toBeGreaterThan(120);
    expect(count(hidden, red)).toBe(0);
  }, 90_000);

  it('replays an asciinema recording in the terminal, its colours and its overwritten lines (plan P13.5)', async () => {
    const cast = [JSON.stringify({ version: 2, width: 40, height: 8 }), JSON.stringify([0.1, 'o', '$ npm test\r\n']), JSON.stringify([0.8, 'o', '\u001b[32m 12 passed\u001b[0m\r\n']), JSON.stringify([1.2, 'o', '\u001b[31m 1 failed\u001b[0m\r\n']), JSON.stringify([1.6, 'o', 'done in 1.4s'])].join('\n');
    const shot = async (progress: number) => {
      const doc: any = units.docOf(units.units.find((x) => x.name === 'codeview.terminal')!, { panel: [880, 480], size: 26, cast, progress, ink: '#ffffff', accent: '#2ec4b6', accent2: '#ff5555', plate: '#000000' });
      doc.compositions.main.layers.a.transform = { position: [W / 2, H / 2] };
      await page.call('open', doc, { raster: 'cpu' });
      const r = await page.call('still', 0.25);
      expect(r.errors).toEqual([]);
      if (process.env.LOOK) (await import('node:fs')).appendFileSync('/tmp/look-code.txt', r.url + '\n');
      return page.pixels(r.url, W, H);
    };
    const teal = near('#2ec4b6', 40), red = near('#ff5555', 40), white = (r: number, g: number, b: number) => r > 200 && g > 200 && b > 200;
    const early = await shot(0.6), late = await shot(1);
    // at 0.96 s of 1.6: the command and the passes (0.8 s), not yet the failure (1.2 s); at the end all of it
    expect(count(early, teal)).toBeGreaterThan(100);
    expect(count(early, red)).toBe(0);
    expect(count(late, red)).toBeGreaterThan(100);
    expect(count(late, white)).toBeGreaterThan(count(early, white));
  }, 60_000);
});
