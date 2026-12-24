// A large layer turned in perspective or pinned on four corners is drawn whole (plan B8): drawn flat
// at its own size, not in a canvas of the frame's size that cut what reached past it.
// Contributors without Chrome skip these (CHROME_PATH points to one).

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_PERSPECTIVE, tiltPoint, type Vec2 } from '@tramme/core';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const W = 640, H = 360;
function scene(layer: Record<string, unknown>) {
  return {
    schema: 'tramme/1', meta: { title: 'warp' }, tokens: {}, assets: {}, root: 'main',
    compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 1, background: '#000000', motionBlur: { samples: 1, shutter: 0 },
      layers: { big: { type: 'shape.rect', ...layer } }, order: ['big'] } },
  };
}
/** where a point of a turned layer lands, as the renderer places it */
const tilted = (_size: Vec2, transform: { position: Vec2; rotationX?: number; rotationY?: number }) => (p: Vec2) => {
  const t = { position: transform.position, anchor: [0, 0] as Vec2, scale: [1, 1] as Vec2, rotation: 0, opacity: 1, depth: 0, rotationX: transform.rotationX ?? 0, rotationY: transform.rotationY ?? 0 };
  return tiltPoint(p, t as never, [1, 0, 0, 1, 0, 0], DEFAULT_PERSPECTIVE);
};
/** points just inside each corner of a quad (a tenth of the way to its middle) */
const inside = (q: Vec2[]) => {
  const c = q.reduce((a, p) => [a[0] + p[0] / 4, a[1] + p[1] / 4], [0, 0]);
  return q.map((p) => [Math.round(p[0] + (c[0] - p[0]) * 0.1), Math.round(p[1] + (c[1] - p[1]) * 0.1)] as Vec2);
};

describe.skipIf(!CHROME)('a large warped layer', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });

  const grey = async (d: unknown, points: Vec2[]) => {
    await page.call('open', d, { raster: 'cpu' });
    const r = await page.call('still', 0.5);
    expect(r.errors).toEqual([]);
    const px = await page.pixels(r.url, W, H);
    return points.map(([x, y]) => px[(y * W + x) * 3]);
  };
  const corners = (w: number, h: number): Vec2[] => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
  const seen = (q: (Vec2 | null)[]) => inside(q as Vec2[]).filter(([x, y]) => x >= 0 && y >= 0 && x < W && y < H);

  it('pins a picture larger than the frame onto a screen, whole', async () => {
    const pin = { tl: [200, 100], tr: [440, 110], br: [430, 260], bl: [210, 250] };
    const d = scene({ transform: { position: [320, 180] }, props: { size: [1600, 900], fill: '#FFFFFF' }, effects: [{ id: 'p', type: 'fx.pin', props: pin }] });
    expect(await grey(d, inside([pin.tl, pin.tr, pin.br, pin.bl] as Vec2[]))).toEqual([255, 255, 255, 255]);
  }, 60_000);

  it('turns a wide band 60° around its vertical axis, whole', async () => {
    const tr = { position: [320, 180] as Vec2, rotationY: 60 };
    const q = corners(2000, 100).map(tilted([2000, 100], tr));
    const pts = seen(q);
    expect(pts.length).toBeGreaterThan(0);
    for (const g of await grey(scene({ transform: tr, props: { size: [2000, 100], fill: '#FFFFFF' } }), pts)) expect(g).toBeGreaterThan(200);
  }, 60_000);

  it('lays a floor of 3000 × 2000 at 75°, whole', async () => {
    const tr = { position: [320, 300] as Vec2, rotationX: 75 };
    // its far edge lands at y = 168, from x = −443 to 1083: just under it, across the whole frame
    expect(tilted([3000, 2000], tr)([-1500, -1000])![1]).toBeCloseTo(168, 0);
    for (const g of await grey(scene({ transform: tr, props: { size: [3000, 2000], fill: '#FFFFFF' } }), [[5, 178], [320, 178], [635, 178], [320, 340]])) expect(g).toBeGreaterThan(200);
  }, 60_000);

  it('draws a layer of 20 000 px without failing', async () => {
    const [g] = await grey(scene({ transform: { position: [320, 180], rotationX: 3 }, props: { size: [20000, 20000], fill: '#FFFFFF' } }), [[320, 180]]);
    expect(g).toBe(255);
  }, 60_000);
});
