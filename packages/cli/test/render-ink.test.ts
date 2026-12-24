// What a layer draws past its points is kept when it has effects (plan B11 to B13): an arc's top,
// a thick stroke. Contributors without Chrome skip these (CHROME_PATH points to one).

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const W = 320, H = 180;
export function inked(layer: Record<string, unknown>) {
  return {
    schema: 'tramme/1', meta: { title: 'ink' }, tokens: {}, assets: {}, root: 'main',
    compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 2, background: '#000000', motionBlur: { samples: 1, shutter: 0 },
      layers: { it: { transform: { position: [160, 120] }, ...layer } }, order: ['it'] } },
  };
}
const SHADOW = [{ id: 's', type: 'fx.shadow', props: { color: 'rgba(0,0,0,0.01)', blur: 4, offset: [0, 0] } }];

describe.skipIf(!CHROME)('the ink of a layer with effects', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const grey = async (d: unknown, pts: [number, number][], t = 0.5) => {
    await page.call('open', d, { raster: 'cpu' });
    const r = await page.call('still', t);
    expect(r.errors).toEqual([]);
    const px = await page.pixels(r.url, W, H);
    return pts.map(([x, y]) => px[(y * W + x) * 3]);
  };

  it('keeps the top of an arc', async () => {
    // from (-100, 0) to (100, 0), its top 100 px above: (160, 20) on the frame
    const arc = { type: 'shape.path', props: { path: { v: [[-100, 0], [100, 0]], o: [[0, -133], [0, 0]], i: [[0, 0], [0, -133]], closed: false }, fill: null, stroke: '#FFFFFF', strokeWidth: 8 } };
    const [plain] = await grey(inked(arc), [[160, 21]]);
    const [shadowed] = await grey(inked({ ...arc, effects: SHADOW }), [[160, 21]]);
    expect(plain).toBeGreaterThan(200);
    expect(shadowed).toBeGreaterThan(200);
  }, 60_000);

  it('keeps a stroke of 160 px, its corners included', async () => {
    // a 60 × 40 box at (160, 90): its stroke reaches 80 px past each side, √2 times that at the corners
    const box = { type: 'shape.rect', transform: { position: [160, 90] }, props: { size: [60, 40], fill: null, stroke: '#FFFFFF', strokeWidth: 160 } };
    const pts: [number, number][] = [[160, 2], [55, 90], [265, 90], [55, 3]];
    expect(await grey(inked(box), pts)).toEqual([255, 255, 255, 255]);
    expect(await grey(inked({ ...box, effects: SHADOW }), pts)).toEqual([255, 255, 255, 255]);
  }, 60_000);

  it('keeps every particle under a glow', async () => {
    const spray = { type: 'particles', transform: { position: [160, 150] }, props: { rate: 120, speed: 500, spread: 120, size: 6, seed: 4, fadeOut: 0, fadeIn: 0 } };
    const lit = async (d: unknown) => {
      await page.call('open', d, { raster: 'cpu' });
      const r = await page.call('still', 1.5);
      expect(r.errors).toEqual([]);
      const px = await page.pixels(r.url, W, H);
      let n = 0;
      for (let i = 0; i < px.length; i += 3) if (px[i] > 128) n++;
      return n;
    };
    const plain = await lit(inked(spray)), glowing = await lit(inked({ ...spray, effects: [{ id: 'g', type: 'fx.glow', props: { color: '#FFFFFF', radius: 2, strength: 1 } }] }));
    expect(plain).toBeGreaterThan(200);
    expect(glowing).toBeGreaterThanOrEqual(plain);
  }, 60_000);
});
