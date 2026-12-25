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
  /** the mean difference of two frames inside x0..x1 */
  const diffIn = (a: Uint8Array | number[], b: Uint8Array | number[], x0: number, x1: number) => {
    let d = 0;
    for (let y = 0; y < H; y++) for (let x = x0; x < x1; x++) d += Math.abs(a[(y * W + x) * 3] - b[(y * W + x) * 3]);
    return d / (H * (x1 - x0));
  };
  it('turns the tens wheel only as the units pass from 9 to 0', async () => {
    const wheels = doc({ from: '0', to: '99', mode: 'timer', rate: 1, style: 'mechanical', align: 'center' }, 'en');
    const [a, b, c, d] = [await still(wheels, 12.2), await still(wheels, 12.8), await still(wheels, 19.2), await still(wheels, 19.8)];
    // the tens on the left half of the figures, the units on the right
    expect(diffIn(a.px, b.px, 0, W / 2 - 2)).toBeLessThan(0.05);
    expect(diffIn(a.px, b.px, W / 2 + 2, W)).toBeGreaterThan(1);
    expect(diffIn(c.px, d.px, 0, W / 2 - 2)).toBeGreaterThan(1);
  }, 60_000);
  it('lets a split flap fall in two halves', async () => {
    const flaps = doc({ from: '5', to: '0', mode: 'timer', rate: -1, style: 'flap' }, 'en');
    const rest = await still(flaps, 0.9), falling = await still(flaps, 1.08), after = await still(flaps, 1.7);
    expect(falling.px).not.toEqual(rest.px);
    expect(falling.px).not.toEqual(after.px);
    expect(after.lit).toBeGreaterThan(300);
  }, 60_000);
});
