// Heavy effects drawn lighter while the preview plays (plan H16): the same picture near enough, worked out at half
// size; an effect that is light is drawn exactly as in full. Contributors without Chrome skip it.

import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;
const W = 320, H = 180;
const film = (effect: Record<string, unknown>) => ({
  schema: 'tramme/1', meta: { title: 'light' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 1, background: '#000000', order: ['r'], layers: {
    r: { type: 'shape.rect', transform: { position: [160, 90] }, props: { size: [120, 80], fill: '#FFFFFF' }, effects: [{ id: 'e', ...effect }] },
  } } },
});

describe.skipIf(!CHROME)('heavy effects drawn lighter while playing', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await units!.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const still = async (doc: unknown, lightEffects: boolean) => {
    await page.call('open', doc, { raster: 'gpu', lightEffects });
    const r = await page.call('still', 0.5);
    expect(r.errors).toEqual([]);
    return sharp(Buffer.from((r.url as string).split(',')[1], 'base64')).removeAlpha().raw().toBuffer();
  };

  it('draws a heavy effect at half size near enough, and a light one exactly', async () => {
    const heavy = film({ type: 'fx.glow', props: { radius: 160, strength: 2 } });
    const full = await still(heavy, false), light = await still(heavy, true);
    expect(units!.gap(light, full).mean).toBeLessThan(4);
    // it was worked out at half size: not the very same pixels
    expect(units!.gap(light, full).worst).toBeGreaterThan(0);
    const easy = film({ type: 'fx.tint', props: { color: '#FF0000', amount: 1 } });
    expect(units!.gap(await still(easy, true), await still(easy, false)).worst).toBe(0);
  }, 60_000);
});
