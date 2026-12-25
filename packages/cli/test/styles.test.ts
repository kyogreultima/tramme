// The layer styles read from the layer's distance field (plan H3), drawn in Chrome.
// Contributors without Chrome skip it.

import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;
const W = 320, H = 180;

/** a black frame and one layer carrying the effect */
const film = (layer: Record<string, unknown>, effect: Record<string, unknown> | null) => ({
  schema: 'tramme/1', meta: { title: 'style' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 1, background: '#000000', order: ['a'], layers: { a: { ...layer, ...(effect ? { effects: [{ id: 'e', ...effect }] } : {}) } } } },
});
/** a grey box from x 60 to 260, y 40 to 140 */
const box = { type: 'shape.rect', transform: { position: [160, 90] }, props: { size: [200, 100], fill: '#606060' } };

describe.skipIf(!CHROME)('the layer styles', () => {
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

  it('draws an outline of its width to the pixel, outside, inside, and a second one', async () => {
    const out = await still(film(box, { type: 'fx.outline', props: { width: 6, color: '#FFFFFF' } }));
    // right edge at x 260: white up to 266, black after; the box itself untouched
    expect([at(out, 261, 90), at(out, 265, 90), at(out, 267, 90), at(out, 255, 90)]).toEqual([255, 255, 0, 0x60]);
    // the same along the top, a corner rounded by its distance
    expect([at(out, 160, 37), at(out, 160, 32)]).toEqual([255, 0]);
    expect(at(out, 263, 37)).toBe(255);
    expect(at(out, 265, 35)).toBeLessThan(255);
    const inside = await still(film(box, { type: 'fx.outline', props: { width: 6, position: 'inside', color: '#FFFFFF' } }));
    expect([at(inside, 258, 90), at(inside, 255, 90), at(inside, 253, 90), at(inside, 262, 90)]).toEqual([255, 255, 0x60, 0]);
    const two = await still(film(box, { type: 'fx.outline', props: { width: 6, color: '#FFFFFF', width2: 4, color3: '#FF0000' } }));
    expect([at(two, 265, 90), two[(90 * W + 268) * 3 + 0], two[(90 * W + 268) * 3 + 1], at(two, 271, 90)]).toEqual([255, 255, 0, 0]);
  }, 60_000);

  it('rings a text\'s letters too', async () => {
    const text = { type: 'text', transform: { position: [160, 100] }, props: { text: 'Aa', size: 90, color: '#606060', align: 'center' } };
    const count = (b: Buffer) => { let n = 0; for (let i = 0; i < b.length; i += 3) if (b[i] === 255) n++; return n; };
    expect(count(await still(film(text, null)))).toBe(0);
    expect(count(await still(film(text, { type: 'fx.outline', props: { width: 4, color: '#FFFFFF' } })))).toBeGreaterThan(400);
  }, 60_000);

  it('lights the inside of the edge, fading inward (inner glow)', async () => {
    const b = await still(film(box, { type: 'fx.innerGlow', props: { color: '#FFFFFF', size: 12, strength: 1 } }));
    expect(at(b, 259, 90)).toBeGreaterThan(at(b, 252, 90));
    expect(at(b, 252, 90)).toBeGreaterThan(at(b, 240, 90) - 1);
    expect(at(b, 160, 90)).toBe(0x60);
  }, 60_000);

  it('peels the sticker\'s corner and borders it', async () => {
    const b = await still(film(box, { type: 'fx.sticker', props: { width: 8, fold: 0.25, shadow: 0 } }));
    // the border all round, the bottom right corner gone and folded back paler over the sticker
    expect(at(b, 160, 36)).toBe(255);
    expect(at(b, 64, 136)).toBe(0x60);
    expect(at(b, 263, 143)).toBe(0);
    expect(at(b, 210, 105)).toBeGreaterThan(0x60);
  }, 60_000);

  it('runs a long shadow its length, and an extrusion its depth, the way they fall', async () => {
    const small = { type: 'shape.rect', transform: { position: [100, 60] }, props: { size: [40, 40], fill: '#FFFFFF' } };
    const sh = await still(film(small, { type: 'fx.longShadow', props: { angle: 0, length: 60, color: '#FF0000', fade: 0 } }));
    // to the right of the square (x 120): red for 60 px, then black; nothing to its left
    expect([sh[(60 * W + 125) * 3], sh[(60 * W + 175) * 3], sh[(60 * W + 185) * 3], sh[(60 * W + 75) * 3]]).toEqual([255, 255, 0, 0]);
    const ex = await still(film(small, { type: 'fx.extrude', props: { angle: 90, depth: 20, color: '#00FF00', color2: '#00FF00' } }));
    // below it (y 80): green for 20 px
    expect([ex[(85 * W + 100) * 3 + 1], ex[(98 * W + 100) * 3 + 1], ex[(104 * W + 100) * 3 + 1]]).toEqual([255, 255, 0]);
  }, 60_000);

  it('mirrors the layer under itself past its gap, fading (reflection), and lays a gradient over its shape', async () => {
    const white = { type: 'shape.rect', transform: { position: [160, 50] }, props: { size: [100, 40], fill: '#FFFFFF' } };
    const r = await still(film(white, { type: 'fx.reflection', props: { height: 1, opacity: 0.5, gap: 10 } }));
    // bottom at y 70: the gap, then about half white fading to nothing 40 px later
    expect(at(r, 160, 74)).toBe(0);
    expect(Math.abs(at(r, 160, 82) - 120)).toBeLessThan(20);
    expect(at(r, 160, 100)).toBeLessThan(at(r, 160, 84));
    expect(at(r, 160, 125)).toBe(0);
    const g = await still(film(white, { type: 'fx.gradientOverlay', props: { from: '#FF0000', to: '#0000FF', angle: 90, opacity: 1 } }));
    // red at its top, blue at its bottom, nothing outside
    const px = (x: number, y: number) => [g[(y * W + x) * 3], g[(y * W + x) * 3 + 2]];
    expect(px(160, 32)[0]).toBeGreaterThan(200);
    expect(px(160, 68)[1]).toBeGreaterThan(200);
    expect(px(160, 80)).toEqual([0, 0]);
  }, 60_000);
});
