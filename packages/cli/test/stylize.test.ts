// Stylisation (plan H6): pixelate, posterize, threshold, gradient map, dither and the rest, drawn in Chrome.
// Contributors without Chrome skip it.

import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;
const W = 320, H = 180;

/** a grey ramp, black at the left to white at the right, carrying the effect */
const film = (effect: Record<string, unknown> | null, layer?: Record<string, unknown>) => ({
  schema: 'tramme/1', meta: { title: 'stylize' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 1, background: '#000000', order: ['a'], layers: {
    a: { ...(layer ?? { type: 'shape.rect', transform: { position: [160, 90] }, props: { size: [W, H], fill: { type: 'linear', from: [-160, 0], to: [160, 0], stops: [[0, '#000000'], [1, '#FFFFFF']] } } }), ...(effect ? { effects: [{ id: 'e', ...effect }] } : {}) },
  } } },
});

describe.skipIf(!CHROME)('stylisation', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await units!.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const still = async (doc: unknown, scale = 1) => {
    await page.call('open', doc, { raster: 'gpu', scale });
    const r = await page.call('still', 0.5);
    expect(r.errors).toEqual([]);
    return sharp(Buffer.from((r.url as string).split(',')[1], 'base64')).removeAlpha().raw().toBuffer();
  };
  const at = (b: Buffer, x: number, y: number, ch = 0) => b[(y * W + x) * 3 + ch];
  const row = (b: Buffer, y: number) => Array.from({ length: W }, (_, x) => at(b, x, y));
  /** the values of a row, each put to the nearest of `levels` within a step (half floats round 85 to 84) */
  const near = (r: number[], levels: number[]) => [...new Set(r.map((v) => levels.find((l) => Math.abs(l - v) <= 1) ?? v))].sort((a, b) => a - b);

  it('pixelates in square cells of its size, one colour each; in hexagons and triangles too', async () => {
    const sq = await still(film({ type: 'fx.pixelate', props: { size: 16 } }));
    const r = row(sq, 40);
    // one value across a cell, another across the next
    expect(new Set(r.slice(33, 47)).size).toBe(1);
    expect(r[40]).not.toBe(r[56]);
    expect(new Set([at(sq, 40, 33), at(sq, 40, 46), at(sq, 46, 40)]).size).toBe(1);
    for (const shape of ['hexagon', 'triangle']) {
      const b = await still(film({ type: 'fx.pixelate', props: { size: 16, shape } }));
      // flat cells: few steps along a row, where the ramp changes at almost every pixel
      const r2 = row(b, 40);
      expect(r2.filter((v, x) => x > 0 && Math.abs(v - r2[x - 1]) > 1).length).toBeLessThan(50);
    }
  }, 60_000);

  it('posterizes to its number of levels, and thresholds to two colours at its level', async () => {
    const p = await still(film({ type: 'fx.posterize', props: { levels: 4 } }));
    expect(near(row(p, 90), [0, 85, 170, 255])).toEqual([0, 85, 170, 255]);
    const t = await still(film({ type: 'fx.threshold', props: { level: 0.5, dark: '#000000', light: '#FF0000' } }));
    expect([at(t, 100, 90), at(t, 220, 90), at(t, 220, 90, 1)]).toEqual([0, 255, 0]);
  }, 60_000);

  it('maps the light along its colours: the first at black, the last at white, the middle one halfway', async () => {
    const g = await still(film({ type: 'fx.gradientMap', props: { count: 3, color1: '#0000FF', color2: '#00FF00', color3: '#FF0000' } }));
    const px = (x: number) => [at(g, x, 90), at(g, x, 90, 1), at(g, x, 90, 2)];
    expect(px(0)[2]).toBeGreaterThan(240);
    expect(px(319)[0]).toBeGreaterThan(240);
    // the ramp's middle (a luma near half) on the second colour
    expect(px(160)[1]).toBeGreaterThan(200);
  }, 60_000);

  it('dithers a mid grey to about half black and half white dots, in its two colours too', async () => {
    const d = await still(film({ type: 'fx.dither', props: { palette: 'mono', size: 1 } }));
    // only the two levels; around the middle, about half of each
    expect(near(row(d, 90), [0, 255])).toEqual([0, 255]);
    let white = 0; for (let y = 80; y < 96; y++) for (let x = 152; x < 168; x++) white += at(d, x, y) > 128 ? 1 : 0;
    expect(Math.abs(white - 128)).toBeLessThan(24);
    for (const method of ['bayer', 'blueNoise']) {
      const two = await still(film({ type: 'fx.dither', props: { method, palette: 'twoColours', dark: '#0000FF', light: '#FFFF00', size: 2 } }));
      expect(new Set(row(two, 90).map((_, x) => `${at(two, x, 90) > 128 ? 255 : 0},${at(two, x, 90, 2) > 128 ? 255 : 0}`))).toEqual(new Set(['0,255', '255,0']));
      expect(row(two, 90).every((v, x) => v <= 1 || v >= 254) && row(two, 90).every((_, x) => at(two, x, 90, 2) <= 1 || at(two, x, 90, 2) >= 254)).toBe(true);
    }
  }, 60_000);

  /** the mean light of a box of a picture `w` wide, in linear light, as an eye far enough sees a print */
  const light = (b: Buffer, w: number, x0: number, y0: number, x1: number, y1: number) => {
    let sum = 0, n = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const v = b[(y * w + x) * 3] / 255; sum += v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; n++; }
    return sum / n;
  };

  it('prints a halftone with the same ink at half size as at full size, dots in the dark and paper in the light', async () => {
    for (const mode of ['dots', 'lines', 'cmyk']) {
      const fx = { type: 'fx.halftone', props: { cell: 10, mode, paper: '#FFFFFF', ink: '#000000' } };
      const full = await still(film(fx)), half = await still(film(fx), 0.5);
      // over the ramp's middle third, the same light within a few percent
      expect(Math.abs(light(full, W, 107, 40, 213, 140) - light(half, W / 2, 53, 20, 107, 70))).toBeLessThan(0.02);
      // ink and paper side by side in the shadows, paper alone at the white end
      const dark = row(full, 90).slice(120, 170);
      expect(Math.min(...dark)).toBeLessThan(30); expect(Math.max(...dark)).toBeGreaterThan(200);
      expect(Math.min(...row(full, 90).slice(314))).toBeGreaterThan(245);
    }
  }, 120_000);

  it('crosshatches more densely where it is darker, and leaves the white paper', async () => {
    const h = await still(film({ type: 'fx.crosshatch', props: { spacing: 6, width: 1.5, paper: '#FFFFFF', ink: '#000000' } }));
    const ink = (x0: number) => { let n = 0; for (let y = 60; y < 120; y++) for (let x = x0; x < x0 + 40; x++) n += at(h, x, y) < 128 ? 1 : 0; return n; };
    expect(ink(20)).toBeGreaterThan(ink(120) * 1.25);
    expect(ink(120)).toBeGreaterThan(ink(220));
    expect(ink(280)).toBe(0);
  }, 60_000);

  it('draws characters you can read: the densest one where it is white, nothing where it is black', async () => {
    const white = { type: 'shape.rect', transform: { position: [160, 90] }, props: { size: [W, H], fill: '#FFFFFF' } };
    const a = await still(film({ type: 'fx.ascii', props: { size: 16, colour: 'ink', ink: '#FFFFFF', background: '#000000' } }, white));
    // a character's cell is 12 × 16, its points 2 × 2: the "@" read at each point's middle
    const AT = [14, 17, 23, 21, 23, 16, 14];
    for (let gy = 0; gy < 7; gy++) for (let gx = 0; gx < 5; gx++) expect(at(a, 24 + gx * 2 + 1, 32 + gy * 2 + 1) > 128 ? 1 : 0).toBe((AT[gy] >> (4 - gx)) & 1);
    const black = await still(film({ type: 'fx.ascii', props: { size: 16, colour: 'ink', ink: '#FFFFFF', background: '#000000' } }, { ...white, props: { size: [W, H], fill: '#000000' } }));
    expect(Math.max(...row(black, 37))).toBe(0);
  }, 60_000);

  it('makes a comic of flat colours with inked outlines', async () => {
    const box = { type: 'group', children: ['g', 'b'] };
    const doc = film({ type: 'fx.comic', props: { levels: 3, dots: 0 } }, box) as { compositions: { main: { layers: Record<string, unknown> } } };
    doc.compositions.main.layers.g = { type: 'shape.rect', transform: { position: [160, 90] }, props: { size: [W, H], fill: '#C8C8C8' } };
    doc.compositions.main.layers.b = { type: 'shape.rect', transform: { position: [160, 90] }, props: { size: [100, 60], fill: '#707070' } };
    const c = await still(doc);
    // the greys put to the nearest of three levels; the edge at x 210 inked
    expect(at(c, 40, 40)).toBe(255);
    expect(Math.abs(at(c, 160, 90) - 128)).toBeLessThan(2);
    expect(at(c, 210, 90)).toBeLessThan(40);
  }, 60_000);

  /** a dark grey frame and a light grey box from x 100 to 220, y 50 to 130, as one layer carrying the effect */
  const boxed = (effect: Record<string, unknown>) => {
    const doc = film(effect, { type: 'group', children: ['g', 'b'] }) as { compositions: { main: { layers: Record<string, unknown> } } };
    doc.compositions.main.layers.g = { type: 'shape.rect', transform: { position: [160, 90] }, props: { size: [W, H], fill: '#404040' } };
    doc.compositions.main.layers.b = { type: 'shape.rect', transform: { position: [160, 90] }, props: { size: [120, 80], fill: '#B0B0B0' } };
    return doc;
  };

  it('paints in strokes that keep flats flat and edges sharp (Kuwahara), oil and watercolour on top', async () => {
    const k = await still(boxed({ type: 'fx.kuwahara', props: { radius: 8 } }));
    expect([at(k, 160, 90), at(k, 30, 30)]).toEqual([0xB0, 0x40]);
    // either side of the box's right edge, as it was
    expect([at(k, 218, 90), at(k, 222, 90)]).toEqual([0xB0, 0x40]);
    // oil: the flat keeps its colour within the bristles' relief; the edge lit or shaded
    const o = await still(boxed({ type: 'fx.oil', props: { radius: 6, relief: 1 } }));
    expect(Math.abs(at(o, 160, 90) - 0xB0)).toBeLessThan(20);
    expect(Math.abs(at(o, 220, 90) - at(k, 220, 90)) + Math.abs(at(o, 160, 51) - 0xB0)).toBeGreaterThan(10);
    // watercolour: a light wash in the flat, darker where the pigment pools at the edge
    const w = await still(boxed({ type: 'fx.watercolor', props: { bleed: 4, edges: 1, paper: 0 } }));
    expect(at(w, 160, 90)).toBeGreaterThan(0xB0);
    let pooled = 255; for (let x = 205; x < 235; x++) pooled = Math.min(pooled, at(w, x, 90));
    expect(pooled).toBeLessThan(0x40);
  }, 60_000);

  it('sketches in pencil: white paper on the flats, a dark line along the edge', async () => {
    const p = await still(boxed({ type: 'fx.pencil', props: { radius: 4, strength: 1 } }));
    expect([at(p, 160, 90), at(p, 30, 30)].every((v) => v >= 250)).toBe(true);
    let line = 255; for (let x = 215; x < 230; x++) line = Math.min(line, at(p, x, 90));
    expect(line).toBeLessThan(120);
    const c = await still(boxed({ type: 'fx.pencil', props: { radius: 4, mode: 'colour' } }));
    expect(at(c, 160, 90)).toBeGreaterThanOrEqual(250);
  }, 60_000);

  it('sets tiles of one colour in grout, pieces of glass in lead, and flat triangles', async () => {
    const m = await still(film({ type: 'fx.mosaic', props: { size: 16, grout: 2, jitter: 0, groutColor: '#000000' } }));
    // the tile from x 64 to 80 (the grid starts at the top left): one value inside, grout at its edges
    expect(new Set([at(m, 67, 40), at(m, 72, 40), at(m, 77, 44)]).size).toBe(1);
    expect(at(m, 72, 40)).toBeGreaterThan(40);
    expect([at(m, 64, 40), at(m, 72, 48)]).toEqual([0, 0]);
    const g = await still(film({ type: 'fx.stainedGlass', props: { size: 30, lead: 3, leadColor: '#000000', glow: 0 } }));
    const r = row(g, 90).slice(150, 320);
    // lead between the pieces, and few colours across them
    expect(r.filter((v) => v < 8).length).toBeGreaterThan(4);
    // runs of one colour (within a step) at least 4 pixels long: the pieces, a handful, holding most of the row
    const runs: number[] = []; let len = 1;
    for (let x = 1; x <= r.length; x++) { if (x < r.length && r[x] > 40 && Math.abs(r[x] - r[x - 1]) <= 1) len++; else { if (r[x - 1] > 40 && len >= 4) runs.push(len); len = 1; } }
    expect(runs.length).toBeGreaterThan(2); expect(runs.length).toBeLessThan(13);
    expect(runs.reduce((a, b) => a + b, 0)).toBeGreaterThan(0.6 * r.filter((v) => v > 40).length);
    const t = await still(film({ type: 'fx.lowPoly', props: { size: 32 } }));
    const tr = row(t, 90);
    expect(tr.filter((v, x) => x > 0 && Math.abs(v - tr[x - 1]) > 1).length).toBeLessThan(40);
  }, 60_000);
});
