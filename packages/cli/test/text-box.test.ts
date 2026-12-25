// A text set in a column (plan I1): every hard text (E10) stays inside 300, 600 and 900 px; justified lines
// reach the column's edge; a background fills the box. Contributors without Chrome skip it.

import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';
import { HARD_TEXTS } from '../../../apps/editor/test/hard-texts.ts';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;
const W = 1000, H = 1400, X = 50, Y = 80;
const film = (props: Record<string, unknown>) => ({
  schema: 'tramme/1', meta: { title: 'box' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 1, background: '#000000', order: ['t'], layers: {
    t: { type: 'text', transform: { position: [X, Y] }, props: { size: 48, color: '#FFFFFF', ...props } },
  } } },
});

describe.skipIf(!CHROME)('a text in a column', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await units!.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  /** the columns where something is drawn, left and right, and the rows, top and bottom */
  const extent = async (props: Record<string, unknown>) => {
    await page.call('open', film(props), { raster: 'gpu' });
    const r = await page.call('still', 0);
    expect(r.errors).toEqual([]);
    const px = await sharp(Buffer.from((r.url as string).split(',')[1], 'base64')).removeAlpha().raw().toBuffer();
    let left = W, right = -1, top = H, bottom = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      if (px[i] + px[i + 1] + px[i + 2] > 120) { left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y); }
    }
    return { left, right, top, bottom };
  };

  it('keeps every hard text inside 300, 600 and 900 px', async () => {
    for (const width of [300, 600, 900]) {
      for (const [name, text] of Object.entries(HARD_TEXTS)) {
        const e = await extent({ text, width });
        if (e.right < 0) continue;
        // a glyph may lean a few pixels past its advance (an italic, a diacritic): no more
        expect(e.left, `${name} at ${width}`).toBeGreaterThanOrEqual(X - 8);
        expect(e.right, `${name} at ${width}`).toBeLessThanOrEqual(X + width + 8);
      }
    }
  }, 600_000);

  it('breaks a long text to the column, spreads justified lines to its edge, and fills its background', async () => {
    const text = 'The quick brown fox jumps over the lazy dog and keeps on running far away';
    const free = await extent({ text });
    expect(free.right).toBeGreaterThan(X + 1200 - W);
    const set = await extent({ text, width: 400 });
    expect(set.right).toBeLessThanOrEqual(X + 408);
    expect(set.bottom - set.top).toBeGreaterThan(48 * 3);
    // justified: the first line's ink reaches the column's right edge
    const first = await extent({ text: 'aaaa bb cc dddd ee ff gg hhhh iii', width: 400, justify: true, maxLines: 1 });
    expect(first.right).toBeLessThanOrEqual(X + 408);
    const spread = await extent({ text: 'aaaa bb cc dddd ee ff gg hhhh iii jjj kkk', width: 400, justify: true });
    expect(spread.right).toBeGreaterThan(X + 380);
    // a background: the whole box, its padding included
    const box = await extent({ text: 'Hi', width: 400, height: 200, padding: 20, box: '#FFFFFF', color: '#FFFFFF' });
    expect(box.left).toBe(X - 20);
    expect(box.right).toBe(X + 420 - 1);
    // the box starts at a fraction of a pixel (above the first baseline): one row of blend
    expect(Math.abs(box.bottom - box.top + 1 - 240)).toBeLessThanOrEqual(1);
  }, 120_000);

  it('shrinks a text to fit and fills a box', async () => {
    const text = 'A headline far too long for its box';
    const shrunk = await extent({ text, width: 300, fit: 'shrink', maxLines: 1, minSize: 8 });
    expect(shrunk.right).toBeLessThanOrEqual(X + 308);
    expect(shrunk.bottom - shrunk.top).toBeLessThan(48);
    const grown = await extent({ text: 'Big', width: 600, height: 400, fit: 'grow' });
    expect(grown.right - grown.left).toBeGreaterThan(400);
  }, 120_000);
});
