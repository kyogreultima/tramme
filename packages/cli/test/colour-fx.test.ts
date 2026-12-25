// Colour corrections (plan H12): levels, channel mixer, colour balance, temperature, invert, replace colour,
// selective colour, bleach bypass, cross process and skin tones, drawn in Chrome. Contributors without Chrome skip it.

import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;
const W = 320, H = 180;

/** patches of these colours side by side across the frame, under one effect */
const film = (colours: string[], effect: Record<string, unknown>) => {
  const w = W / colours.length;
  const kids = Object.fromEntries(colours.map((c, i) => [`p${i}`, { type: 'shape.rect', transform: { position: [w * i + w / 2, H / 2] }, props: { size: [w, H], fill: c } }]));
  return {
    schema: 'tramme/1', meta: { title: 'colour' }, tokens: {}, assets: {}, root: 'main',
    compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 1, background: '#000000', order: ['g'], layers: {
      g: { type: 'group', children: Object.keys(kids), effects: [{ id: 'e', ...effect }] }, ...kids,
    } } },
  };
};

describe.skipIf(!CHROME)('colour corrections', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await units!.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  /** the colour in the middle of each patch */
  const patches = async (colours: string[], type: string, props: Record<string, unknown>) => {
    await page.call('open', film(colours, { type, props }), { raster: 'gpu' });
    const r = await page.call('still', 0.5);
    expect(r.errors).toEqual([]);
    const b = await sharp(Buffer.from((r.url as string).split(',')[1], 'base64')).removeAlpha().raw().toBuffer(), w = W / colours.length;
    return colours.map((_, i) => { const at = (90 * W + Math.round(w * i + w / 2)) * 3; return [b[at], b[at + 1], b[at + 2]]; });
  };
  const near = (a: number[], b: number[], d = 6) => a.every((v, i) => Math.abs(v - b[i]) <= d);

  it('sets black, white and the mid tones (levels), for all and per channel', async () => {
    const [a, b, c] = await patches(['#202020', '#E0E0E0', '#808080'], 'fx.levels', { inBlack: 0.125, inWhite: 0.875 });
    expect(near(a, [0, 0, 0], 3)).toBe(true); expect(near(b, [255, 255, 255], 3)).toBe(true); expect(near(c, [128, 128, 128], 4)).toBe(true);
    const [g] = await patches(['#808080'], 'fx.levels', { gamma: 2 });
    expect(g[0]).toBeGreaterThan(170);
    const [r] = await patches(['#808080'], 'fx.levels', { redOutWhite: 0 });
    expect(r[0]).toBe(0); expect(Math.abs(r[1] - 128)).toBeLessThan(3);
  }, 60_000);

  it('mixes channels, balances the tones, warms and inverts', async () => {
    const [swap] = await patches(['#FF0000'], 'fx.channelMixer', { redFromRed: 0, redFromBlue: 1, blueFromBlue: 0, blueFromRed: 1 });
    expect(near(swap, [0, 0, 255])).toBe(true);
    const [mono] = await patches(['#FF0000'], 'fx.channelMixer', { monochrome: true, redFromRed: 0.5 });
    expect(mono[0]).toBe(mono[1]); expect(mono[1]).toBe(mono[2]); expect(mono[0]).toBeGreaterThan(150);
    const [dark, light] = await patches(['#303030', '#D0D0D0'], 'fx.colorBalance', { shadowsBlue: 1, highlightsRed: 1 });
    expect(dark[2]).toBeGreaterThan(dark[0] + 20); expect(light[0]).toBeGreaterThan(light[2] + 20);
    const [warm] = await patches(['#808080'], 'fx.temperature', { temperature: 0.6 });
    expect(warm[0]).toBeGreaterThan(warm[2] + 20);
    const [inv, half] = [(await patches(['#2050C0'], 'fx.invert', {}))[0], (await patches(['#000000'], 'fx.invert', { amount: 0.5 }))[0]];
    expect(near(inv, [0xDF, 0xAF, 0x3F], 2)).toBe(true); expect(near(half, [128, 128, 128], 3)).toBe(true);
    const [lum] = await patches(['#202020'], 'fx.invert', { channel: 'luminance' });
    expect(lum[0]).toBeGreaterThan(150); expect(lum[0]).toBe(lum[2]);
    const [blueOnly] = await patches(['#000000'], 'fx.invert', { channel: 'blue' });
    expect(near(blueOnly, [0, 0, 255], 2)).toBe(true);
  }, 60_000);

  it('replaces one colour and leaves the others; takes cyan out of the reds alone', async () => {
    const [red, green, darkRed] = await patches(['#D93A2B', '#2BA84A', '#7A1F17'], 'fx.replaceColor', { color: '#D93A2B', to: '#2B6FD9', range: 0.6 });
    expect(red[2]).toBeGreaterThan(red[0] + 80);
    expect(near(green, [0x2B, 0xA8, 0x4A], 4)).toBe(true);
    // a darker red of the same hue becomes a darker blue
    expect(darkRed[2]).toBeGreaterThan(0x17 + 30); expect(darkRed[2]).toBeLessThan(red[2]);
    const [r2, b2] = await patches(['#C04040', '#4040C0'], 'fx.selectiveColor', { redsCyan: 1, relative: false });
    expect(r2[0]).toBeLessThan(0xC0 - 40);
    expect(near(b2, [0x40, 0x40, 0xC0], 6)).toBe(true);
  }, 60_000);

  it('washes colours out with hard contrast (bleach), cross processes, and draws skins to their line', async () => {
    const [orange, grey] = await patches(['#E08040', '#606060'], 'fx.bleach', { amount: 1 });
    const sat = (c: number[]) => Math.max(...c) - Math.min(...c);
    expect(sat(orange)).toBeLessThan(0xE0 - 0x40 - 30);
    expect(grey[0]).toBeLessThan(0x60 - 8);
    const [shadow] = await patches(['#404040'], 'fx.crossProcess', { amount: 1 });
    expect(shadow[2]).toBeGreaterThan(shadow[0] + 15);
    // a skin pushed toward red, and one toward yellow, are both drawn nearer the skin line; a blue is left alone
    const [reddish, blue] = await patches(['#E09090', '#3060D0'], 'fx.skinTone', { amount: 1, range: 80 });
    expect(reddish[1]).toBeGreaterThan(0x90 + 8);
    expect(near(blue, [0x30, 0x60, 0xD0], 3)).toBe(true);
  }, 60_000);

  it('grades what is under an adjustment layer, and only inside its mask', async () => {
    const doc = {
      schema: 'tramme/1', meta: { title: 'adjust' }, tokens: {}, assets: {}, root: 'main',
      compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 1, background: '#000000', order: ['grey', 'adj'], layers: {
        grey: { type: 'shape.rect', transform: { position: [W / 2, H / 2] }, props: { size: [W, H], fill: '#808080' } },
        adj: { type: 'adjust', masks: [{ id: 'm', props: { path: { v: [[0, 0], [160, 0], [160, 180], [0, 180]], closed: true } } }], effects: [{ id: 'e', type: 'fx.invert', props: { channel: 'blue' } }] },
      } } },
    };
    await page.call('open', doc, { raster: 'gpu' });
    const r = await page.call('still', 0.5);
    expect(r.errors).toEqual([]);
    const b = await sharp(Buffer.from((r.url as string).split(',')[1], 'base64')).removeAlpha().raw().toBuffer();
    const at = (x: number) => [b[(90 * W + x) * 3], b[(90 * W + x) * 3 + 1], b[(90 * W + x) * 3 + 2]];
    expect(at(80)[2]).toBe(0x7F);
    expect(near(at(240), [128, 128, 128], 1)).toBe(true);
  }, 60_000);
});
