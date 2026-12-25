// The blurs (plan H2), drawn in Chrome: each does what it says on a picture made to show it.
// Contributors without Chrome skip it.

import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;
const W = 320, H = 180;

/** a black frame with the given layers, the last one carrying the effect */
function film(layers: Record<string, unknown>, effect: Record<string, unknown> | null) {
  const ids = Object.keys(layers), last = ids[ids.length - 1], held = new Set(ids.flatMap((k) => (layers[k] as any).children ?? []));
  if (effect) (layers[last] as any).effects = [{ id: 'e', ...effect }];
  return { schema: 'tramme/1', meta: { title: 'blur' }, tokens: {}, assets: {}, root: 'main', compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 1, background: '#000000', order: ids.filter((k) => !held.has(k)), layers } } };
}
const rect = (x: number, y: number, w: number, h: number, fill: string) => ({ type: 'shape.rect', transform: { position: [x, y] }, props: { size: [w, h], fill } });

describe.skipIf(!CHROME)('the blurs', () => {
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

  it('smears along its angle only (directional)', async () => {
    const b = await still(film({ dot: rect(160, 90, 20, 20, '#FFFFFF') }, { type: 'fx.blurDirectional', props: { angle: 0, length: 60 } }));
    // light reaches 25 px across, not 25 px up
    expect(at(b, 160 + 25, 90)).toBeGreaterThan(30);
    expect(at(b, 160, 90 - 25)).toBeLessThan(3);
  }, 60_000);

  it('keeps its band sharp and blurs the rest (tilt-shift)', async () => {
    // stripes the full height of the frame
    const layers: Record<string, unknown> = {};
    for (let x = 0; x < W; x += 16) layers[`s${x}`] = rect(x + 4, H / 2, 8, H, '#FFFFFF');
    const plain = await still(film({ ...structuredClone(layers), g: { type: 'group', children: Object.keys(layers) } }, null));
    const b = await still(film({ ...layers, g: { type: 'group', children: Object.keys(layers) } }, { type: 'fx.tiltShift', props: { position: 0.5, width: 0.2, fade: 0.1, radius: 8 } }));
    const contrast = (px: Buffer, y: number) => { let lo = 255, hi = 0; for (let x = 40; x < 280; x++) { lo = Math.min(lo, at(px, x, y)); hi = Math.max(hi, at(px, x, y)); } return hi - lo; };
    expect(contrast(b, 90)).toBeGreaterThan(contrast(plain, 90) - 10);
    expect(contrast(b, 8)).toBeLessThan(contrast(plain, 8) / 2);
  }, 60_000);

  it('smooths what is even and keeps an edge (surface)', async () => {
    // grey speckles on the left half, a hard edge to white in the middle
    const layers: Record<string, unknown> = { base: rect(80, 90, 160, 180, '#606060'), white: rect(240, 90, 160, 180, '#FFFFFF') };
    let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 60; i++) layers[`n${i}`] = rect(10 + rnd() * 140, 10 + rnd() * 160, 3, 3, rnd() > 0.5 ? '#6C6C6C' : '#545454');
    const g = { type: 'group', children: Object.keys(layers) };
    const plain = await still(film({ ...structuredClone(layers), g: structuredClone(g) }, null));
    const b = await still(film({ ...layers, g }, { type: 'fx.surfaceBlur', props: { radius: 6, threshold: 0.12 } }));
    const spread = (px: Buffer) => { let lo = 255, hi = 0; for (let y = 20; y < 160; y++) for (let x = 20; x < 140; x++) { lo = Math.min(lo, at(px, x, y)); hi = Math.max(hi, at(px, x, y)); } return hi - lo; };
    expect(spread(b)).toBeLessThan(spread(plain));
    // the edge from grey to white still within two pixels
    expect(at(b, 157, 90)).toBeLessThan(0x70);
    expect(at(b, 162, 90)).toBeGreaterThan(0xF0);
  }, 60_000);

  it('opens a point into the iris\'s shape (lens)', async () => {
    const b = await still(film({ dot: rect(160, 90, 2, 2, '#FFFFFF') }, { type: 'fx.bokeh', props: { radius: 20, blades: 0, highlights: 1 } }));
    // lit inside its radius, dark past it
    expect(at(b, 160 + 12, 90)).toBeGreaterThan(0);
    expect(at(b, 160 + 26, 90)).toBe(0);
  }, 60_000);

  it('a large blur, read at half the size, still spreads as a gaussian', async () => {
    const b = await still(film({ half: rect(80, 90, 160, 180, '#FFFFFF') }, { type: 'fx.blur', props: { radius: 30 } }));
    // across the edge at 160: half way at the edge, about 84 % one deviation inside, 16 % one outside
    expect(Math.abs(at(b, 160, 90) - 128)).toBeLessThan(14);
    expect(Math.abs(at(b, 130, 90) - 214)).toBeLessThan(18);
    expect(Math.abs(at(b, 190, 90) - 41)).toBeLessThan(18);
  }, 60_000);
});
