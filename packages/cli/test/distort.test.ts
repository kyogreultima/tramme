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

  /** where a vertical line is on a row (the middle of its lit pixels), or -1 */
  const colOf = (b: Buffer, y: number, x0 = 0, x1 = W) => { let s = 0, n = 0; for (let x = x0; x < x1; x++) if (at(b, x, y) > 128) { s += x; n++; } return n ? s / n : -1; };

  it('bows straight lines out in a barrel, and a correction takes the bow back out', async () => {
    const line = { l: rect(40, 90, 2, H) };
    const plain = await still(film(null, line));
    const barrel = await still(film({ type: 'fx.lens', props: { amount: 0.6 } }, line));
    // the line left of the middle: nearer the middle at the top than at its own middle row
    expect(colOf(barrel, 90, 0, 160) - colOf(barrel, 12, 0, 160)).toBeLessThan(-3);
    expect(Math.abs(colOf(plain, 12, 0, 160) - colOf(plain, 90, 0, 160))).toBeLessThan(0.5);
    // the bow undone: the barrel's picture as a layer, corrected by the same amount
    const doc = film({ type: 'fx.lens', props: { amount: 0.4 } }, line) as any;
    doc.compositions.main.layers.a.effects.push({ id: 'f', type: 'fx.lens', props: { amount: 0.4, mode: 'correct' } });
    const back = await still(doc);
    expect(Math.abs(colOf(back, 30, 0, 160) - colOf(back, 90, 0, 160))).toBeLessThan(1.5);
  }, 60_000);

  it('repeats the layer in tiles of its size, mirrored if asked', async () => {
    const square = { s: rect(40, 45, 30, 30) };
    const t = await still(film({ type: 'fx.tile', props: { size: 0.5 } }, square));
    // tiles of 160 by 90: the same picture one tile across and one down
    let same = 0, n = 0;
    for (let y = 0; y < 90; y += 3) for (let x = 0; x < 160; x += 3) { n++; if (Math.abs(at(t, x, y) - at(t, x + 160, y)) < 8 && Math.abs(at(t, x, y) - at(t, x, y + 90)) < 8) same++; }
    expect(same / n).toBeGreaterThan(0.97);
    expect(lit(t, 0, 0, 160, 90)).toBeGreaterThan(30);
    const m = await still(film({ type: 'fx.tile', props: { size: 0.5, mirror: true } }, square));
    // the next tile across, flipped: its square at the right of it
    expect(colOf(m, 22, 160, 320) - 160).toBeGreaterThan(colOf(m, 22, 0, 160) + 40);
  }, 60_000);

  it('wraps a line round the middle (polar), magnifies the middle (fisheye), folds a wedge round (kaleidoscope)', async () => {
    const band = { l: rect(160, 45, W, 4) };
    const p = await still(film({ type: 'fx.polar', props: { mode: 'toPolar' } }, band));
    // a quarter of the way down the box: a ring a quarter of the way out from the middle (90 px is the half height)
    for (const [dx, dy] of [[0, -22], [22, 0], [0, 22], [-22, 0]]) expect(lit(p, 160 + dx - 2, 90 + dy - 2, 160 + dx + 3, 90 + dy + 3)).toBeGreaterThan(0);
    expect(at(p, 160, 90)).toBeLessThan(40);
    const dot = { d: rect(160, 90, 16, 16) };
    expect(lit(await still(film({ type: 'fx.fisheye', props: { amount: 0.8 } }, dot)), 100, 30, 220, 150)).toBeGreaterThan(lit(await still(film(null, dot)), 100, 30, 220, 150) * 1.5);
    const k = await still(film({ type: 'fx.kaleidoscope', props: { segments: 6 } }, { r: rect(220, 90, 40, 6) }));
    // the bar to the right of the middle, folded to six places round it
    let arms = 0; for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; if (at(k, Math.round(160 + 60 * Math.cos(a)), Math.round(90 + 60 * Math.sin(a))) > 128) arms++; }
    expect(arms).toBe(6);
  }, 60_000);
});
