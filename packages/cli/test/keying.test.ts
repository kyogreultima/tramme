// Mattes and keys (plan H13): choke, feather, light wrap, luma, difference and colour keys, gradient and depth
// masks, drawn in Chrome. Contributors without Chrome skip it.

import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;
const W = 320, H = 180;

const film = (layers: Record<string, Record<string, unknown>>, order = Object.keys(layers)) => ({
  schema: 'tramme/1', meta: { title: 'keying' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 2, background: '#000000', order, layers } },
});
const rect = (x: number, y: number, w: number, h: number, fill: string, extra: Record<string, unknown> = {}) => ({ type: 'shape.rect', transform: { position: [x, y] }, props: { size: [w, h], fill }, ...extra });
const fx = (type: string, props: Record<string, unknown>) => ({ effects: [{ id: 'e', type, props }] });

describe.skipIf(!CHROME)('keying', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await units!.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const still = async (doc: unknown, t = 0.5) => {
    await page.call('open', doc, { raster: 'gpu' });
    const r = await page.call('still', t);
    expect(r.errors).toEqual([]);
    return sharp(Buffer.from((r.url as string).split(',')[1], 'base64')).removeAlpha().raw().toBuffer();
  };
  const px = (b: Buffer, x: number, y = 90) => [b[(y * W + x) * 3], b[(y * W + x) * 3 + 1], b[(y * W + x) * 3 + 2]];

  it('chokes or spreads a matte, softens it, and steadies one that flickers', async () => {
    // a white square from 110 to 210
    const sq = (props: Record<string, unknown>) => film({ s: rect(160, 90, 100, 100, '#FFFFFF', fx('fx.matteChoke', props)) });
    const choked = await still(sq({ choke: 10 })), spread = await still(sq({ choke: -10 }));
    expect(px(choked, 115)[0]).toBeLessThan(10); expect(px(choked, 125)[0]).toBeGreaterThan(245);
    expect(px(spread, 105)[0]).toBeGreaterThan(245); expect(px(spread, 95)[0]).toBeLessThan(10);
    const soft = await still(sq({ feather: 10 }));
    expect(px(soft, 110)[0]).toBeGreaterThan(60); expect(px(soft, 110)[0]).toBeLessThan(200);
    // a square that dims on every other frame: steadied, it holds nearer its usual strength on the dim ones
    const flicker = { type: 'shape.rect', transform: { position: [160, 90] }, props: { size: [100, 100], fill: { $k: [{ t: 0 / 30, v: '#FFFFFF', hold: true }, { t: 1 / 30, v: '#FFFFFF33', hold: true }, { t: 2 / 30, v: '#FFFFFF', hold: true }, { t: 3 / 30, v: '#FFFFFF33', hold: true }, { t: 4 / 30, v: '#FFFFFF', hold: true }, { t: 5 / 30, v: '#FFFFFF33', hold: true }] } } };
    const gone = await still(film({ s: { ...flicker, ...fx('fx.matteChoke', { smooth: 1 }) } }), 5 / 30);
    const bare = await still(film({ s: flicker }), 5 / 30);
    expect(Math.abs(px(bare, 160)[0] - 51)).toBeLessThan(4);
    expect(px(gone, 160)[0]).toBeGreaterThan(51 + 60);
  }, 60_000);

  it('feathers an edge inward without growing past it', async () => {
    const f = await still(film({ s: rect(160, 90, 100, 100, '#FFFFFF', fx('fx.edgeFeather', { feather: 20 })) }));
    expect(px(f, 105)[0]).toBeLessThan(4);
    expect(px(f, 112)[0]).toBeLessThan(px(f, 130)[0]);
    expect(px(f, 160)[0]).toBeGreaterThan(245);
  }, 60_000);

  it('wraps the light behind onto the edge of the layer', async () => {
    const doc = (wrap: boolean) => film({ bg: rect(160, 90, W, H, '#FFFFFF'), s: rect(160, 90, 100, 100, '#000000', wrap ? fx('fx.lightWrap', { width: 12, strength: 1 }) : {}) });
    const w = await still(doc(true)), plain = await still(doc(false));
    expect(px(plain, 113)[0]).toBe(0);
    expect(px(w, 113)[0]).toBeGreaterThan(30);
    expect(px(w, 160)[0]).toBeLessThan(5);
  }, 60_000);

  it('keys by brightness, by difference with a clean plate, and by several colours', async () => {
    const pair = { dark: rect(80, 90, 160, H, '#101010'), light: rect(240, 90, 160, H, '#F0F0F0') };
    const luma = await still(film({ bg: rect(160, 90, W, H, '#FF0000'), g: { type: 'group', children: ['dark', 'light'], ...fx('fx.keyLuma', { keep: 'keepBright' }) }, ...pair }, ['bg', 'g']));
    expect(px(luma, 80)).toEqual([255, 0, 0]);
    expect(px(luma, 240)[1]).toBeGreaterThan(230);
    // the shot: the plate with a blue square on it; the plate alone, hidden
    const plate = { type: 'gen.checker', transform: { position: [160, 90] }, props: { size: [W, H], square: 20, colorA: '#404040', colorB: '#A0A0A0' } };
    const diff = await still(film({
      bg: rect(160, 90, W, H, '#FF0000'),
      p: { ...plate, visible: false },
      shot: { type: 'group', children: ['p2', 'sq'], ...fx('fx.keyDifference', { source: 'p' }) },
      p2: plate, sq: rect(160, 90, 60, 60, '#2050FF'),
    }, ['bg', 'p', 'shot']));
    expect(px(diff, 40)).toEqual([255, 0, 0]);
    expect(px(diff, 160)[2]).toBeGreaterThan(240);
    const three = { a: rect(53, 90, 107, H, '#00B140'), b: rect(160, 90, 107, H, '#2050FF'), c: rect(267, 90, 107, H, '#E0C020') };
    const multi = await still(film({ bg: rect(160, 90, W, H, '#FF0000'), g: { type: 'group', children: ['a', 'b', 'c'], ...fx('fx.colorKeyMulti', { color1: '#00B140', color2: '#2050FF' }) }, ...three }, ['bg', 'g']));
    expect(px(multi, 53)).toEqual([255, 0, 0]); expect(px(multi, 160)).toEqual([255, 0, 0]);
    expect(px(multi, 267)[1]).toBeGreaterThan(150);
  }, 60_000);

  it('fades a layer along a gradient, and keeps a band of depth', async () => {
    const g = await still(film({ s: rect(160, 90, W, H, '#FFFFFF', fx('fx.gradientMask', { from: [0, 0.5], to: [1, 0.5] })) }));
    expect(px(g, 2)[0]).toBeGreaterThan(245); expect(px(g, 317)[0]).toBeLessThan(10);
    expect(px(g, 160)[0]).toBeGreaterThan(80); expect(px(g, 160)[0]).toBeLessThan(180);
    const r = await still(film({ s: rect(160, 90, W, H, '#FFFFFF', fx('fx.gradientMask', { kind: 'radial', from: [0.5, 0.5], to: [0.5, 1] })) }));
    expect(px(r, 160)[0]).toBeGreaterThan(245); expect(px(r, 160, 2)[0]).toBeLessThan(20); expect(px(r, 70)[0]).toBeLessThan(20);
    // a depth map: near on the left, far on the right; keeping the near half
    const depth = { type: 'gen.gradient', visible: false, transform: { position: [160, 90] }, props: { size: [W, H], colorA: '#FFFFFF', colorB: '#000000' } };
    const d = await still(film({ m: depth, s: rect(160, 90, W, H, '#FFFFFF', fx('fx.depthMask', { source: 'm', near: 1, far: 0.5, softness: 0.02 })) }));
    expect(px(d, 40)[0]).toBeGreaterThan(245); expect(px(d, 280)[0]).toBeLessThan(5);
  }, 60_000);
});
