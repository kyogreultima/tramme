// Every effect looks the same at any render size (plan B20): a frame drawn at half size is close to
// the full frame scaled down (mean difference under 2 of 255), for the built-in effects and those of
// the packs. Sizes in an effect are the composition's pixels (uScale), never the drawn picture's.
// Contributors without Chrome skip these (CHROME_PATH points to one).

import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { builtinRegistry } from '@tramme/nodes';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const W = 640, H = 360;
const ROOT = path.resolve(import.meta.dirname, '../../..');
const PACKS = ['print', 'handmade'];

const lin = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const enc = (c: number) => Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055));
/** the full frame at half size, each 2 × 2 pixels averaged in linear light, as light adds up (and an eye far enough sees a print) */
function halve(px: Buffer) {
  const out = Buffer.alloc((W / 2) * (H / 2) * 3);
  for (let y = 0; y < H / 2; y++) for (let x = 0; x < W / 2; x++) for (let c = 0; c < 3; c++) {
    let s = 0;
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) s += lin(px[((2 * y + dy) * W + 2 * x + dx) * 3 + c]);
    out[(y * (W / 2) + x) * 3 + c] = enc(s / 4);
  }
  return out;
}

/** a picture with edges, flats, gradients and small detail: what an effect's sizes would show */
/** effects whose defaults change nothing (or read nothing) here: values that show their sizes */
const SHOWN: Record<string, Record<string, unknown>> = {
  'look.bloom': { amount: 0.8, threshold: 0.5 },
  'look.whip': { amount: 30, angle: 20 },
  'fx.grade': { texture: 0.6, clarity: 0.6, dehaze: 0.3, exposure: 0.3 },
  'fx.key': { color: '#10B981', choke: 2 },
  'fx.secondary': { color: '#F59E0B', exposure: 1, refine: 4 },
  'fx.displace': { source: 'map', amount: 40 },
  'fx.parallax': { source: 'map', amount: 1 },
  'fx.depthBlur': { source: 'map', amount: 12 },
  'fx.matte': { source: 'map' },
  'fx.smooth': { strength: 1, radius: 10 },
  'fx.pin': { tl: [60, 40], tr: [600, 20], br: [620, 340], bl: [30, 330] },
  'fx.color': { contrast: 1.4, saturation: 1.5 },
};

function doc(effect: { type: string; stage: string }, plugins: string[]) {
  const fx = [{ id: 'e', type: effect.type, props: SHOWN[effect.type] ?? {} }];
  return {
    schema: 'tramme/1', meta: { title: 'scale' }, tokens: {}, root: 'main',
    assets: Object.fromEntries(plugins.map((p) => [p, { type: 'module', src: `plugins/${p}.js` }])), plugins,
    compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 1, background: '#1E2A38', motionBlur: { samples: 1, shutter: 0 },
      ...(effect.stage === 'finish' ? { effects: fx } : {}),
      layers: {
        all: { type: 'group', children: ['sky', 'sun', 'bar', 'dots', 'word'], ...(effect.stage === 'finish' ? {} : { effects: fx }) },
        sky: { type: 'shape.rect', transform: { position: [320, 120] }, props: { size: [560, 200], fill: { type: 'linear', from: [-280, 0], to: [280, 0], stops: [[0, '#F59E0B'], [1, '#6366F1']] } } },
        sun: { type: 'shape.ellipse', transform: { position: [200, 200] }, props: { size: [160, 160], fill: '#F5F0E8' } },
        bar: { type: 'shape.rect', transform: { position: [460, 260], rotation: 12 }, props: { size: [260, 40], fill: '#10B981' } },
        dots: { type: 'shape.rect', transform: { position: [480, 110] }, props: { size: [120, 120], fill: '#0F172A', radius: 12 } },
        // a map the effects that read another layer read (displacement, depth, matte): not drawn itself
        map: { type: 'shape.ellipse', visible: false, transform: { position: [320, 180] }, props: { size: [420, 300], fill: { type: 'radial', center: [0, 0], radius: 210, stops: [[0, '#FFFFFF'], [1, '#000000']] } } },
        word: { type: 'text', transform: { position: [320, 320] }, props: { text: 'Tramme', size: 56, color: '#FFFFFF', align: 'center' } },
      },
      order: ['map', 'all'] } },
  };
}

const packs = await Promise.all(PACKS.map(async (p) => ((await import(path.join(ROOT, 'plugins', `${p}.js`))).effects as { type: string; stage: string }[]).map((e) => ({ e, packs: [p] })))).then((l) => l.flat());

describe.skipIf(!CHROME)('an effect at any render size', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });

  const shot = async (d: unknown, scale: number) => {
    await page.call('open', d, { raster: 'cpu', scale });
    const r = await page.call('still', 0.5);
    return { errors: r.errors as string[], png: Buffer.from((r.url as string).split(',')[1], 'base64') };
  };
  /** mean absolute difference, per channel of 255, between the half frame and the full frame scaled down */
  const gap = async (d: unknown) => {
    const full = await shot(d, 1), half = await shot(d, 0.5);
    const a = halve(await sharp(full.png).removeAlpha().raw().toBuffer());
    const b = await sharp(half.png).removeAlpha().resize(W / 2, H / 2, { fit: 'fill' }).raw().toBuffer();
    let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
    return { gap: s / a.length, errors: [...full.errors, ...half.errors] };
  };

  it('the picture itself: the base the effects are measured against', async () => {
    expect((await gap(doc({ type: 'look.exposure', stage: 'finish' }, []))).gap).toBeLessThan(2);
  }, 60_000);

  const builtins = builtinRegistry().listEffects().map((e) => ({ e, packs: [] as string[] }));
  for (const { e, packs: p } of [...builtins, ...packs]) {
    it(`${e.type} looks the same at half size`, async () => {
      const r = await gap(doc(e, p));
      // B20_LOG=file: each effect's difference, for a look at the margins
      if (process.env.B20_LOG) fs.appendFileSync(process.env.B20_LOG, `${e.type} ${r.gap.toFixed(2)} ${r.errors.join(' | ')}\n`);
      expect(r.gap).toBeLessThan(2);
    }, 60_000);
  }
});
