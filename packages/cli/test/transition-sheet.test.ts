// The 144 chosen transitions drawn in Chrome (plan G2.3): each at a quarter, a half and three quarters of its
// length, and exact at both ends: at its start the frame is the outgoing shot's, at its end the incoming one's,
// to the pixel, with two shots of different sizes and transparent parts (neither drawn twice under the
// transition), and the settings every transition has (plan G5.1: its curve, mirrored, reversed) keep both ends
// exact. TRAMME_LOOK=dir writes the sheet. Contributors without Chrome skip it.

import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { WIPE_PATTERNS } from '@tramme/nodes';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;
const W = 320, H = 180, IN = 1, D = 0.5;
const pack = CHROME ? await import('../../../plugins/transitions.js') : null;

/** a red shot and a blue one, neither filling the frame and both see-through, the blue one overlapping from 1 s */
function film(type: string | null, keep: 'both' | 'a' | 'b' = 'both', settings: Record<string, unknown> = {}) {
  const layers: Record<string, unknown> = {
    a: { type: 'shape.rect', in: 0, out: IN + D, transform: { position: [120, 75] }, props: { size: [200, 120], fill: '#E0302099' } },
    b: { type: 'shape.rect', in: IN, out: 3, transform: { position: [215, 100] }, props: { size: [140, 150], fill: '#2050E0B0' },
      effects: type ? [{ id: 't', type, props: { from: 'a', duration: D, ...settings } }] : [] },
  };
  const order = keep === 'both' ? ['a', 'b'] : [keep];
  return {
    schema: 'tramme/1', meta: { title: 'sheet' }, tokens: {}, root: 'main',
    assets: { glt: { type: 'module', src: 'plugins/transitions.js' } }, plugins: ['glt'],
    compositions: { main: { name: 'Main', width: W, height: H, fps: 40, duration: 3, background: '#203040', motionBlur: { samples: 1, shutter: 0 }, order, layers: Object.fromEntries(order.map((k) => [k, layers[k]])) } },
  };
}

