// Effects in several GLSL passes (plan B26): each pass reads the previous one (uImage) and the
// effect's input (uSource), may run at half size, and includes the shared library by name.
// Contributors without Chrome skip these (CHROME_PATH points to one).

import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withIncludes } from '@tramme/render/src/gpu.ts';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

describe('the shared GLSL library', () => {
  it('includes a part once, by name, and names an unknown one', () => {
    const code = withIncludes('#include <blur>\n#include <blur>\nvec4 effect(vec2 uv) { return vec4(0.0); }');
    expect(code.match(/vec4 blur1d/g)?.length).toBe(1);
    expect(() => withIncludes('#include <nope>')).toThrow(/unknown GLSL include <nope>/);
  });
});

const PLUGIN = `
const blurPass = (dir) => ({ code: '#include <blur>\\nvec4 effect(vec2 uv) { return blur1d(uImage, uv, vec2(' + dir + '), u_radius * uScale, uRes); }', scale: 0.5 });
export const effects = [
  { type: 'test.halo', title: 'Halo', category: 'Test', stage: 'layer', props: { radius: { type: 'number', default: 8 } },
    gl: { passes: [blurPass('1.0, 0.0'), blurPass('0.0, 1.0'), { code: 'vec4 effect(vec2 uv) { vec4 s = texture(uSource, uv); return s + texture(uImage, uv) * (1.0 - s.a); }' }] } },
  { type: 'test.keep', title: 'Keep', category: 'Test', stage: 'finish', props: {},
    gl: { passes: [{ code: 'vec4 effect(vec2 uv) { return vec4(0.0); }' }, { code: 'vec4 effect(vec2 uv) { return texture(uSource, uv); }' }] } },
];`;

const W = 320, H = 180;
const doc = (effects: unknown[], finish: unknown[] = []) => ({
  schema: 'tramme/1', meta: { title: 'passes' }, tokens: {}, root: 'main', assets: { fx: { type: 'module', src: 'test-plugins/passes.js' } }, plugins: ['fx'],
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 1, background: '#000000', motionBlur: { samples: 1, shutter: 0 }, effects: finish,
    layers: { sq: { type: 'shape.rect', transform: { position: [160, 90] }, props: { size: [40, 40], fill: '#FFFFFF' }, effects } }, order: ['sq'] } },
});

describe.skipIf(!CHROME)('an effect in several passes', () => {
  let page: AuditPage;
  beforeAll(async () => {
    page = await (await import('../../../scripts/audit/units.ts')).openAuditPage();
    fs.mkdirSync(path.join(page.dir, 'test-plugins'), { recursive: true });
    fs.writeFileSync(path.join(page.dir, 'test-plugins', 'passes.js'), PLUGIN);
  }, 120_000);
  afterAll(async () => { await page?.close(); });
  const grey = async (d: unknown, pts: [number, number][]) => {
    await page.call('open', d, { raster: 'gpu' });
    const r = await page.call('still', 0.5);
    expect(r.errors).toEqual([]);
    const px = await page.pixels(r.url, W, H);
    return pts.map(([x, y]) => px[(y * W + x) * 3]);
  };

  it('blurs at half size, then lays its input back over the blur', async () => {
    // the square from 140 to 180: its middle white, a halo just outside, nothing far away
    const [middle, halo, far] = await grey(doc([{ id: 'h', type: 'test.halo', props: { radius: 8 } }]), [[160, 90], [184, 90], [260, 90]]);
    expect(middle).toBe(255);
    expect(halo).toBeGreaterThan(20);
    expect(halo).toBeLessThan(250);
    expect(far).toBe(0);
  }, 60_000);

  it('gives a finishing effect its input as uSource too', async () => {
    const plain = await grey(doc([]), [[160, 90], [100, 90]]);
    expect(await grey(doc([], [{ id: 'k', type: 'test.keep', props: {} }]), [[160, 90], [100, 90]])).toEqual(plain);
  }, 60_000);
});
