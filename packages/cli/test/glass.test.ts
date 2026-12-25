// Frosted and liquid glass (plan H4): what is under a layer, seen through its shape, drawn in Chrome.
// Contributors without Chrome skip it.

import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;
const W = 320, H = 180;

/** red left of x 160, blue right of it, and over them a faint white card from x 100 to 220 carrying the glass */
const film = (glass: Record<string, unknown>, card: Record<string, unknown> = {}, x = 160) => ({
  schema: 'tramme/1', meta: { title: 'glass' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 1, background: '#000000', order: ['red', 'blue', 'card'], layers: {
    red: { type: 'shape.rect', transform: { position: [80, 90] }, props: { size: [160, 180], fill: '#FF0000' } },
    blue: { type: 'shape.rect', transform: { position: [240, 90] }, props: { size: [160, 180], fill: '#0000FF' } },
    card: { type: 'shape.rect', transform: { position: [x, 90] }, props: { size: [120, 80], fill: '#FFFFFF1A', ...card }, effects: [{ id: 'g', type: 'fx.backdrop', props: { fill: 1, lighten: 0, saturation: 1, rim: 0, ...glass } }] },
  } } },
});

describe.skipIf(!CHROME)('glass', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await units!.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const still = async (doc: unknown) => {
    await page.call('open', doc, { raster: 'gpu' });
    const r = await page.call('still', 0.5);
    expect(r.errors).toEqual([]);
    return sharp(Buffer.from((r.url as string).split(',')[1], 'base64')).removeAlpha().raw().toBuffer();
  };
  const px = (b: Buffer, x: number, y: number) => [b[(y * W + x) * 3], b[(y * W + x) * 3 + 1], b[(y * W + x) * 3 + 2]];

  it('blurs what is under the layer inside its shape only, and lightens it', async () => {
    const sharpGlass = await still(film({ blur: 0 }));
    expect(px(sharpGlass, 155, 90)[2]).toBeLessThan(40);
    const frosted = await still(film({ blur: 30 }));
    // inside, by the split: red and blue mixed; outside the card, as sharp as before
    const [r, , b] = px(frosted, 155, 90);
    expect(r).toBeGreaterThan(80); expect(b).toBeGreaterThan(80);
    expect(px(frosted, 155, 30)).toEqual([255, 0, 0]);
    expect(px(frosted, 165, 30)).toEqual([0, 0, 255]);
    // lightened: the card's red side goes toward white
    const light = await still(film({ blur: 0, lighten: 0.5 }));
    expect(px(light, 120, 90)[1]).toBeGreaterThan(px(sharpGlass, 120, 90)[1] + 80);
  }, 60_000);

  it('bends the picture toward its middle near the rim (liquid glass), and leaves the frame alone without a card under it', async () => {
    const flat = await still(film({ blur: 0 }, { size: [120, 80] }));
    const bent = await still(film({ blur: 0, refraction: 24 }, { size: [60, 80] }, 180));
    const straight = await still(film({ blur: 0, refraction: 0 }, { size: [60, 80] }, 180));
    // a card from x 150 to 210: by its left rim the straight glass shows the red under it, the bent one the blue further in
    expect(px(straight, 152, 90)[0]).toBeGreaterThan(200);
    expect(px(bent, 152, 90)[2]).toBeGreaterThan(px(straight, 152, 90)[2] + 60);
    // in its middle, nothing bends
    expect(px(bent, 180, 90)).toEqual(px(straight, 180, 90));
    expect(px(flat, 60, 90)).toEqual([255, 0, 0]);
  }, 60_000);

  it('fills the whole shape of an opaque layer with glass, the layer showing over it at its fill', async () => {
    const solid = await still(film({ blur: 30, fill: 0.25 }, { fill: '#00FF00' }));
    // a green card: a quarter green, the rest the red and blue under it, blurred
    const [r, g, b] = px(solid, 155, 90);
    expect(Math.abs(g - 64)).toBeLessThan(6);
    expect(r).toBeGreaterThan(60); expect(b).toBeGreaterThan(60);
  }, 60_000);
});
