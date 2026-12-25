// Distortions (plan H8): waves, ripples, twirl, bulge, pinch and the rest, drawn in Chrome.
// Contributors without Chrome skip it.

import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;
const W = 320, H = 180;

/** a black frame and one layer (a group of the given shapes over a full-frame black box) carrying the effect */
const film = (effect: Record<string, unknown> | null, shapes: Record<string, Record<string, unknown>>) => ({
  schema: 'tramme/1', meta: { title: 'distort' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 2, background: '#000000', order: ['a'], layers: {
    a: { type: 'group', children: ['bg', ...Object.keys(shapes)], ...(effect ? { effects: [{ id: 'e', ...effect }] } : {}) },
    bg: { type: 'shape.rect', transform: { position: [160, 90] }, props: { size: [W, H], fill: '#000000' } },
    ...shapes,
  } } },
});
const rect = (x: number, y: number, w: number, h: number, fill = '#FFFFFF') => ({ type: 'shape.rect', transform: { position: [x, y] }, props: { size: [w, h], fill } });

describe.skipIf(!CHROME)('distortions', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await units!.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const still = async (doc: unknown, t = 0) => {
    await page.call('open', doc, { raster: 'gpu' });
    const r = await page.call('still', t);
    expect(r.errors).toEqual([]);
    return sharp(Buffer.from((r.url as string).split(',')[1], 'base64')).removeAlpha().raw().toBuffer();
  };
  const at = (b: Buffer, x: number, y: number) => b[(y * W + x) * 3];
  const lit = (b: Buffer, x0: number, y0: number, x1: number, y1: number) => { let n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) n += at(b, x, y) > 128 ? 1 : 0; return n; };

  it('moves a line by the amplitude at a wave\'s crest, and back at its trough', async () => {
    const line = { l: rect(160, 90, W, 2) };
    const w = await still(film({ type: 'fx.wave', props: { amplitude: 10, wavelength: 80, speed: 0, angle: 0 } }, line));
    // a quarter and three quarters of a wavelength across: ten pixels one way, then the other
    const rowOf = (x: number) => { for (let y = 0; y < H; y++) if (at(w, x, y) > 128) return y; return -1; };
    expect(Math.abs(Math.abs(rowOf(20) - 89.5) - 10)).toBeLessThan(2);
    expect(Math.abs((rowOf(20) - 89.5) + (rowOf(60) - 89.5))).toBeLessThan(2);
    expect(Math.abs(rowOf(40) - 89.5)).toBeLessThan(2);
  }, 60_000);

  it('twirls inside its radius only, and ripples in rings from its centre', async () => {
    const bar = { b: rect(160, 90, 8, H) };
    const plain = await still(film(null, bar));
    const t = await still(film({ type: 'fx.twirl', props: { angle: 90, radius: 0.5 } }, bar));
    // the box is the frame: a radius of 0.5 reaches 80 px; the bar bent near the middle, as it was beyond
    expect(lit(t, 150, 50, 170, 70)).toBeLessThan(lit(plain, 150, 50, 170, 70) * 0.8);
    expect(lit(t, 150, 0, 170, 8)).toBe(lit(plain, 150, 0, 170, 8));
    const r = await still(film({ type: 'fx.ripple', props: { amplitude: 6, wavelength: 30, speed: 0, radius: 0.5 } }, bar), 0);
    expect(lit(r, 140, 40, 180, 140)).not.toBe(lit(plain, 140, 40, 180, 140));
    expect(lit(r, 150, 0, 170, 6)).toBe(lit(plain, 150, 0, 170, 6));
  }, 60_000);

  it('magnifies a dot under a bulge, shrinks it under a dimple and a pinch', async () => {
    const dot = { d: rect(160, 90, 16, 16) };
    const plain = lit(await still(film(null, dot)), 100, 30, 220, 150);
    const big = lit(await still(film({ type: 'fx.bulge', props: { amount: 0.6, radius: 0.5 } }, dot)), 100, 30, 220, 150);
    const dimple = lit(await still(film({ type: 'fx.bulge', props: { amount: -0.8, radius: 0.5 } }, dot)), 100, 30, 220, 150);
    const pinched = lit(await still(film({ type: 'fx.pinch', props: { amount: 0.6, radius: 0.5 } }, dot)), 100, 30, 220, 150);
    expect(big).toBeGreaterThan(plain * 2);
    expect(dimple).toBeLessThan(plain * 0.8);
    expect(pinched).toBeLessThan(plain * 0.8);
  }, 60_000);
});
