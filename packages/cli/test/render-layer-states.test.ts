// A layer that cannot be drawn shows what it is in the preview (plan B19): a discreet outline while
// its file comes, the file's name when it is missing, a hint when nothing is chosen, red only for a
// real error, and nothing of that in an export. Contributors without Chrome skip these (CHROME_PATH
// points to one).

import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

// a node whose file is on its way, as a plugin tells it (it cannot import the core's classes)
const PLUGIN = `
export const nodes = [
  { type: 'test.waiting', title: 'Waiting', category: 'Test', props: {},
    bounds: () => ({ x: -40, y: -40, w: 80, h: 80 }),
    render: { canvas2d() { throw Object.assign(new Error('clip.mp4 is still loading'), { failure: 'loading', file: 'clip.mp4' }); } } },
];`;

const W = 320, H = 180;
const doc = (layer: Record<string, unknown>, assets: Record<string, unknown> = {}) => ({
  schema: 'tramme/1', meta: { title: 'states' }, tokens: {}, root: 'main', plugins: ['pl'],
  assets: { pl: { type: 'module', src: 'test-plugins/states.js' }, ...assets },
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 1, background: '#000000', motionBlur: { samples: 1, shutter: 0 },
    layers: { it: { transform: { position: [160, 90] }, ...layer } }, order: ['it'] } },
});
/** the box's pixels: how many are reddish (r well over g), how many lit at all */
function look(px: Buffer, x0: number, y0: number, x1: number, y1: number) {
  let red = 0, lit = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = (y * W + x) * 3, r = px[i], g = px[i + 1];
    if (r + g + px[i + 2] > 30) lit++;
    if (r > 40 && r > g * 2) red++;
  }
  return { red, lit };
}

describe.skipIf(!CHROME)('what a layer that cannot be drawn shows', () => {
  let page: AuditPage;
  beforeAll(async () => {
    page = await (await import('../../../scripts/audit/units.ts')).openAuditPage();
    fs.mkdirSync(path.join(page.dir, 'test-plugins'), { recursive: true });
    fs.writeFileSync(path.join(page.dir, 'test-plugins', 'states.js'), PLUGIN);
  }, 120_000);
  afterAll(async () => { await page?.close(); });
  const preview = async (d: unknown) => {
    await page.call('open', d, { raster: 'cpu', isolate: true });
    const r = await page.call('still', 0.5);
    return { errors: r.errors as string[], px: await page.pixels(r.url, W, H) };
  };

  it('a real error: red and hatched, and listed', async () => {
    const { errors, px } = await preview(doc({ type: 'shape.rect', props: { size: [100, 100], radius: { $expr: 'nowhere.radius' } } }));
    expect(errors.join(' ')).toMatch(/nowhere/);
    const box = look(px, 115, 45, 205, 135);
    expect(box.red).toBeGreaterThan(1000);
    // hatched: the stripes are brighter than the tint between them
    const row = Array.from({ length: 80 }, (_, i) => px[(90 * W + 120 + i) * 3]);
    expect(Math.max(...row) - Math.min(...row)).toBeGreaterThan(30);
  }, 60_000);

  it('a model with no file: a grey hint to choose one, not red, not listed', async () => {
    const { errors, px } = await preview(doc({ type: 'model.3d', props: {} }));
    expect(errors).toEqual([]);
    const box = look(px, 0, 0, W, H);
    expect(box.red).toBe(0);
    expect(box.lit).toBeGreaterThan(2000);
  }, 60_000);

  it('a file on its way: a thin outline, nothing inside, not listed', async () => {
    const { errors, px } = await preview(doc({ type: 'test.waiting', props: {} }));
    expect(errors).toEqual([]);
    const all = look(px, 0, 0, W, H), inside = look(px, 125, 55, 195, 125);
    expect(all.red).toBe(0);
    expect(all.lit).toBeGreaterThan(50);
    expect(all.lit).toBeLessThan(800);
    expect(inside.lit).toBe(0);
  }, 60_000);

  it('a missing file: listed with its name, drawn grey, not red', async () => {
    const { errors, px } = await preview(doc({ type: 'model.3d', props: { source: 'robot' } }, { robot: { type: 'model', src: 'models/robot.glb' } }));
    expect(errors.join(' ')).toMatch(/models\/robot\.glb is missing/);
    expect(look(px, 0, 0, W, H).red).toBe(0);
  }, 60_000);

  it('none of it in an export: a layer with nothing chosen is left empty, a missing file refused', async () => {
    await page.call('open', doc({ type: 'model.3d', props: {} }), { raster: 'cpu', isolate: false });
    const r = await page.call('still', 0.5);
    expect(r.errors).toEqual([]);
    expect(look(await page.pixels(r.url, W, H), 0, 0, W, H).lit).toBe(0);
    await expect(page.call('open', doc({ type: 'model.3d', props: { source: 'robot' } }, { robot: { type: 'model', src: 'models/robot.glb' } }), { raster: 'cpu', isolate: false })).rejects.toThrow(/robot/);
  }, 60_000);
});
