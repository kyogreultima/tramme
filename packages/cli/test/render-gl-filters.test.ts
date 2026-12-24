// Blur, shadow and glow on the graphics card (plans B15, B25): the same picture as the canvas
// filters they replace (Chrome's, which Safari's canvas lacked) to more than 35 dB, and a glow whose
// intensity rises without steps. Contributors without Chrome skip these (CHROME_PATH points to one).

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME, launch } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const W = 320, H = 180;
const doc = (effects: unknown[], fill = '#FFFFFF') => ({
  schema: 'tramme/1', meta: { title: 'filters' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 1, background: '#000000', motionBlur: { samples: 1, shutter: 0 },
    layers: { sq: { type: 'shape.rect', transform: { position: [160, 90] }, props: { size: [60, 60], fill }, effects } }, order: ['sq'] } },
});
/** what the canvas filter it replaces drew: the same square on black, through `filter` */
const CASES: [string, unknown[], string][] = [
  ['blur 8', [{ id: 'e', type: 'fx.blur', props: { radius: 8 } }], 'blur(8px)'],
  ['blur 30', [{ id: 'e', type: 'fx.blur', props: { radius: 30 } }], 'blur(30px)'],
  ['shadow', [{ id: 'e', type: 'fx.shadow', props: { color: 'rgba(255,0,0,0.8)', blur: 10, offset: [12, 16] } }], 'drop-shadow(12px 16px 10px rgba(255,0,0,0.8))'],
  ...[1, 2, 3, 4].map((n): [string, unknown[], string] => [`glow ${n}`, [{ id: 'e', type: 'fx.glow', props: { color: '#22D3EE', radius: 12, strength: n } }], Array.from({ length: n }, () => 'drop-shadow(0 0 12px #22D3EE)').join(' ')]),
];

describe.skipIf(!CHROME)('blur, shadow and glow on the graphics card', () => {
  it('runs them through the canvas filter where it has one: much faster without a graphics card', async () => {
    await page.call('open', doc(CASES[3][1]), { raster: 'cpu' });
    const filtered = await page.pixels((await page.call('still', 0.5)).url, W, H);
    expect(psnr(filtered, await reference(CASES[3][2]))).toBeGreaterThan(60);
  }, 60_000);

  let page: AuditPage, canvasPage: Awaited<ReturnType<typeof launch>>;
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); canvasPage = await launch(); await canvasPage.page.goto('about:blank'); }, 120_000);
  afterAll(async () => { await page?.close(); await canvasPage?.browser.close(); });
  const shot = async (d: unknown) => {
    // as a canvas without filters draws them (Safari): on the graphics card
    await page.call('open', d, { raster: 'cpu', canvasFilters: false });
    const r = await page.call('still', 0.5);
    expect(r.errors).toEqual([]);
    return page.pixels(r.url, W, H);
  };
  const reference = async (filter: string) => {
    const url: string = await canvasPage.page.evaluate((f, w, h) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d')!; x.fillStyle = '#000'; x.fillRect(0, 0, w, h);
      x.filter = f; x.fillStyle = '#fff'; x.fillRect(w / 2 - 30, h / 2 - 30, 60, 60);
      return c.toDataURL('image/png');
    }, filter, W, H);
    return page.pixels(url, W, H);
  };
  const psnr = (a: Buffer, b: Buffer) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return s === 0 ? Infinity : 10 * Math.log10(255 ** 2 / (s / a.length)); };

  for (const [name, effects, filter] of CASES) {
    it(`draws ${name} as the canvas filter did`, async () => {
      expect(psnr(await shot(doc(effects)), await reference(filter))).toBeGreaterThan(35);
    }, 60_000);
  }

  it('raises a glow\'s light without steps from 0 to 4, none at 0', async () => {
    const lit = async (s: number) => { const px = await shot(doc([{ id: 'e', type: 'fx.glow', props: { color: '#FFFFFF', radius: 10, strength: s } }])); let sum = 0; for (const v of px) sum += v; return sum; };
    const none = await lit(0), base = (await shot(doc([]))).reduce((a, v) => a + v, 0);
    expect(none).toBe(base);
    let prev = none;
    for (let s = 0.25; s <= 4; s += 0.25) {
      const now = await lit(s);
      expect(now, `at ${s}`).toBeGreaterThan(prev);
      prev = now;
    }
  }, 120_000);
});
