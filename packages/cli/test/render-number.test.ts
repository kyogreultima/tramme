// The number layer drawn by Chrome (plan I12): a countdown in its own time, money as French writes it, rolled.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const W = 640, H = 200;
const doc = (props: Record<string, unknown>, lang = 'fr') => ({
  schema: 'tramme/1', meta: { title: 'number', lang }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 90, background: '#000000', order: ['n'], layers: { n: { type: 'text.number', transform: { position: [W / 2, 130] }, props: { size: 80, align: 'center', color: '#FFFFFF', ...props } } } } },
});

describe.skipIf(!CHROME)('the number layer in Chrome', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const still = async (d: unknown, t: number) => {
    await page.call('open', d, { raster: 'cpu' });
    const r = await page.call('still', t);
    expect(r.errors).toEqual([]);
    const px = await page.pixels(r.url, W, H);
    let lit = 0;
    for (let i = 0; i < W * H; i++) if (px[i * 3] > 128) lit++;
    return { px, lit };
  };
  it('counts down in its own time, and rolls each step in', async () => {
    const countdown = doc({ from: '1:00', to: '0:00', mode: 'timer', rate: -1, format: 'duration', style: 'roll' }, 'en');
    const start = await still(countdown, 0), rest = await still(countdown, 0.9), rolling = await still(countdown, 1.08);
    expect(start.lit).toBeGreaterThan(500);
    // resting on 1:00 then on 0:59: other figures; in its roll, between the two
    expect(rest.px).not.toEqual(start.px);
    expect(rolling.px).not.toEqual(rest.px);
    const after = await still(countdown, 1.9);
    expect(after.px).not.toEqual(rolling.px);
  }, 60_000);
  it('writes money the French way', async () => {
    const { lit } = await still(doc({ from: '0', to: '1234,5', format: 'currency', currency: 'EUR', decimals: 2 }), 0);
    expect(lit).toBeGreaterThan(1000);
  }, 60_000);
});
