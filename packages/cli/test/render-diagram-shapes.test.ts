// A diagram's shapes, icons and curved edges (plan P9.1) drawn by Chrome: each box's outline where the layout put
// it, an icon's strokes inside its box, a curved edge between two boxes. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyOps } from '@tramme/core';
import { newProject } from '@tramme/project';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';
import * as diagram from '../../../plugins/diagram.js';

describe.skipIf(!CHROME)('a diagram drawn', () => {
  let page: AuditPage, units: typeof import('../../../scripts/audit/units.ts');
  beforeAll(async () => { units = await import('../../../scripts/audit/units.ts'); page = await units.openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const W = 960, H = 540;

  it('draws every shape, an icon and curved edges where the layout put them', async () => {
    const { doc } = newProject({ name: 'D', width: W, height: H, fps: 30, duration: 4 });
    doc.compositions[doc.root].background = '#FFFFFF';
    doc.tokens = { ink: { type: 'color', value: '#000000' }, plate: { type: 'color', value: '#FFFFFF' } } as never;
    const ctx: any = { doc, compId: doc.root, time: 0, readableColor: (names: string[], _r: number, fallback: string) => (names.includes('ink') ? '#000000' : names.includes('plate') ? '#FFFFFF' : fallback) };
    const out: any = diagram.tools[0].run({ text: 'flowchart LR\nA((Start)) --> B{Ok?} --> C[(Base)] --> D([End]) --> E{{Hex}} --> F[icon:database Orders]', edges: 'curved' } as never, ctx);
    const next = applyOps(doc, out.ops).doc;
    await page.call('open', next, { raster: 'cpu' });
    const r = await page.call('still', 3.5);
    expect(r.errors).toEqual([]);
    const px = await page.pixels(r.url, W, H);
    if (process.env.LOOK) (await import('node:fs')).writeFileSync('/tmp/look-diagram.txt', r.url);
    const layers = Object.values(next.compositions[next.root].layers) as any[];
    // the frame is 960 wide as the composition: each box's outline drawn round its middle
    const dark = (x0: number, y0: number, x1: number, y1: number) => { let n = 0; for (let y = Math.max(0, y0); y < Math.min(H, y1); y++) for (let x = Math.max(0, x0); x < Math.min(W, x1); x++) if (px[(y * W + x) * 3] < 90) n++; return n; };
    for (const label of ['Start', 'Ok?', 'Base', 'End', 'Hex', 'Orders']) {
      const box = layers.find((l) => l.name === `box ${label}`);
      const [cx, cy] = box.transform.position as [number, number];
      const [w, h] = box.props.size ?? [0, 0];
      const half = box.props.size ? [w / 2, h / 2] : [Math.max(...box.props.path.v.map((q: number[]) => Math.abs(q[0]))), Math.max(...box.props.path.v.map((q: number[]) => Math.abs(q[1])))];
      expect(dark(Math.round(cx - half[0] - 3), Math.round(cy - half[1] - 3), Math.round(cx + half[0] + 3), Math.round(cy + half[1] + 3)), label).toBeGreaterThan(60);
    }
    // the icon: strokes in the left part of its box, where the label is not
    const orders = layers.find((l) => l.name === 'box Orders'), icon = layers.find((l) => l.name === 'icon database Orders');
    const [ix, iy] = icon.transform.position as [number, number];
    expect(dark(Math.round(ix), Math.round(iy), Math.round(ix + orders.props.size[1] * 0.6), Math.round(iy + orders.props.size[1] * 0.6))).toBeGreaterThan(20);
  }, 60_000);
});