describe.skipIf(!CHROME)('the transitions, drawn', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await units!.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const still = async (t: number) => {
    const r = await page.call('still', t);
    expect(r.errors).toEqual([]);
    return sharp(Buffer.from((r.url as string).split(',')[1], 'base64')).removeAlpha().raw().toBuffer();
  };
  const gap = (x: Buffer, y: Buffer) => { let m = 0; for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i] - y[i])); return m; };
  /** TRAMME_LOOK=dir: three columns (a quarter, a half, three quarters), a row for each transition, at half size */
  const look = async (sheet: Buffer[], name: string) => {
    if (!process.env.TRAMME_LOOK) return;
    const w = W / 2, h = H / 2, tiles = await Promise.all(sheet.map((px) => sharp(px, { raw: { width: W, height: H, channels: 3 } }).resize(w, h).png().toBuffer()));
    fs.mkdirSync(process.env.TRAMME_LOOK, { recursive: true });
    await sharp({ create: { width: w * 3, height: h * (sheet.length / 3), channels: 3, background: '#000' } })
      .composite(tiles.map((input, i) => ({ input, left: (i % 3) * w, top: Math.floor(i / 3) * h }))).png().toFile(path.join(process.env.TRAMME_LOOK, name));
  };

  it('each of the 144 is exact at both ends and drawn between them', async () => {
    await page.call('open', film(null, 'a'), { raster: 'gpu' });
    const outgoing = await still(IN);
    await page.call('open', film(null, 'b'), { raster: 'gpu' });
    const incoming = await still(IN + D);
    const sheet: Buffer[] = [], off: string[] = [], still_: string[] = [];
    for (const e of pack!.effects) {
      await page.call('open', film(e.type), { raster: 'gpu' });
      const start = await still(IN), end = await still(IN + D);
      const mids = [await still(IN + D / 4), await still(IN + D / 2), await still(IN + (3 * D) / 4)];
      if (gap(start, outgoing) > 0 || gap(end, incoming) > 0) off.push(`${e.type} ${gap(start, outgoing)}/${gap(end, incoming)}`);
      // somewhere between it is neither shot (a transition that does nothing would pass the ends; a quick one, like
      // the melt, may be all but done by halfway)
      if (mids.every((m) => gap(m, outgoing) < 24 || gap(m, incoming) < 24)) still_.push(e.type);
      if (process.env.TRAMME_LOOK) sheet.push(...mids);
    }
    expect(off).toEqual([]);
    expect(still_).toEqual([]);
    await look(sheet, 'transitions.png');
  }, 600_000);

  it('runs through its curve, mirrored and reversed, still exact at both ends (plan G5.1)', async () => {
    await page.call('open', film(null, 'a'), { raster: 'gpu' });
    const outgoing = await still(IN);
    await page.call('open', film(null, 'b'), { raster: 'gpu' });
    const incoming = await still(IN + D);
    // the built-in one as a push: a crossfade has no pattern to mirror
    for (const [type, base] of [['glt.DirectionalWipe', {}], ['fx.transition', { kind: 'push' }], ['glt.Cube', {}]] as const) {
      for (const own of [{ curve: 'easeIn' }, { mirror: 'horizontal' }, { mirror: 'vertical' }, { reversed: true }, { curve: 'easeInOut', reversed: true, mirror: 'horizontal' }]) {
        const settings = { ...base, ...own };
        await page.call('open', film(type, 'both', settings), { raster: 'gpu' });
        const start = await still(IN), end = await still(IN + D);
        expect([type, JSON.stringify(settings), gap(start, outgoing), gap(end, incoming)]).toEqual([type, JSON.stringify(settings), 0, 0]);
      }
      // the curve: halfway in, slow at its start, it is where the even one is an eighth of the way
      await page.call('open', film(type, 'both', { ...base, curve: 'easeIn' }), { raster: 'gpu' });
      const eased = await still(IN + D / 2);
      await page.call('open', film(type, 'both', base), { raster: 'gpu' });
      const even = await still(IN + D / 8), half = await still(IN + D / 2);
      expect(gap(eased, even), type).toBeLessThanOrEqual(2);
      // mirrored and reversed: halfway, another picture than the plain one
      for (const own of [{ mirror: 'horizontal' }, { reversed: true }]) {
        await page.call('open', film(type, 'both', { ...base, ...own }), { raster: 'gpu' });
        expect(gap(await still(IN + D / 2), half), `${type} ${JSON.stringify(own)}`).toBeGreaterThan(24);
      }
    }
  }, 300_000);

  it('comes in and goes out alone, from nothing, a colour or over the layer under it, exact at both ends (plan G6)', async () => {
    /** a dark layer under all the film, and a see-through blue one from 1 s to 2.5 s that comes in or goes out alone */
    const lone = (fx: Record<string, unknown> | null, keep: 'both' | 'under' = 'both') => {
      const layers: Record<string, unknown> = {
        u: { type: 'shape.rect', transform: { position: [120, 75] }, props: { size: [200, 120], fill: '#E0302099' } },
        b: { type: 'shape.rect', in: 1, out: 2.5, transform: { position: [215, 100] }, props: { size: [140, 150], fill: '#2050E0B0' }, effects: fx ? [{ id: 't', type: 'glt.DirectionalWipe', props: { duration: D, ...fx } }] : [] },
      };
      const order = keep === 'both' ? ['u', 'b'] : ['u'];
      return { ...film(null), compositions: { main: { ...film(null).compositions.main, order, layers: Object.fromEntries(order.map((k) => [k, layers[k]])) } } };
    };
    await page.call('open', lone(null, 'under'), { raster: 'gpu' });
    const under = await still(1);
    await page.call('open', lone(null), { raster: 'gpu' });
    const whole = await still(1 + D), wholeLate = await still(2.5 - D);
    for (const fx of [{ other: 'empty' }, { other: 'over', from: 'u' }]) {
      await page.call('open', lone({ edge: 'start', ...fx }), { raster: 'gpu' });
      expect([JSON.stringify(fx), gap(await still(1), under), gap(await still(1 + D), whole)]).toEqual([JSON.stringify(fx), 0, 0]);
      expect(gap(await still(1 + D / 2), whole)).toBeGreaterThan(24);
      await page.call('open', lone({ edge: 'end', ...fx }), { raster: 'gpu' });
      expect([JSON.stringify(fx), gap(await still(2.5 - D), wholeLate)]).toEqual([JSON.stringify(fx), 0]);
      expect(gap(await still(2.5 - D / 2), wholeLate)).toBeGreaterThan(24);
    }
    // from a colour: the frame that colour at the start, the layer as it is at the end
    await page.call('open', lone({ edge: 'start', other: 'colour', colour: '#00FF00' }), { raster: 'gpu' });
    const first = await still(1);
    expect([first[0], first[1], first[2]]).toEqual([0, 255, 0]);
    expect(gap(await still(1 + D), whole)).toBe(0);
  }, 120_000);

  it('runs between two whole scenes, each its own composition, exact at both ends (plan G8)', async () => {
    const scene = (fill: string, word: string) => ({ name: word, width: W, height: H, fps: 40, duration: 2, background: fill, order: ['w'], layers: { w: { type: 'shape.ellipse', transform: { position: [W / 2, H / 2] }, props: { size: [80, 80], fill: '#FFFFFF' } } } });
    const doc = (fx: boolean, keep: 'both' | 'a' | 'b' = 'both') => {
      const layers: Record<string, unknown> = {
        a: { type: 'comp', in: 0, out: 2, transform: { position: [W / 2, H / 2] }, props: { comp: 'sa' } },
        // the second scene starts during the first, its own time from 0
        b: { type: 'comp', in: 2 - D, out: 4 - D, transform: { position: [W / 2, H / 2] }, props: { comp: 'sb' }, effects: fx ? [{ id: 't', type: 'glt.Cube', props: { from: 'a', duration: D } }] : [] },
      };
      const order = keep === 'both' ? ['a', 'b'] : [keep];
      return { ...film(null), compositions: { main: { ...film(null).compositions.main, duration: 4, order, layers: Object.fromEntries(order.map((k) => [k, layers[k]])) }, sa: scene('#C03030', 'A'), sb: scene('#3050C0', 'B') } };
    };
    await page.call('open', doc(false, 'a'), { raster: 'gpu' });
    const first = await still(2 - D);
    await page.call('open', doc(false, 'b'), { raster: 'gpu' });
    const second = await still(2);
    await page.call('open', doc(true), { raster: 'gpu' });
    expect([gap(await still(2 - D), first), gap(await still(2), second)]).toEqual([0, 0]);
    const mid = await still(2 - D / 2);
    expect(gap(mid, first)).toBeGreaterThan(24);
    expect(gap(mid, second)).toBeGreaterThan(24);
  }, 120_000);

  it('follows the shots\' own movement: its way, its pace at the ends, still exact at both ends (plan G11)', async () => {
    await page.call('open', film(null, 'a'), { raster: 'gpu' });
    const outgoing = await still(IN);
    await page.call('open', film(null, 'b'), { raster: 'gpu' });
    const incoming = await still(IN + D);
    // where the red shot's left edge is on its middle row
    const edge = (px: Buffer) => { for (let x = 0; x < W; x++) { const i = (75 * W + x) * 3; if (px[i] > 120 && px[i] > px[i + 2] + 40) return x; } return -1; };
    const off: string[] = [];
    for (const [kind, motion] of [['push', [400, 0]], ['push', [-400, 0]], ['slide', [0, 300]], ['whip', [300, -300]], ['zoom', [0, 0]]] as const) {
      await page.call('open', film('fx.transition', 'both', { kind, motion, motionZoom: kind === 'zoom' ? 1.5 : 0 }), { raster: 'gpu' });
      const ends = [gap(await still(IN), outgoing), gap(await still(IN + D), incoming)];
      if (ends[0] || ends[1]) off.push(`${kind} ${motion}: ends ${ends}`);
    }
    // a push one frame in: the outgoing shot has already gone about as far as the shots move in a frame, their way
    const first = async (motion: [number, number]) => { await page.call('open', film('fx.transition', 'both', { kind: 'push', motion }), { raster: 'gpu' }); return edge(await still(IN + 1 / 40)) - edge(outgoing); };
    const right = await first([400, 0]), left = await first([-400, 0]), held = await first([0, 0]);
    expect(off).toEqual([]);
    expect(right).toBeGreaterThanOrEqual(8);
    expect(left).toBeLessThanOrEqual(-8);
    expect(Math.abs(held)).toBeLessThanOrEqual(1);
  }, 120_000);

  it('opens along each of the 24 wipe patterns, exact at both ends, the dark first (plan G10)', async () => {
    const full = (keep: 'both' | 'a' | 'b', pattern?: string) => {
      const f = film(pattern ? 'fx.transition' : null, keep, { kind: 'luma', pattern, softness: 0.05 }), L = f.compositions.main.layers as Record<string, any>;
      for (const [k, fill] of [['a', '#E03020'], ['b', '#2050E0']]) if (L[k]) { L[k].transform = { position: [W / 2, H / 2] }; L[k].props = { size: [W, H], fill }; }
      return f;
    };
    await page.call('open', full('a'), { raster: 'gpu' });
    const outgoing = await still(IN);
    await page.call('open', full('b'), { raster: 'gpu' });
    const incoming = await still(IN + D);
    // the share of the frame already the blue shot, over the whole or its top or bottom third
    const blue = (px: Buffer, y0 = 0, y1 = H) => { let n = 0; for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) if (px[(y * W + x) * 3 + 2] > px[(y * W + x) * 3]) n++; return n / ((y1 - y0) * W); };
    const off: string[] = [], sheet: Buffer[] = [];
    for (const pattern of WIPE_PATTERNS) {
      await page.call('open', full('both', pattern), { raster: 'gpu' });
      const ends = [gap(await still(IN), outgoing), gap(await still(IN + D), incoming)];
      const mids = [await still(IN + D / 4), await still(IN + D / 2), await still(IN + (3 * D) / 4)], share = mids.map((m) => blue(m));
      if (ends[0] || ends[1]) off.push(`${pattern}: ends ${ends}`);
      // it opens as it goes, and halfway it is both shots
      if (!(share[0] <= share[1] && share[1] <= share[2]) || share[1] < 0.05 || share[1] > 0.95) off.push(`${pattern}: ${share.map((x) => x.toFixed(2))}`);
      // a pour falls from the top
      if (pattern === 'pour' && !(blue(mids[0], 0, H / 3) > blue(mids[0], (2 * H) / 3, H))) off.push('pour: not from the top');
      sheet.push(...mids);
    }
    expect(off).toEqual([]);
    await look(sheet, 'wipes.png');
  }, 300_000);

  it('morphs between two scenes: the box of the same name carried across, exact at both ends (plan G9)', async () => {
    const box = (x: number, y: number, w: number, h: number, fill: string) => ({ type: 'shape.rect', name: 'Box', transform: { position: [x, y] }, props: { size: [w, h], fill } });
    const scene = (bg: string, layers: Record<string, unknown>) => ({ name: 'S', width: W, height: H, fps: 40, duration: 2, background: bg, order: Object.keys(layers), layers });
    const doc = (fx: boolean, keep: 'both' | 'a' | 'b' = 'both') => {
      const layers: Record<string, unknown> = {
        a: { type: 'comp', in: 0, out: 2, transform: { position: [W / 2, H / 2] }, props: { comp: 'sa' } },
        b: { type: 'comp', in: 2 - D, out: 4 - D, transform: { position: [W / 2, H / 2] }, props: { comp: 'sb' }, effects: fx ? [{ id: 't', type: 'fx.morph', props: { from: 'a', duration: D } }] : [] },
      };
      const order = keep === 'both' ? ['a', 'b'] : [keep];
      return { ...film(null), compositions: { main: { ...film(null).compositions.main, duration: 4, order, layers: Object.fromEntries(order.map((k) => [k, layers[k]])) },
        sa: scene('#101820', { k1: box(60, 50, 60, 40, '#E03020'), dot: { type: 'shape.ellipse', transform: { position: [260, 140] }, props: { size: [30, 30], fill: '#FFFFFF' } } }),
        sb: scene('#202838', { k2: box(240, 120, 120, 80, '#2050E0') }) } };
    };
    await page.call('open', doc(false, 'a'), { raster: 'gpu' });
    const first = await still(2 - D);
    await page.call('open', doc(false, 'b'), { raster: 'gpu' });
    const second = await still(2);
    await page.call('open', doc(true), { raster: 'gpu' });
    expect([gap(await still(2 - D), first), gap(await still(2), second)]).toEqual([0, 0]);
    // halfway: the box between its two places, its colour between its two
    const mid = await still(2 - D / 2), px = (x: number, y: number) => [mid[(y * W + x) * 3], mid[(y * W + x) * 3 + 1], mid[(y * W + x) * 3 + 2]];
    const c = px(150, 85);
    expect(c[0]).toBeGreaterThan(70);
    expect(c[2]).toBeGreaterThan(70);
    // where neither scene's box is, it is the background
    expect(gap(mid, first)).toBeGreaterThan(24);
  }, 120_000);
});
