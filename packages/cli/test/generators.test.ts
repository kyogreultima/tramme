// Generators (plan H10): gradients, noise, patterns and natural textures as layers, drawn in Chrome.
// Contributors without Chrome skip it.

import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;
const W = 320, H = 180;

/** a black frame and layers drawn in this order (the first at the bottom), each a full-frame generator unless it says otherwise */
const film = (layers: Record<string, Record<string, unknown>>) => ({
  schema: 'tramme/1', meta: { title: 'generators' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 4, background: '#000000', order: Object.keys(layers), layers } },
});
const gen = (type: string, props: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ({ type, transform: { position: [W / 2, H / 2] }, props: { size: [W, H], ...props }, ...extra });

describe.skipIf(!CHROME)('generators', () => {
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
  const near = (a: number[], b: number[], d = 12) => a.every((v, i) => Math.abs(v - b[i]) <= d);

  it('blends a gradient straight across, round, around a point, and as a mesh of four colours', async () => {
    const ab = { colorA: '#000000', colorB: '#FFFFFF' };
    const lin = await still(film({ g: gen('gen.gradient', { kind: 'linear', ...ab }) }));
    expect(px(lin, 2, 90)[0]).toBeLessThan(20);
    expect(px(lin, 317, 90)[0]).toBeGreaterThan(235);
    expect(px(lin, 160, 90)[0]).toBeGreaterThan(90); expect(px(lin, 160, 90)[0]).toBeLessThan(165);
    // turned a quarter: dark at the top, light at the bottom
    const down = await still(film({ g: gen('gen.gradient', { kind: 'linear', angle: 90, ...ab }) }));
    expect(px(down, 160, 1)[0]).toBeLessThan(px(down, 160, 178)[0] - 150);
    const rad = await still(film({ g: gen('gen.gradient', { kind: 'radial', ...ab, center: [0.25, 0.5] }) }));
    expect(px(rad, 80, 90)[0]).toBeLessThan(10);
    expect(px(rad, 300, 90)[0]).toBeGreaterThan(px(rad, 120, 90)[0] + 60);
    // conic: the same distance from the centre, different angles, different colours
    const con = await still(film({ g: gen('gen.gradient', { kind: 'conic', ...ab }) }));
    expect(Math.abs(px(con, 220, 90)[0] - px(con, 100, 90)[0])).toBeGreaterThan(100);
    const mesh = await still(film({ g: gen('gen.gradient', { kind: 'mesh', colorA: '#FF0000', colorB: '#00FF00', colorC: '#0000FF', colorD: '#FFFF00', speed: 0 }) }), 0);
    expect(px(mesh, 40, 20)[0]).toBeGreaterThan(px(mesh, 40, 20)[1] + 60);
    expect(px(mesh, 280, 160)[1]).toBeGreaterThan(150);
    expect(px(mesh, 40, 160)[2]).toBeGreaterThan(px(mesh, 40, 160)[0] + 60);
  }, 60_000);

  it('draws noise of each kind that evolves with time, and stretches it', async () => {
    for (const kind of ['perlin', 'simplex', 'cells', 'fractal']) {
      const a = await still(film({ n: gen('gen.noise', { kind, scale: 40 }) }), 0.5), b = await still(film({ n: gen('gen.noise', { kind, scale: 40, evolution: 1 }) }), 1.4);
      let lo = 255, hi = 0, differs = 0;
      for (let y = 4; y < H; y += 8) for (let x = 4; x < W; x += 8) { const v = px(a, x, y)[0]; lo = Math.min(lo, v); hi = Math.max(hi, v); differs += Math.abs(v - px(b, x, y)[0]) > 10 ? 1 : 0; }
      expect(hi - lo, kind).toBeGreaterThan(100);
      expect(differs, kind).toBeGreaterThan(50);
    }
    // stretched across: changes slowly along a row, fast down a column
    const s = await still(film({ n: gen('gen.noise', { scale: 20, stretch: [8, 1] }) }));
    let across = 0, down = 0;
    for (let i = 0; i < 40; i++) { across += Math.abs(px(s, 100 + i, 90)[0] - px(s, 101 + i, 90)[0]); down += Math.abs(px(s, 160, 60 + i)[0] - px(s, 160, 61 + i)[0]); }
    expect(down).toBeGreaterThan(across * 2);
  }, 120_000);

  it('repeats stripes, dots, a grid and a checker at their step', async () => {
    const st = await still(film({ s: gen('gen.stripes', { colorA: '#000000', colorB: '#FFFFFF', width: 40, ratio: 0.5, angle: 0 }) }));
    // across, a band every 40 px: the same 40 px further on, the other colour 20 px on
    expect(Math.abs(px(st, 170, 90)[0] - px(st, 210, 90)[0])).toBeLessThan(8);
    expect(Math.abs(px(st, 170, 90)[0] - px(st, 190, 90)[0])).toBeGreaterThan(240);
    const d = await still(film({ d: gen('gen.dots', { colorA: '#000000', colorB: '#FFFFFF', spacing: 40, radius: 8, stagger: false }) }));
    // a dot at the frame's middle (the pattern is laid from it), none halfway between
    expect(px(d, 160, 90)[0]).toBeGreaterThan(240); expect(px(d, 200, 90)[0]).toBeGreaterThan(240);
    expect(px(d, 180, 90)[0]).toBeLessThan(10); expect(px(d, 160, 110)[0]).toBeLessThan(10);
    const g = await still(film({ g: gen('gen.grid', { colorA: '#000000', colorB: '#FFFFFF', spacing: 60, thickness: 2 }) }));
    let lit = 0; for (let x = 100; x < 220; x++) lit += px(g, x, 75)[0] > 128 ? 1 : 0;
    expect(lit).toBeGreaterThan(0); expect(lit).toBeLessThan(10);
    const c = await still(film({ c: gen('gen.checker', { colorA: '#000000', colorB: '#FFFFFF', square: 40 }) }));
    expect(Math.abs(px(c, 150, 70)[0] - px(c, 190, 70)[0])).toBeGreaterThan(240);
    expect(Math.abs(px(c, 150, 70)[0] - px(c, 150, 110)[0])).toBeGreaterThan(240);
    expect(Math.abs(px(c, 150, 70)[0] - px(c, 190, 110)[0])).toBeLessThan(8);
  }, 60_000);

  it('rolls waves, and serves as the matte of another layer', async () => {
    const w0 = await still(film({ w: gen('gen.waves', { colorA: '#000000', colorB: '#FFFFFF', count: 3 }) }), 0), w1 = await still(film({ w: gen('gen.waves', { colorA: '#000000', colorB: '#FFFFFF', count: 3 }) }), 1);
    let lit = 0, differs = 0; for (let y = 0; y < H; y += 2) { lit += px(w0, 100, y)[0] > 128 ? 1 : 0; differs += Math.abs(px(w0, 100, y)[0] - px(w1, 100, y)[0]) > 128 ? 1 : 0; }
    expect(lit).toBeGreaterThan(15); expect(lit).toBeLessThan(75);
    expect(differs).toBeGreaterThan(3);
    // a red plate shown only through the checker's light squares
    const m = await still(film({
      c: gen('gen.checker', { colorA: '#000000', colorB: '#FFFFFF', square: 40 }, { visible: false }),
      red: { type: 'shape.rect', transform: { position: [W / 2, H / 2] }, props: { size: [W, H], fill: '#FF0000' }, effects: [{ id: 'm', type: 'fx.matte', props: { source: 'c', mode: 'luma' } }] },
    }));
    const a = px(m, 150, 70), b = px(m, 190, 70);
    expect(near(a[0] > b[0] ? a : b, [255, 0, 0])).toBe(true);
    expect(near(a[0] > b[0] ? b : a, [0, 0, 0])).toBe(true);
  }, 60_000);

  /** how many sample points of a frame differ between two stills, and the spread of the red channel in the first */
  const change = (a: Buffer, b: Buffer) => {
    let differs = 0, lo = 255, hi = 0;
    for (let y = 4; y < H; y += 8) for (let x = 4; x < W; x += 8) { const v = px(a, x, y); lo = Math.min(lo, v[0] + v[1] + v[2]); hi = Math.max(hi, v[0] + v[1] + v[2]); differs += Math.abs(v[0] + v[1] + v[2] - (px(b, x, y)[0] + px(b, x, y)[1] + px(b, x, y)[2])) > 24 ? 1 : 0; }
    return { differs, spread: hi - lo };
  };

  it('draws a sunburst, clouds, stars, water, fire, electricity and plasma that move', async () => {
    for (const [type, props] of [['gen.rays', { speed: 0.2 }], ['gen.clouds', {}], ['gen.stars', { drift: [40, 0], twinkle: 1 }], ['gen.water', {}], ['gen.fire', {}], ['gen.electric', {}], ['gen.plasma', {}]] as const) {
      const a = await still(film({ g: gen(type, props) }), 0.5), b = await still(film({ g: gen(type, props) }), 1.3);
      const c = change(a, b);
      expect(c.spread, type).toBeGreaterThan(type === 'gen.stars' ? 200 : 120);
      expect(c.differs, type).toBeGreaterThan(type === 'gen.stars' || type === 'gen.electric' ? 2 : 30);
    }
    // the sunburst alternates its two colours around the centre
    const r = await still(film({ g: gen('gen.rays', { colorA: '#000000', colorB: '#FFFFFF', count: 4, speed: 0 }) }), 0);
    let flips = 0, last = -1;
    for (let k = 0; k < 64; k++) { const a = k / 64 * Math.PI * 2, v = px(r, Math.round(160 + 60 * Math.cos(a)), Math.round(90 + 60 * Math.sin(a)))[0] > 128 ? 1 : 0; if (last >= 0 && v !== last) flips++; last = v; }
    expect(flips).toBeGreaterThanOrEqual(7);
    // fire: hot at the bottom, nothing at the top
    const f = await still(film({ g: gen('gen.fire', { height: 0.5 }) }));
    let bottom = 0, top = 0; for (let x = 20; x < W; x += 20) { bottom += px(f, x, 172)[0]; top += px(f, x, 6)[0]; }
    expect(bottom).toBeGreaterThan(top + 15 * 60);
    expect(top).toBe(0);
  }, 120_000);

  it('serves as the displacement map of another layer', async () => {
    const stripes = { type: 'shape.rect', transform: { position: [W / 2, H / 2] }, props: { size: [W, H], fill: '#000000' } };
    const bar = (fx: boolean) => ({ type: 'shape.rect', transform: { position: [W / 2, H / 2] }, props: { size: [W, 10], fill: '#FFFFFF' }, ...(fx ? { effects: [{ id: 'd', type: 'fx.displace', props: { source: 'n', amount: 40 } }] } : {}) });
    const plain = await still(film({ bg: stripes, n: gen('gen.noise', { scale: 30, contrast: 2 }, { visible: false }), b: bar(false) }));
    const bent = await still(film({ bg: stripes, n: gen('gen.noise', { scale: 30, contrast: 2 }, { visible: false }), b: bar(true) }));
    let moved = 0; for (let x = 0; x < W; x += 4) for (let y = 60; y < 120; y++) moved += (px(plain, x, y)[0] > 128) !== (px(bent, x, y)[0] > 128) ? 1 : 0;
    expect(moved).toBeGreaterThan(40);
  }, 60_000);
});
