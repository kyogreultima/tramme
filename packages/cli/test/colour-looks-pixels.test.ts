// Colour looks (plan F9.1), drawn in Chrome on a chart of every hue and every level plus a face-like skin
// patch: each look draws without an error, changes the picture, and no two looks give the same picture.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import type { TrammeDoc } from '@tramme/core';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';
import { EDITOR_PRESETS } from '../../../apps/editor/src/presets.ts';

const units = CHROME ? await import('../../../scripts/audit/units.ts') : null;
const W = 240, H = 135;
const CHART = `vec3 hsv(vec3 c) { vec3 p = abs(fract(c.xxx + vec3(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0); return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y); }
vec4 shade(vec2 uv) {
  if (uv.x > 0.8) return vec4(vec3(1.0 - uv.y), 1.0);
  if (uv.y > 0.8) return vec4(0.86, 0.62, 0.5, 1.0);
  return vec4(hsv(vec3(uv.x / 0.8, 0.75, 1.0 - uv.y * 0.9)), 1.0);
}`;
const looks = EDITOR_PRESETS.filter((p) => p.name.startsWith('look-'));

const film = (effects: { type: string; props?: Record<string, unknown> }[]): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 'looks' }, root: 'main', assets: {}, tokens: {},
  compositions: { main: { name: 'Main', width: W, height: H, fps: 30, duration: 1, background: '#000000', order: ['chart'], layers: {
    chart: { type: 'shader', transform: { position: [W / 2, H / 2] }, props: { code: CHART, size: [W, H] }, effects: effects.map((e, i) => ({ id: `e${i}`, type: e.type, props: structuredClone(e.props ?? {}) })) },
  } } },
} as unknown as TrammeDoc);

describe.skipIf(!CHROME)('colour looks, drawn', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await units!.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });

  it('each changes the chart, and no two give the same picture', async () => {
    const draw = async (doc: TrammeDoc) => { await page.call('open', doc, { raster: 'gpu' }); const r = await page.call('still', 0.5); expect(r.errors).toEqual([]); return sharp(Buffer.from((r.url as string).split(',')[1], 'base64')).removeAlpha().raw().toBuffer(); };
    const plain = await draw(film([]));
    const shots = new Map<string, Buffer>();
    const bad: string[] = [];
    for (const p of looks) {
      const px = await draw(film(p.effects ?? []));
      if (units!.gap(plain, px).mean < 2) bad.push(`${p.name}: barely changes the picture`);
      shots.set(p.name, px);
    }
    const names = [...shots.keys()];
    for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
      const g = units!.gap(shots.get(names[i])!, shots.get(names[j])!);
      if (g.mean < 1.5) bad.push(`${names[i]} and ${names[j]} look the same (mean ${g.mean.toFixed(2)})`);
    }
    expect(bad).toEqual([]);
  }, 300_000);
});
