// Light (plan H9): rays, a sweep, a shimmer, a spotlight, neon, flares and the rest, drawn in Chrome.
// Contributors without Chrome skip it.

import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;
const W = 320, H = 180;

/** a black frame and one layer: a group of the given shapes over a full-frame box of `ground` (none: transparent) */
const film = (effect: Record<string, unknown> | null, shapes: Record<string, Record<string, unknown>>, ground: string | null = '#000000') => ({
  schema: 'tramme/1', meta: { title: 'light' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 4, background: '#000000', order: ['a'], layers: {
    a: { type: 'group', children: [...(ground ? ['bg'] : []), ...Object.keys(shapes)], ...(effect ? { effects: [{ id: 'e', ...effect }] } : {}) },
    ...(ground ? { bg: { type: 'shape.rect', transform: { position: [160, 90] }, props: { size: [W, H], fill: ground } } } : {}),
    ...shapes,
  } } },
});
const rect = (x: number, y: number, w: number, h: number, fill = '#FFFFFF') => ({ type: 'shape.rect', transform: { position: [x, y] }, props: { size: [w, h], fill } });

describe.skipIf(!CHROME)('light', () => {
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

  it('streams rays away from a bright source', async () => {
    const sun = { s: rect(160, 90, 20, 20) };
    const r = await still(film({ type: 'fx.lightRays', props: { center: [0.5, 0.5], length: 0.8, strength: 1.5, threshold: 0.5 } }, sun));
    // 20 px out from the bright square: lit, where the plain frame is black; far out, less
    expect(px(r, 160, 60)[0]).toBeGreaterThan(20);
    expect(px(r, 190, 90)[0]).toBeGreaterThan(20);
    expect(px(r, 160, 8)[0]).toBeLessThan(px(r, 160, 60)[0]);
  }, 60_000);

  it('sweeps a gleam across the layer at its time only, never off the layer', async () => {
    const card = { c: rect(160, 90, 200, 100, '#404040') };
    const fx = { type: 'fx.lightSweep', props: { angle: 0, width: 0.2, duration: 1, repeat: 0, delay: 0 } };
    // halfway through its pass the gleam is in the middle of the card
    const mid = await still(film(fx, card, null), 0.5), after = await still(film(fx, card, null), 1.5);
    expect(px(mid, 160, 90)[0]).toBeGreaterThan(0x40 + 60);
    expect(px(after, 160, 90)[0]).toBe(0x40);
    expect(px(mid, 160, 20)[0]).toBe(0);
    // the shimmer: different a moment later
    const s0 = await still(film({ type: 'fx.shimmer', props: {} }, card, null), 0.2), s1 = await still(film({ type: 'fx.shimmer', props: {} }, card, null), 0.7);
    let differs = 0; for (let x = 60; x < 260; x += 4) differs += Math.abs(px(s0, x, 90)[0] - px(s1, x, 90)[0]) > 4 ? 1 : 0;
    expect(differs).toBeGreaterThan(5);
  }, 60_000);

  it('lights a pool and darkens the rest (spotlight), and glows round a neon tube in its colour', async () => {
    const s = await still(film({ type: 'fx.spotlight', props: { radius: 0.4, darkness: 0.8, softness: 0.2, color: '#FFFFFF' } }, {}, '#C0C0C0'));
    expect(px(s, 160, 90)[0]).toBeGreaterThan(0xC0 - 4);
    expect(px(s, 10, 10)[0]).toBeLessThan(60);
    const tube = { t: rect(160, 90, 160, 6) };
    const n = await still(film({ type: 'fx.neon', props: { color: '#FF0080', glow: 10, intensity: 1.5 } }, tube, null));
    // the core near white, the glow beside it pink: red, no green
    expect(px(n, 160, 90).every((v) => v > 200) || (px(n, 160, 90)[0] > 240 && px(n, 160, 90)[1] > 150)).toBe(true);
    const g = px(n, 160, 100);
    expect(g[0]).toBeGreaterThan(40); expect(g[1]).toBeLessThan(g[0] / 3);
  }, 60_000);
});
