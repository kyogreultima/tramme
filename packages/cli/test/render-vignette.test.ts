// The finishing vignette (plan B21): by default (documents made before) it darkens the background
// colour only; over the picture it darkens the whole frame, a full-frame video included, and that is
// what one added from the menu does. Contributors without Chrome skip the pixels (CHROME_PATH points to one).

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { builtinRegistry } from '@tramme/nodes';
import { finishOf } from '@tramme/render';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

describe('the vignette\'s reach', () => {
  it('stays on the background in documents made before, and covers the picture once added from the menu', () => {
    const fx = builtinRegistry().effect('look.vignette');
    expect(fx.props.over.default).toBe('background');
    expect(fx.added).toEqual({ over: 'picture' });
    const of = (props: Record<string, unknown>) => finishOf([{ id: 'v', type: 'look.vignette', props } as never], 0).fx;
    expect(of({ amount: 0.5 })).toMatchObject({ vignette: 0.5 });
    expect(of({ amount: 0.5, over: 'background' }).vignetteAll ?? 0).toBe(0);
    expect(of({ amount: 0.5, over: 'picture' })).toMatchObject({ vignette: 0, vignetteAll: 0.5 });
  });
});

const W = 320, H = 180;
const doc = (over: string | undefined, footage: boolean) => ({
  schema: 'tramme/1', meta: { title: 'vignette' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 1, background: '#808080', motionBlur: { samples: 1, shutter: 0 },
    effects: [{ id: 'v', type: 'look.vignette', props: { amount: 1, ...(over ? { over } : {}) } }],
    // a full-frame picture, as a video would be
    layers: footage ? { shot: { type: 'shape.rect', transform: { position: [160, 90] }, props: { size: [W, H], fill: '#E0E0E0' } } } : {},
    order: footage ? ['shot'] : [] } },
});

describe.skipIf(!CHROME)('the vignette drawn', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const corners = async (d: unknown) => {
    await page.call('open', d, { raster: 'cpu' });
    const r = await page.call('still', 0.5);
    expect(r.errors).toEqual([]);
    const px = await page.pixels(r.url, W, H);
    return { corner: px[(4 * W + 4) * 3], middle: px[(90 * W + 160) * 3] };
  };

  it('darkens only the background colour by default: a full-frame picture stays as it is', async () => {
    expect(await corners(doc(undefined, true))).toEqual({ corner: 0xE0, middle: 0xE0 });
    const plate = await corners(doc(undefined, false));
    expect(plate.corner).toBeLessThan(plate.middle - 40);
  }, 60_000);

  it('darkens the whole picture over it, the middle untouched', async () => {
    const all = await corners(doc('picture', true));
    expect(all.middle).toBe(0xE0);
    expect(all.corner).toBeLessThan(0xE0 - 60);
    // the same edge on the background alone as the background vignette gives
    const plate = await corners(doc('picture', false)), before = await corners(doc(undefined, false));
    expect(Math.abs(plate.corner - before.corner)).toBeLessThanOrEqual(2);
  }, 60_000);
});
