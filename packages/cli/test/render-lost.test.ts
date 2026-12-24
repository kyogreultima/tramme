// The graphics card taken back (a computer asleep, a driver reset, too many contexts) and given back:
// the next frame is the same picture as before, in the compositor, the effects and a 3D node.
// Contributors without Chrome skip these (CHROME_PATH points to one).

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pictureDiff } from '@tramme/core';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const W = 320, H = 180;
function doc(layers: Record<string, unknown>, effects?: unknown[]) {
  return {
    schema: 'tramme/1', meta: { title: 'lost' }, tokens: {}, assets: {}, root: 'main',
    compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 3, background: '#203040', motionBlur: { samples: 1, shutter: 0 }, ...(effects ? { effects } : {}), layers, order: Object.keys(layers) } },
  };
}
const SCENES: Record<string, ReturnType<typeof doc>> = {
  'the compositor': doc({ a: { type: 'shape.rect', transform: { position: [160, 90] }, props: { size: [120, 80], fill: '#FF6040' } } }),
  'the effects': doc({ a: { type: 'shape.ellipse', transform: { position: [160, 90] }, props: { size: [90, 90], fill: '#40C0FF' }, effects: [{ id: 'b', type: 'fx.blur', props: { radius: 6 } }, { id: 'g', type: 'fx.glow', props: { strength: 2 } }] } }, [{ id: 'v', type: 'look.vignette', props: {} }]),
  'a 3D node': doc({ a: { type: 'solid.3d', transform: { position: [160, 90] }, props: { shape: 'box', size: [90, 90, 90], color: '#E0C040' } } }),
};

describe.skipIf(!CHROME)('the graphics card lost and given back', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });

  const frame = async (t: number) => {
    const r = await page.call('still', t), px = await page.pixels(r.url, W, H);
    return { errors: r.errors as string[], pixels: { data: new Uint8ClampedArray(W * H * 4).map((_, i) => (i % 4 === 3 ? 255 : px[(i >> 2) * 3 + (i % 4)])), width: W, height: H } };
  };

  it.each(Object.keys(SCENES))('%s draws the same picture after', async (name) => {
    await page.call('open', SCENES[name], { raster: 'gpu', isolate: true });
    const before = await frame(1);
    expect(before.errors).toEqual([]);
    expect(await page.call('lose', 50)).toBeGreaterThan(0);
    const after = await frame(1);
    expect(after.errors, name).toEqual([]);
    expect(pictureDiff(before.pixels, after.pixels).max, name).toBeLessThanOrEqual(2);
  }, 60_000);

  it('a change made while it was lost is drawn once it is back', async () => {
    const d = structuredClone(SCENES['the compositor']);
    await page.call('open', d, { raster: 'gpu', isolate: true });
    const before = await frame(1);
    await page.call('lose', -1);
    // during the loss: the frame fails, saying why, rather than showing an empty picture as if all were well
    await expect(page.call('still', 1, { restoreWait: 200 })).rejects.toThrow(/lost/);
    (d.compositions.main.layers.a as { props: { fill: string } }).props.fill = '#30FF60';
    await page.call('update', d).catch(() => {});
    await page.call('restore');
    const after = await frame(1);
    expect(after.errors).toEqual([]);
    expect(pictureDiff(before.pixels, after.pixels).max).toBeGreaterThan(100);
  }, 60_000);
});
