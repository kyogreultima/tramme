// A text written from the right (plan I11), drawn in Chrome: aligned at its start, it ends at its position from the
// left, as Arabic starts from the right. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const W = 640, H = 200;
const doc = (text: string, align: string) => ({
  schema: 'tramme/1', meta: { title: 'dir' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 1, background: '#000000', order: ['t'], layers: { t: { type: 'text', transform: { position: [W / 2, 120] }, props: { text, size: 60, align, color: '#FFFFFF' } } } } },
});

describe.skipIf(!CHROME)('a text written from the right in Chrome', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const span = async (text: string, align: string) => {
    await page.call('open', doc(text, align), { raster: 'cpu' });
    const r = await page.call('still', 0);
    expect(r.errors).toEqual([]);
    const px = await page.pixels(r.url, W, H);
    let lo = W, hi = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (px[(y * W + x) * 3] > 128) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
    return [lo, hi];
  };
  it('starts Arabic from the right, and English from the left', async () => {
    const [lo, hi] = await span('مرحبا بكم', 'start');
    expect(hi).toBeLessThanOrEqual(W / 2 + 3);
    expect(lo).toBeLessThan(W / 2 - 60);
    const [lo2] = await span('Hello there', 'start');
    expect(lo2).toBeGreaterThanOrEqual(W / 2 - 3);
    const [, hi3] = await span('مرحبا بكم', 'end');
    expect(hi3).toBeGreaterThan(W / 2 + 60);
  }, 60_000);
});
