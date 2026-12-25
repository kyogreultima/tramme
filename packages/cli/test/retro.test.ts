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

  /** a picture with detail everywhere: bars of four greys and a white square */
  const busy = { type: 'group', children: ['g0', 'g1', 'g2', 'g3', 'sq'] };
  const busyDoc = (effect: Record<string, unknown> | null) => {
    const d = film(effect, busy) as { compositions: { main: { layers: Record<string, unknown> } } };
    ['#202020', '#606060', '#A0A0A0', '#E0E0E0'].forEach((fill, i) => { d.compositions.main.layers[`g${i}`] = { type: 'shape.rect', transform: { position: [40 + 80 * i, 90] }, props: { size: [80, H], fill } }; });
    d.compositions.main.layers.sq = { type: 'shape.rect', transform: { position: [160, 90] }, props: { size: [60, 60], fill: '#FF0000' } };
    return d;
  };
  const same = (a: Buffer, b: Buffer) => { let n = 0; for (let i = 0; i < a.length; i++) n += Math.abs(a[i] - b[i]) > 2 ? 1 : 0; return n === 0; };

  it('glitches in bursts only, the same picture at the same instant', async () => {
    const fx = { type: 'fx.glitch', props: { rate: 2, length: 0.25 } };
    let on = 0, off = 0;
    for (let i = 0; i < 40; i++) {
      const t = i * 0.1 + 0.03;
      const g = await still(busyDoc(fx), t), plain = await still(busyDoc(null), t);
      if (same(g, plain)) off++; else on++;
    }
    // about a burst of a quarter second in most half-second windows
    expect(on).toBeGreaterThan(4); expect(off).toBeGreaterThan(15);
    // a burst's frame drawn twice: the same
    let t = 0.03; for (let i = 0; i < 40; i++) { const t2 = i * 0.1 + 0.03; if (!same(await still(busyDoc(fx), t2), await still(busyDoc(null), t2))) { t = t2; break; } }
    expect(same(await still(busyDoc(fx), t), await still(busyDoc(fx), t))).toBe(true);
  }, 180_000);

  it('smears the tape to the right of what is bright (VHS)', async () => {
    const v = await still(film({ type: 'fx.vhs', props: { smear: 10, chroma: 0, jitter: 0, noise: 0 } }));
    // the bar from 150 to 170: light trailing after its right edge, none before its left one
    expect(px(v, 174, 60)[0]).toBeGreaterThan(30);
    expect(px(v, 146, 60)[0]).toBeLessThan(5);
  }, 60_000);

  it('makes an old TV grey and snowy, and Super 8 warm with dark edges', async () => {
    const red = { type: 'shape.rect', transform: { position: [160, 90] }, props: { size: [W, H], fill: '#C04040' } };
    const tv = await still(film({ type: 'fx.oldTv', props: { snow: 0, jump: 0, mono: 1, flicker: 0 } }, red));
    const [r, g, b] = px(tv, 160, 90);
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(3);
    const film8 = await still(film({ type: 'fx.film8', props: { scratches: 0, dust: 0, jitter: 0, edges: 1, warmth: 1 } }, white));
    expect(px(film8, 160, 90)[2]).toBeLessThan(px(film8, 160, 90)[0]);
    expect(px(film8, 2, 2)[0]).toBeLessThan(px(film8, 160, 90)[0] - 60);
  }, 60_000);

  it('drags the picture as it was along the movement (datamosh), the present coming back over time', async () => {
    // a still bar, the shot measured as moving 50 px a second to the right: from its start, the old bar is dragged right
    const m = await still(film({ type: 'fx.datamosh', props: { start: 0.5, motion: [50, 0], decay: 0, block: 8 } }), 1.5);
    let moved = 0, stay = 0; for (let y = 20; y < 160; y++) { moved += px(m, 210, y)[0] > 200 ? 1 : 0; stay += px(m, 155, y)[0] > 200 ? 1 : 0; }
    expect(moved).toBeGreaterThan(100); expect(stay).toBeLessThan(40);
    // the bar turning blue after the start: the picture dragged is still the red one from before
    const turning = { type: 'shape.rect', transform: { position: [160, 90] }, props: { size: [20, 180], fill: { $k: [{ t: 0, v: '#FF0000' }, { t: 0.6, v: '#FF0000' }, { t: 0.7, v: '#0000FF' }] } } };
    const r = await still(film({ type: 'fx.datamosh', props: { start: 0.5, motion: [0, 0], decay: 0 } }, turning), 1.5);
    expect(px(r, 160, 90)).toEqual([255, 0, 0]);
    const plain = await still(film(null, turning), 1.5);
    expect(px(plain, 160, 90)).toEqual([0, 0, 255]);
    // before its start, the picture as it is
    expect(px(await still(film({ type: 'fx.datamosh', props: { start: 1, motion: [50, 0] } }), 0.5), 160, 90)).toEqual([255, 255, 255]);
  }, 60_000);
});
