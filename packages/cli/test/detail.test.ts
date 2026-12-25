// Sharpness and detail (plan H5): sharpen, denoise, find edges, emboss, drawn in Chrome.
// Contributors without Chrome skip it.

import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;
const W = 320, H = 180;

/** thin stripes a little lighter than the box, inside it: the noise */
const STRIPES = Array.from({ length: 15 }, (_, i) => 131 + 4 * i);
/** a dark grey frame, a light grey box from x 100 to 220 carrying the effect (and its noise) */
const film = (effect: Record<string, unknown> | null, noise = false) => ({
  schema: 'tramme/1', meta: { title: 'detail' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 1, background: '#000000', order: ['bg', 'a'], layers: {
    bg: { type: 'shape.rect', transform: { position: [160, 90] }, props: { size: [W, H], fill: '#404040' } },
    a: { type: 'group', children: ['dark', 'light', ...STRIPES.map((_, i) => `n${i}`).slice(0, noise ? STRIPES.length : 0)], ...(effect ? { effects: [{ id: 'e', ...effect }] } : {}) },
    dark: { type: 'shape.rect', transform: { position: [160, 90] }, props: { size: [W, H], fill: '#404040' } },
    light: { type: 'shape.rect', transform: { position: [160, 90] }, props: { size: [120, 80], fill: '#A0A0A0' } },
    ...(noise ? Object.fromEntries(STRIPES.map((x, i) => [`n${i}`, { type: 'shape.rect', transform: { position: [x, 90] }, props: { size: [2, 60], fill: '#B4B4B4' } }])) : {}),
  } } },
});

describe.skipIf(!CHROME)('sharpness and detail', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await units!.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const still = async (doc: unknown) => {
    await page.call('open', doc, { raster: 'gpu' });
    const r = await page.call('still', 0.5);
    expect(r.errors).toEqual([]);
    return sharp(Buffer.from((r.url as string).split(',')[1], 'base64')).removeAlpha().raw().toBuffer();
  };
  const at = (b: Buffer, x: number, y: number) => b[(y * W + x) * 3];

  it('sharpens an edge: lighter just inside it, darker just outside, the flat parts left alone', async () => {
    const plain = await still(film(null));
    const s = await still(film({ type: 'fx.sharpen', props: { amount: 1.5, radius: 2 } }));
    // the box's right edge at x 220
    expect(at(s, 218, 90)).toBeGreaterThan(at(plain, 218, 90) + 20);
    expect(at(s, 222, 90)).toBeLessThan(at(plain, 222, 90) - 10);
    expect(Math.abs(at(s, 160, 90) - at(plain, 160, 90))).toBeLessThan(2);
    expect(Math.abs(at(s, 30, 30) - at(plain, 30, 30))).toBeLessThan(2);
  }, 60_000);

  it('finds the edges as light lines on black, and embosses them lit from the top left', async () => {
    const e = await still(film({ type: 'fx.edges', props: { strength: 2 } }));
    expect(at(e, 220, 90)).toBeGreaterThan(200);
    expect([at(e, 160, 90), at(e, 30, 30)]).toEqual([0, 0]);
    const m = await still(film({ type: 'fx.emboss', props: { angle: 135, height: 2 } }));
    // flat parts mid grey; the top edge, facing the light, brighter than the bottom one
    expect(Math.abs(at(m, 160, 90) - 128)).toBeLessThan(4);
    expect(at(m, 160, 51)).toBeGreaterThan(at(m, 160, 129) + 60);
  }, 60_000);

  it('takes out noise inside a flat part and keeps the edge (denoise)', async () => {
    const spread = (b: Buffer) => { let lo = 255, hi = 0; for (let x = 130; x < 190; x++) { lo = Math.min(lo, at(b, x, 90)); hi = Math.max(hi, at(b, x, 90)); } return hi - lo; };
    const plain = await still(film(null, true));
    const d = await still(film({ type: 'fx.denoise', props: { radius: 4, threshold: 0.2 } }, true));
    expect(spread(plain)).toBeGreaterThan(15);
    expect(spread(d)).toBeLessThan(spread(plain) / 2);
    // the edge stays as sharp as it was
    expect(at(d, 216, 90) - at(d, 224, 90)).toBeGreaterThan(70);
  }, 60_000);
});
