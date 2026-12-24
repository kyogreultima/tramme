// What an effect reads of where it runs (plan B27): uBox (the layer's box in the picture, in uv),
// uAspect (the composition's), uFrame, uDuration (the layer's) and uSeed (stable for the layer), so a
// sweep or a gleam keys to the layer. Contributors without Chrome skip these (CHROME_PATH points to one).

import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

// red inside the layer's box (its left half only), and the other values written into the picture's green and blue
const PLUGIN = `
export const effects = [
  { type: 'test.box', title: 'Box', category: 'Test', stage: 'layer', props: {},
    gl: { code: 'vec4 effect(vec2 uv) { vec2 q = (uv - uBox.xy) / (uBox.zw - uBox.xy); bool inside = all(greaterThanEqual(q, vec2(0.0))) && all(lessThanEqual(q, vec2(1.0))); return inside && q.x < 0.5 ? vec4(1.0, 0.0, 0.0, 1.0) : vec4(0.0, 0.0, 0.0, 1.0); }' } },
  { type: 'test.values', title: 'Values', category: 'Test', stage: 'layer', props: {},
    gl: { code: 'vec4 effect(vec2 uv) { return vec4(uAspect / 4.0, uFrame / 100.0, uDuration / 10.0, 1.0) * (uv.x < 0.5 ? 1.0 : 0.0) + vec4(uSeed, 0.0, 0.0, 1.0) * (uv.x < 0.5 ? 0.0 : 1.0); }' } },
];`;

const W = 320, H = 180;
const doc = (fx: string, layer: Record<string, unknown> = {}) => ({
  schema: 'tramme/1', meta: { title: 'context' }, tokens: {}, root: 'main', assets: { fx: { type: 'module', src: 'test-plugins/context.js' } }, plugins: ['fx'],
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 4, background: '#000000', motionBlur: { samples: 1, shutter: 0 },
    layers: { sq: { type: 'shape.rect', transform: { position: [200, 60] }, props: { size: [80, 60], fill: '#FFFFFF' }, effects: [{ id: 'e', type: fx, props: {} }], ...layer } }, order: ['sq'] } },
});

describe.skipIf(!CHROME)('what an effect reads of its layer', () => {
  let page: AuditPage;
  beforeAll(async () => {
    page = await (await import('../../../scripts/audit/units.ts')).openAuditPage();
    fs.mkdirSync(path.join(page.dir, 'test-plugins'), { recursive: true });
    fs.writeFileSync(path.join(page.dir, 'test-plugins', 'context.js'), PLUGIN);
  }, 120_000);
  afterAll(async () => { await page?.close(); });
  const shot = async (d: unknown, t: number) => {
    await page.call('open', d, { raster: 'gpu' });
    const r = await page.call('still', t);
    expect(r.errors).toEqual([]);
    const px = await page.pixels(r.url, W, H);
    return (x: number, y: number) => [px[(y * W + x) * 3], px[(y * W + x) * 3 + 1], px[(y * W + x) * 3 + 2]];
  };

  it('knows the layer\'s box: red on its left half, where the layer is', async () => {
    // the square spans x 160..240, y 30..90
    const at = await shot(doc('test.box'), 1);
    expect(at(170, 40)[0]).toBe(255);
    expect(at(170, 85)[0]).toBe(255);
    expect(at(230, 60)[0]).toBe(0);
    expect(at(150, 60)[0]).toBe(0);
    // turned a quarter: its box in the picture is the turned one
    const turned = await shot(doc('test.box', { transform: { position: [200, 90], rotation: 90 } }), 1);
    expect(turned(175, 70)[0]).toBe(255);
    expect(turned(225, 70)[0]).toBe(0);
  }, 60_000);

  it('knows the aspect, the frame, the layer\'s duration and a seed of its own', async () => {
    const at = await shot(doc('test.values', { in: 1, out: 3 }), 1.5);
    const [a, f, d] = at(100, 60);
    expect(a / 255 * 4).toBeCloseTo(W / H, 1);
    expect(f / 255 * 100).toBeCloseTo(45, 0);
    expect(d / 255 * 10).toBeCloseTo(2, 1);
    const seed = at(230, 60)[0];
    expect(seed).toBeGreaterThan(0);
    // the same layer the same seed at another frame
    expect((await shot(doc('test.values', { in: 1, out: 3 }), 2.5))(230, 60)[0]).toBe(seed);
  }, 60_000);
});
