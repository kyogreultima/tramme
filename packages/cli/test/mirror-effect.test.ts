// The mirror and the kaleidoscope (plan F14.5), drawn in Chrome on the graphics card and by the Canvas2D fallback:
// a half reflected is symmetrical about the layer's middle, a kaleidoscope repeats itself every segment.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import type { TrammeDoc } from '@tramme/core';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;
const W = 320, H = 180;
// a picture that is nothing like symmetrical: a red left, a blue right, a yellow dot off centre, a green band at the top
const picture = `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="160" height="180" fill="#d03030"/><rect x="160" width="160" height="180" fill="#3050d0"/><rect width="320" height="30" fill="#30a050"/><circle cx="90" cy="110" r="28" fill="#f0d020"/><path d="M200 150 L300 60 L310 170 Z" fill="#ffffff"/><g stroke="#111111" stroke-width="6">${Array.from({ length: 12 }, (_, i) => `<line x1="${i * 30 - 60}" y1="0" x2="${i * 30 + 60}" y2="180"/>`).join('')}</g><circle cx="160" cy="90" r="12" fill="#ff00ff"/></svg>`)}`;
const film = (props: Record<string, unknown>): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 'Mirror' }, root: 'main', assets: { pic: { type: 'image', src: picture } }, tokens: {},
  compositions: { main: { name: 'Main', width: W, height: H, fps: 30, duration: 1, background: '#000000', order: ['p'], layers: { p: { type: 'image', transform: { position: [W / 2, H / 2] }, props: { image: 'pic', size: [W, H], fit: 'fill' }, effects: [{ id: 'm', type: 'fx.mirror', props }] } } } },
} as unknown as TrammeDoc);

describe.skipIf(!CHROME)('the mirror, drawn', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await units!.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const draw = async (props: Record<string, unknown>, raster: 'gpu' | 'cpu') => {
    await page.call('open', film(props), { raster });
    const r = await page.call('still', 0.5);
    expect(r.errors).toEqual([]);
    return sharp(Buffer.from((r.url as string).split(',')[1], 'base64')).removeAlpha().raw().toBuffer();
  };
  const at = (px: Buffer, x: number, y: number) => { const i = (Math.round(y) * W + Math.round(x)) * 3; return [px[i], px[i + 1], px[i + 2]]; };
  const far = (a: number[], b: number[]) => Math.max(...a.map((v, k) => Math.abs(v - b[k])));

  for (const raster of ['gpu', 'cpu'] as const) {
    it(`reflects a half about the layer's middle (${raster})`, async () => {
      const left = await draw({ mode: 'left' }, raster), top = await draw({ mode: 'top' }, raster);
      if (process.env.TRAMME_LOOK) await sharp(left, { raw: { width: W, height: H, channels: 3 } }).png().toFile(`/tmp/mir-${raster}.png`);
      let worst = 0, worstTop = 0;
      for (let y = 4; y < H - 4; y += 7) for (let x = 4; x < W / 2 - 4; x += 9) worst = Math.max(worst, far(at(left, x, y), at(left, W - 1 - x, y)));
      for (let y = 4; y < H / 2 - 4; y += 7) for (let x = 4; x < W - 4; x += 9) worstTop = Math.max(worstTop, far(at(top, x, y), at(top, x, H - 1 - y)));
      expect(worst).toBeLessThan(40);
      expect(worstTop).toBeLessThan(40);
      // the kept half is the picture's own: red on the left, so red on the right too
      expect(at(left, 280, 120)[0]).toBeGreaterThan(150);
    }, 60_000);

    it(`repeats a kaleidoscope's segment all the way round (${raster})`, async () => {
      const k = await draw({ mode: 'kaleidoscope', segments: 6, angle: 0 }, raster);
      if (process.env.TRAMME_LOOK) await sharp(k, { raw: { width: W, height: H, channels: 3 } }).png().toFile(`/tmp/kal-${raster}.png`);
      const seg = (2 * Math.PI) / 6;
      let off = 0, n = 0, flat = true;
      for (const r of [20, 45, 70]) for (let a = 0.1; a < 6.2; a += 0.37) {
        const p = at(k, W / 2 + r * Math.cos(a), H / 2 + r * Math.sin(a)), q = at(k, W / 2 + r * Math.cos(a + seg), H / 2 + r * Math.sin(a + seg));
        n++; if (far(p, q) > 48) off++;
        if (far(p, at(k, W / 2, H / 2)) > 30) flat = false;
      }
      expect(flat).toBe(false);
      // a sample may fall on a line's edge on one side and just off it on the other: nine in ten match
      expect(off / n).toBeLessThan(0.1);
    }, 60_000);
  }
});
