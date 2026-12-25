// An effect written by hand (plan H15.1), drawn in Chrome: it changes the picture, its declared setting sets it, and a
// mistake in it is told by its line. Contributors without Chrome skip it.

import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';
import { effectModule, fromShadertoy, GLSL_EXAMPLES } from '../../../apps/editor/src/glsl.ts';
import { glslParams } from '@tramme/nodes';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;
const W = 160, H = 90;

const film = (code: string, props: Record<string, unknown> = {}) => ({
  schema: 'tramme/1', meta: { title: 'code' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 1, background: '#000000', order: ['r'], layers: {
    r: { type: 'shape.rect', transform: { position: [W / 2, H / 2] }, props: { size: [W, H], fill: '#204080' }, effects: [{ id: 'e', type: 'fx.code', props: { code, ...props } }] },
  } } },
});

describe.skipIf(!CHROME)('an effect written by hand', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await units!.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const still = async (doc: unknown) => {
    await page.call('open', doc, { raster: 'gpu' });
    const r = await page.call('still', 0.5);
    const b = await sharp(Buffer.from((r.url as string).split(',')[1], 'base64')).removeAlpha().raw().toBuffer();
    return { errors: r.errors as unknown[], px: [b[(45 * W + 80) * 3], b[(45 * W + 80) * 3 + 1], b[(45 * W + 80) * 3 + 2]] };
  };
  const swap = `// @param amount 0..1 = 1
vec4 effect(vec2 uv) {
  vec4 c = texture(uImage, uv);
  return vec4(mix(c.rgb, c.bgr, amount), c.a);
}`;

  it('changes the picture, its declared setting at its declared value until set', async () => {
    const plain = await still(film(swap));
    expect(JSON.stringify(plain.errors)).toBe('[]');
    expect(plain.px[0]).toBeGreaterThan(0x70); expect(plain.px[2]).toBeLessThan(0x30);
    const half = await still(film(swap, { p1: 0 }));
    expect(half.px[2]).toBeGreaterThan(0x70);
  }, 60_000);

  it('tells a mistake by the line it is on, even after an include', async () => {
    const bad = await still(film(`vec4 effect(vec2 uv) {\n  vec4 c = texture(uImage, uv);\n  return nothing;\n}`));
    expect(JSON.stringify(bad.errors)).toMatch(/0:3/);
    const afterInclude = await still(film(`#include <blur>\nvec4 effect(vec2 uv) {\n  return nothing;\n}`));
    expect(JSON.stringify(afterInclude.errors)).toMatch(/0:3/);
  }, 60_000);

  it('compiles each of the editor\'s examples, for an effect and for a shader layer', async () => {
    for (const x of GLSL_EXAMPLES.effect) {
      const r = await still(film(x.code));
      expect(JSON.stringify(r.errors), x.title).toBe('[]');
    }
    for (const x of GLSL_EXAMPLES.shader) {
      const doc = { ...film(''), compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 1, background: '#000000', order: ['s'], layers: { s: { type: 'shader', transform: { position: [W / 2, H / 2] }, props: { code: x.code, size: [W, H], colorA: '#000000', colorB: '#FFFFFF' } } } } } };
      const r = await still(doc);
      expect(JSON.stringify(r.errors), x.title).toBe('[]');
    }
    // a shader layer's mistake is told by its line too
    const bad = { ...film(''), compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 1, background: '#000000', order: ['s'], layers: { s: { type: 'shader', transform: { position: [W / 2, H / 2] }, props: { code: 'vec4 shade(vec2 uv) {\n  return nothing;\n}', size: [W, H] } } } } } };
    expect(JSON.stringify((await still(bad)).errors)).toMatch(/0:2/);
  }, 60_000);

  it('draws a Shadertoy code once converted, and the same through an exported module', async () => {
    const toy = 'void mainImage(out vec4 fragColor, in vec2 fragCoord) {\n  vec2 uv = fragCoord / iResolution.xy;\n  fragColor = vec4(uv.x, 0.0, 1.0 - uv.x, 1.0);\n}';
    const conv = await still(film(fromShadertoy(toy)));
    expect(JSON.stringify(conv.errors)).toBe('[]');
    // the middle of the frame: half red, half blue
    expect(Math.abs(conv.px[0] - 128)).toBeLessThan(12); expect(Math.abs(conv.px[2] - 128)).toBeLessThan(12);
    const code = '// @param amount 0..1 = 1\nvec4 effect(vec2 uv) {\n  vec4 c = texture(uImage, uv);\n  return vec4(mix(c.rgb, c.bgr, amount), c.a);\n}';
    const own = await still(film(code, { p1: 0.75 }));
    const src = effectModule(code, 'Swap', glslParams(code));
    const doc = film('');
    (doc as any).plugins = ['swap'];
    (doc as any).assets = { swap: { type: 'module', src: `data:text/javascript,${encodeURIComponent(src)}` } };
    (doc as any).compositions.main.layers.r.effects = [{ id: 'e', type: 'swap.effect', props: { amount: 0.75 } }];
    const exported = await still(doc);
    expect(JSON.stringify(exported.errors)).toBe('[]');
    expect(exported.px).toEqual(own.px);
  }, 60_000);
});
