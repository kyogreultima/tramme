// Gradients mixed where the eye mixes them (plan B23): blue to yellow stays coloured in the middle in
// OKLCh, even in OKLab, and goes through grey in sRGB, the default kept for documents made before.
// Contributors without Chrome skip these (CHROME_PATH points to one).

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { toOklab } from '@tramme/core';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const W = 640, H = 90;
const doc = (from: string, to: string, space?: string) => ({
  schema: 'tramme/1', meta: { title: 'gradient' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 1, background: '#000000', motionBlur: { samples: 1, shutter: 0 },
    layers: { g: { type: 'shape.rect', transform: { position: [320, 45] }, props: { size: [W, H], fill: { type: 'linear', from: [-320, 0], to: [320, 0], stops: [[0, from], [1, to]], ...(space ? { space } : {}) } } } },
    order: ['g'] } },
});

describe.skipIf(!CHROME)('a gradient\'s colour space', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const row = async (d: unknown) => {
    await page.call('open', d, { raster: 'cpu' });
    const r = await page.call('still', 0.5);
    expect(r.errors).toEqual([]);
    const px = await page.pixels(r.url, W, H);
    // a column's colour, averaged over eight rows: the canvas's dither is a pattern over rows and columns
    return (x: number) => [0, 1, 2].map((c) => { let s = 0; for (let y = 40; y < 48; y++) s += px[(y * W + x) * 3 + c]; return s / 8; }) as [number, number, number];
  };
  const chroma = ([r, g, b]: [number, number, number]) => { const [, a, bb] = toOklab(r, g, b); return Math.hypot(a, bb); };

  it('keeps blue to yellow coloured in the middle in OKLCh, grey in sRGB', async () => {
    const srgb = await row(doc('#0000FF', '#FFFF00')), lch = await row(doc('#0000FF', '#FFFF00', 'oklch')), lab = await row(doc('#0000FF', '#FFFF00', 'oklab'));
    expect(chroma(srgb(320))).toBeLessThan(0.03);
    expect(chroma(lch(320))).toBeGreaterThan(0.12);
    // OKLab: the lightness rises evenly across, where sRGB's dips and jumps
    const L = (p: [number, number, number]) => toOklab(...p)[0];
    const steps = [80, 160, 240, 320, 400, 480, 560].map((x) => L(lab(x)));
    const diffs = steps.slice(1).map((v, i) => v - steps[i]);
    expect(Math.max(...diffs) - Math.min(...diffs)).toBeLessThan(0.02);
    // the ends are the stops
    expect(lch(0)[2]).toBeGreaterThan(240);
    expect(lch(W - 1)[0]).toBeGreaterThan(240);
  }, 60_000);

  it('stays free of bands in a subtle gradient, OKLab included: the canvas dithers its gradients', async () => {
    for (const space of [undefined, 'oklab']) {
      // eight levels over 640 pixels: bands of 80 without dithering
      const at = await row(doc('#101010', '#181818', space));
      let run = 1, longest = 1;
      for (let x = 1; x < W; x++) { run = at(x)[0] === at(x - 1)[0] ? run + 1 : 1; longest = Math.max(longest, run); }
      expect(longest).toBeLessThan(40);
    }
  }, 60_000);
});
