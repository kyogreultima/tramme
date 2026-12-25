// Time (plan H11): echoes, a trail, a lower frame rate, a freeze frame, a time displacement and a slit-scan,
// drawn in Chrome from the layer at other moments. Contributors without Chrome skip it.

import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;
const W = 320, H = 180;

const film = (layers: Record<string, Record<string, unknown>>) => ({
  schema: 'tramme/1', meta: { title: 'time' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 4, background: '#000000', order: Object.keys(layers), layers } },
});
/** a white square 10 px wide crossing at 100 px a second, at x 60 at the start, with these effects */
const mover = (...effects: Record<string, unknown>[]) => ({
  type: 'shape.rect', transform: { position: { $k: [{ t: 0, v: [60, 90] }, { t: 3, v: [360, 90] }] } }, props: { size: [10, 10], fill: '#FFFFFF' },
  effects: effects.map((e, i) => ({ id: `e${i}`, ...e })),
});
/** a white frame fading in from nothing over the first second, with these effects */
const dawn = (...effects: Record<string, unknown>[]) => ({
  type: 'shape.rect', transform: { position: [W / 2, H / 2], opacity: { $k: [{ t: 0, v: 0 }, { t: 1, v: 1 }] } }, props: { size: [W, H], fill: '#FFFFFF' },
  effects: effects.map((e, i) => ({ id: `e${i}`, ...e })),
});

describe.skipIf(!CHROME)('time', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await units!.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const still = async (doc: unknown, t: number) => {
    await page.call('open', doc, { raster: 'gpu' });
    const r = await page.call('still', t);
    expect(r.errors).toEqual([]);
    return sharp(Buffer.from((r.url as string).split(',')[1], 'base64')).removeAlpha().raw().toBuffer();
  };
  const v = (b: Buffer, x: number, y = 90) => b[(y * W + x) * 3];

  it('lays fading copies of the layer from before, behind it, and from later when the gap is below 0', async () => {
    const e = await still(film({ a: mover({ type: 'fx.echo', props: { count: 3, gap: 0.2, decay: 0.5, mode: 'behind' } }) }), 1);
    expect(v(e, 160)).toBeGreaterThan(245);
    expect(Math.abs(v(e, 140) - 128)).toBeLessThan(20);
    expect(Math.abs(v(e, 120) - 64)).toBeLessThan(16);
    expect(Math.abs(v(e, 100) - 32)).toBeLessThan(12);
    expect(v(e, 80)).toBeLessThan(4);
    const later = await still(film({ a: mover({ type: 'fx.echo', props: { count: 1, gap: -0.2, decay: 0.5 } }) }), 1);
    expect(Math.abs(v(later, 180) - 128)).toBeLessThan(20);
    expect(v(later, 140)).toBeLessThan(4);
    // before the layer's start there is nothing to copy
    const early = await still(film({ a: mover({ type: 'fx.echo', props: { count: 3, gap: 0.2, decay: 0.5 } }) }), 0.1);
    expect(v(early, 50)).toBeLessThan(4);
  }, 60_000);

  it('smears a trail behind the layer, fading to its oldest end', async () => {
    const t = await still(film({ a: mover({ type: 'fx.trail', props: { length: 0.4, copies: 8, strength: 1 } }) }), 1);
    expect(v(t, 150)).toBeGreaterThan(v(t, 130));
    expect(v(t, 130)).toBeGreaterThan(20);
    expect(v(t, 110)).toBeLessThan(4);
  }, 60_000);

  it('moves at fewer images a second, and holds a frame from or until a moment', async () => {
    const p = await still(film({ a: mover({ type: 'fx.posterizeTime', props: { fps: 2 } }) }), 1.3);
    expect(v(p, 160)).toBeGreaterThan(245);
    expect(v(p, 190)).toBeLessThan(4);
    const from = await still(film({ a: mover({ type: 'fx.freeze', props: { at: 0.5, mode: 'holdAfter' } }) }), 1.5);
    expect(v(from, 110)).toBeGreaterThan(245); expect(v(from, 210)).toBeLessThan(4);
    const before = await still(film({ a: mover({ type: 'fx.freeze', props: { at: 0.5, mode: 'holdAfter' } }) }), 0.3);
    expect(v(before, 90)).toBeGreaterThan(245);
    const until = await still(film({ a: mover({ type: 'fx.freeze', props: { at: 0.5, mode: 'holdBefore' } }) }), 0.2);
    expect(v(until, 110)).toBeGreaterThan(245); expect(v(until, 80)).toBeLessThan(4);
    const after = await still(film({ a: mover({ type: 'fx.freeze', props: { at: 0.5, mode: 'holdBefore' } }) }), 1);
    expect(v(after, 160)).toBeGreaterThan(245);
  }, 60_000);

  it('shows now on one side and the past on the other (slit-scan), or where a map says (time displacement)', async () => {
    const s = await still(film({ a: dawn({ type: 'fx.slitScan', props: { direction: 'left', depth: 1 } }) }), 1);
    expect(v(s, 2)).toBeGreaterThan(235);
    expect(v(s, 317)).toBeLessThan(25);
    expect(v(s, 160)).toBeGreaterThan(90); expect(v(s, 160)).toBeLessThan(170);
    const top = await still(film({ a: dawn({ type: 'fx.slitScan', props: { direction: 'top', depth: 1 } }) }), 1);
    expect(v(top, 160, 2)).toBeGreaterThan(v(top, 160, 177) + 180);
    // a hidden gradient, dark on the right: now on the right, the past on the left
    const map = { type: 'gen.gradient', visible: false, transform: { position: [W / 2, H / 2] }, props: { size: [W, H], kind: 'linear', colorA: '#FFFFFF', colorB: '#000000' } };
    const d = await still(film({ m: map, a: dawn({ type: 'fx.timeDisplace', props: { source: 'm', depth: 1 } }) }), 1);
    expect(v(d, 317)).toBeGreaterThan(235);
    expect(v(d, 2)).toBeLessThan(25);
  }, 60_000);
});
