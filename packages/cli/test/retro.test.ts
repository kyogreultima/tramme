// Glitch and retro (plan H7): RGB split, scanlines, interlace, a CRT screen and the rest, drawn in Chrome.
// Contributors without Chrome skip it.

import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;
const W = 320, H = 180;

/** a black frame and a layer carrying the effect (by default a white bar from x 150 to 170) */
const film = (effect: Record<string, unknown> | null, layer?: Record<string, unknown>) => ({
  schema: 'tramme/1', meta: { title: 'retro' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 4, background: '#000000', order: ['a'], layers: {
    a: { ...(layer ?? { type: 'shape.rect', transform: { position: [160, 90] }, props: { size: [20, 180], fill: '#FFFFFF' } }), ...(effect ? { effects: [{ id: 'e', ...effect }] } : {}) },
  } } },
});
const white = { type: 'shape.rect', transform: { position: [160, 90] }, props: { size: [W, H], fill: '#FFFFFF' } };

describe.skipIf(!CHROME)('glitch and retro', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await units!.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const still = async (doc: unknown, t = 0.5) => {
    await page.call('open', doc, { raster: 'gpu' });
    const r = await page.call('still', t);
    expect(r.errors).toEqual([]);
    return sharp(Buffer.from((r.url as string).split(',')[1], 'base64')).removeAlpha().raw().toBuffer();
  };
  const px = (b: Buffer, x: number, y: number) => [b[(y * W + x) * 3], b[(y * W + x) * 3 + 1], b[(y * W + x) * 3 + 2]];

  it('pulls red and blue apart by its spread, at its angle', async () => {
    const s = await still(film({ type: 'fx.rgbSplit', props: { amount: 10, angle: 0 } }));
    // the bar from 150 to 170: its red 10 px to the left, its blue 10 px to the right, its green in place
    expect(px(s, 145, 90)).toEqual([255, 0, 0]);
    expect(px(s, 155, 90)).toEqual([255, 255, 0]);
    expect(px(s, 165, 90)).toEqual([0, 255, 255]);
    expect(px(s, 175, 90)).toEqual([0, 0, 255]);
    expect(px(s, 135, 90)).toEqual([0, 0, 0]);
  }, 60_000);

  it('draws scanlines at their spacing, and shifts every other line (interlace)', async () => {
    const s = await still(film({ type: 'fx.scanlines', props: { spacing: 10, strength: 1 } }, white));
    const col = Array.from({ length: 40 }, (_, y) => px(s, 100, 40 + y)[0]);
    // the same every 10 lines, dark and light in each
    for (let y = 0; y < 30; y++) expect(Math.abs(col[y] - col[y + 10])).toBeLessThan(3);
    expect(Math.max(...col) - Math.min(...col)).toBeGreaterThan(200);
    const i = await still(film({ type: 'fx.interlace', props: { lines: 10, offset: 20, darken: 0 } }));
    // the bar on the even bands, shifted 20 px right on the odd ones
    expect([px(i, 160, 5)[0], px(i, 160, 15)[0], px(i, 180, 15)[0], px(i, 180, 5)[0]]).toEqual([255, 0, 255, 0]);
  }, 60_000);

  it('bends the picture on a curved screen, black past its rounded corners', async () => {
    const c = await still(film({ type: 'fx.crt', props: { curvature: 1, vignette: 0, mask: 0, scanlines: 0, glow: 0 } }, white));
    expect(px(c, 1, 1)).toEqual([0, 0, 0]);
    expect(px(c, 160, 90)[0]).toBeGreaterThan(240);
    // the screen still reaches near the middle of each side
    expect(px(c, 160, 10)[0]).toBeGreaterThan(200);
    expect(px(c, 16, 90)[0]).toBeGreaterThan(200);
  }, 60_000);
});
