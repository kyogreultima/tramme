// A text in several styles (plan I3): runs with no style draw as the string, a bold word is wider, a colour shows
// where its run is, a raised run sits higher, and runs break to a column. Contributors without Chrome skip it.

import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;
const W = 800, H = 400, X = 40, BASE = 160;
const film = (text: unknown, props: Record<string, unknown> = {}) => ({
  schema: 'tramme/1', meta: { title: 'runs' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 1, background: '#000000', order: ['t'], layers: {
    t: { type: 'text', transform: { position: [X, BASE] }, props: { text, size: 72, color: '#FFFFFF', ...props } },
  } } },
});

describe.skipIf(!CHROME)('runs in several styles', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await units!.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const shot = async (text: unknown, props: Record<string, unknown> = {}) => {
    await page.call('open', film(text, props), { raster: 'gpu' });
    const r = await page.call('still', 0);
    expect(r.errors).toEqual([]);
    return sharp(Buffer.from((r.url as string).split(',')[1], 'base64')).removeAlpha().raw().toBuffer();
  };
  const ink = (px: Buffer, test: (r: number, g: number, b: number) => boolean) => {
    let left = W, right = -1, top = H, bottom = -1, n = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 3; if (test(px[i], px[i + 1], px[i + 2])) { n++; left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y); } }
    return { left, right, top, bottom, n };
  };
  const lit = (r: number, g: number, b: number) => r + g + b > 150, red = (r: number, g: number, b: number) => r > 180 && g < 80 && b < 80;

  it('draws runs with no style as the string', async () => {
    const plain = await shot('Hello world, again');
    const runs = await shot([{ text: 'Hello ' }, { text: 'world, ' }, { text: 'again' }]);
    expect(units!.gap(runs, plain).mean).toBeLessThan(0.05);
  }, 60_000);

  it('makes a bold run wider, colours a run where it is, and raises a shifted one', async () => {
    const thin = ink(await shot([{ text: 'aaa ' }, { text: 'bbb' }]), lit);
    const bold = ink(await shot([{ text: 'aaa ' }, { text: 'bbb', style: { weight: 900 } }]), lit);
    expect(bold.right).toBeGreaterThan(thin.right + 3);
    const coloured = await shot([{ text: 'white ' }, { text: 'red', style: { color: '#FF0000' } }]);
    const r = ink(coloured, red), all = ink(coloured, lit);
    expect(r.n).toBeGreaterThan(300);
    // the red word comes after the white one
    expect(r.left).toBeGreaterThan(all.left + 100);
    const flat = ink(await shot([{ text: 'E' }, { text: '2', style: { size: 0.6 } }]), lit);
    const up = ink(await shot([{ text: 'E' }, { text: '2', style: { size: 0.6, shift: 0.5 } }]), lit);
    expect(up.top).toBeLessThan(flat.top - 10);
  }, 60_000);

  it('breaks runs to a column', async () => {
    const text = [{ text: 'A sentence with ' }, { text: 'one bold part', style: { weight: 800 } }, { text: ' that keeps going for a while' }];
    const e = ink(await shot(text, { width: 300 }), lit);
    expect(e.right).toBeLessThanOrEqual(X + 308);
    expect(e.bottom - e.top).toBeGreaterThan(72 * 2);
  }, 60_000);
});
