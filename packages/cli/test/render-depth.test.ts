// The camera's depth of field drawn by Chrome: a layer away from the focus is blurred once, over
// its finished picture, whatever it is made of (a group, a layer with effects); a layer at the
// focus stays sharp. Contributors without Chrome skip these (CHROME_PATH points to one).

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const W = 320, H = 180;
const rect = (x: number, extra: Record<string, unknown> = {}) => ({ type: 'shape.rect', transform: { position: [x, 90] }, props: { size: [60, 60], fill: '#FFFFFF' }, ...extra });
/** two white squares at a depth: as two layers, in a group, or each with an effect that changes nothing */
function scene(how: 'layers' | 'group' | 'effects', depth: number, camera = true) {
  const at = { transform: { position: [0, 0], depth } };
  const layers: Record<string, unknown> = how === 'group'
    ? { a: rect(110), b: rect(210), g: { type: 'group', ...at, children: ['a', 'b'] } }
    : how === 'effects'
      ? { a: rect(110, { transform: { position: [110, 90], depth }, effects: [{ id: 'c', type: 'fx.color', props: {} }] }), b: rect(210, { transform: { position: [210, 90], depth }, effects: [{ id: 'c', type: 'fx.color', props: {} }] }) }
      : { a: rect(110, { transform: { position: [110, 90], depth } }), b: rect(210, { transform: { position: [210, 90], depth } }) };
  return {
    schema: 'tramme/1', meta: { title: 'depth' }, tokens: {}, assets: {}, root: 'main',
    compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 1, background: '#000000', motionBlur: { samples: 1, shutter: 0 },
      ...(camera ? { camera: { blur: 16, focus: 0 } } : {}), layers, order: how === 'group' ? ['g'] : ['a', 'b'] } },
  };
}

describe.skipIf(!CHROME)('the camera depth of field', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });

  const shot = async (d: unknown, opts: Record<string, unknown> = {}) => {
    await page.call('open', d, { raster: 'cpu', ...opts });
    const r = await page.call('still', 0.5);
    expect(r.errors).toEqual([]);
    return page.pixels(r.url, W, H);
  };
  const apart = (a: Buffer, b: Buffer) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };

  it('blurs a group and a layer with effects as much as a plain layer', async () => {
    const plain = await shot(scene('layers', 1000)), group = await shot(scene('group', 1000)), fx = await shot(scene('effects', 1000));
    // blurred: the centre of a square (now 30 px wide, at 135) lit, its edge soft
    const edge = plain[(90 * W + 120) * 3];
    expect(edge).toBeGreaterThan(20);
    expect(edge).toBeLessThan(200);
    expect(apart(plain, group)).toBeLessThan(0.5);
    expect(apart(plain, fx)).toBeLessThan(0.5);
  }, 60_000);

  it('leaves a layer at the focus sharp to the pixel', async () => {
    expect(apart(await shot(scene('group', 0)), await shot(scene('group', 0, false)))).toBe(0);
  }, 60_000);

  it('blurs the same on the graphics card, where the canvas has no filter', async () => {
    expect(apart(await shot(scene('group', 1000)), await shot(scene('group', 1000), { canvasFilters: false }))).toBeLessThan(0.5);
  }, 60_000);
});
