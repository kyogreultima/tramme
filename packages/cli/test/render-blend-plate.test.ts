// The blend modes over the composition's background (plan B9): a layer in "screen" or "add" over
// the background blends with it exactly as it blends with a rectangle of the same colour; a frame
// without a blend mode is drawn as before. Contributors without Chrome skip these.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const W = 160, H = 90, BG = '#406080';
const MODES = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'add'];
/** a square in a blend mode, over the background or over a rectangle of its colour */
function scene(blend: string, over: 'background' | 'rect', effects: unknown[] = []) {
  const layers: Record<string, unknown> = { sq: { type: 'shape.rect', blend, transform: { position: [80, 45] }, props: { size: [40, 40], fill: '#C08020' } } };
  if (over === 'rect') layers.ground = { type: 'shape.rect', transform: { position: [80, 45] }, props: { size: [W, H], fill: BG } };
  return {
    schema: 'tramme/1', meta: { title: 'blend' }, tokens: {}, assets: {}, root: 'main',
    compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 1, background: over === 'background' ? BG : '#000000', motionBlur: { samples: 1, shutter: 0 }, effects,
      layers, order: over === 'rect' ? ['ground', 'sq'] : ['sq'] } },
  };
}

describe.skipIf(!CHROME)('a blend mode over the background', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const at = async (d: unknown, x: number, y: number) => {
    await page.call('open', d, { raster: 'cpu' });
    const r = await page.call('still', 0.5);
    expect(r.errors).toEqual([]);
    const px = await page.pixels(r.url, W, H);
    return [...px.subarray((y * W + x) * 3, (y * W + x) * 3 + 3)];
  };

  for (const mode of MODES) {
    it(`blends in ${mode} with the background as with a rectangle of its colour`, async () => {
      const a = await at(scene(mode, 'background'), 80, 45), b = await at(scene(mode, 'rect'), 80, 45);
      a.forEach((v, i) => expect(Math.abs(v - b[i])).toBeLessThanOrEqual(1));
      // and outside the square, the background itself
      expect(await at(scene(mode, 'background'), 5, 5)).toEqual(await at(scene(mode, 'rect'), 5, 5));
    }, 60_000);
  }

  it('keeps the vignette of the background', async () => {
    const vig = [{ id: 'v', type: 'look.vignette', props: { amount: 0.8 } }];
    const plain = await at(scene('normal', 'background', vig), 2, 2), blended = await at(scene('screen', 'background', vig), 2, 2);
    blended.forEach((v, i) => expect(Math.abs(v - plain[i])).toBeLessThanOrEqual(2));
    expect(plain[2]).toBeLessThan(0x80 - 10);
  }, 60_000);
});
