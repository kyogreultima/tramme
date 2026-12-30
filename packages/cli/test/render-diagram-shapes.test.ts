// A diagram's shapes, icons and curved edges (plan P9.1) drawn by Chrome: each box's outline where the layout put
// it, an icon's strokes inside its box, a curved edge between two boxes. Then the kinds of diagram (plan P9.2): a
// pyramid's levels, a timeline's axis, an organisation chart's ranks. And a sequence (plan P9.3): its lifelines,
// its messages drawn in order. Contributors without Chrome skip it.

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

  const drawn = async (input: Record<string, unknown>) => {
    const { doc } = newProject({ name: 'D', width: W, height: H, fps: 30, duration: 4 });
    doc.compositions[doc.root].background = '#FFFFFF';
    doc.tokens = { ink: { type: 'color', value: '#000000' }, plate: { type: 'color', value: '#FFFFFF' } } as never;
    const ctx: any = { doc, compId: doc.root, time: 0, readableColor: (names: string[], _r: number, fallback: string) => (names.includes('ink') ? '#000000' : names.includes('plate') ? '#FFFFFF' : fallback) };
    const next = applyOps(doc, (diagram.tools[0].run(input as never, ctx) as any).ops).doc;
    await page.call('open', next, { raster: 'cpu' });
    const r = await page.call('still', (input.still as number) ?? 3.9);
    expect(r.errors).toEqual([]);
    const px = await page.pixels(r.url, W, H);
    if (process.env.LOOK) (await import('node:fs')).appendFileSync('/tmp/look-kinds.txt', r.url + '\n');
    const dark = (x0: number, y0: number, x1: number, y1: number) => { let n = 0; for (let y = Math.max(0, Math.round(y0)); y < Math.min(H, y1); y++) for (let x = Math.max(0, Math.round(x0)); x < Math.min(W, x1); x++) if (px[(y * W + x) * 3] < 90) n++; return n; };
    return { layers: Object.values(next.compositions[next.root].layers) as any[], dark };
  };

  it('draws a pyramid narrow at the top and wide at the bottom, and a timeline on its axis (plan P9.2)', async () => {
    const pyr = await drawn({ text: 'flowchart\nA[Vision]\nB[Strategy]\nC[Tactics]', kind: 'pyramid' });
    const top = pyr.layers.find((l) => l.name === 'box Vision'), bottom = pyr.layers.find((l) => l.name === 'box Tactics');
    const [tx, ty] = top.transform.position, [bx, by] = bottom.transform.position;
    const halfOf = (l: any) => Math.max(...l.props.path.v.map((q: number[]) => q[0]));
    // ink at each level's own edges: the bottom one reaches wider than the tip
    expect(halfOf(bottom)).toBeGreaterThan(halfOf(top) * 2);
    // its bottom corners at the bottom level's full width; nothing that far out beside the tip
    const lowY = by + Math.max(...bottom.props.path.v.map((q: number[]) => q[1])) - 3;
    expect(pyr.dark(bx + halfOf(bottom) * 0.9, lowY - 4, bx + halfOf(bottom) + 3, lowY + 4)).toBeGreaterThan(3);
    expect(pyr.dark(tx + halfOf(bottom) * 0.5, ty - 30, tx + halfOf(bottom) + 3, ty + 30)).toBe(0);
    // the tip's label inside its triangle: no ink beside the label's ends but the triangle's own sides
    const tipLabel = pyr.layers.find((l) => l.name === 'label Vision' || (l.type === 'text' && l.props.text === 'Vision'));
    expect(tipLabel.transform.position[1]).toBeGreaterThan(ty);
    const tl = await drawn({ text: 'timeline\n  title The web\n  2002 : LinkedIn\n  2004 : Facebook : Google\n  2011 : Snapchat' });
    const axis = tl.layers.find((l) => l.name === 'timeline axis');
    const [[x0, y0], [x1]] = axis.props.path.v;
    // the axis drawn right across, between the periods
    expect(tl.dark(x0 + 4, y0 - 3, x0 + 14, y0 + 3)).toBeGreaterThan(5);
    expect(tl.dark(x1 - 14, y0 - 3, x1 - 4, y0 + 3)).toBeGreaterThan(5);
    const title = tl.layers.find((l) => l.name === 'diagram title');
    expect(title.transform.position[1]).toBeLessThan(y0);
    const [, gy] = tl.layers.find((l) => l.name === 'box Google').transform.position;
    expect(gy).toBeLessThan(tl.layers.find((l) => l.name === 'box Facebook').transform.position[1]);
  }, 60_000);

  it('draws an organisation chart in ranks and a matrix with its axes (plan P9.2)', async () => {
    const org = await drawn({ text: '- CEO\n  - Sales\n    - North\n    - South\n  - Product', kind: 'org' });
    const at = (name: string) => org.layers.find((l) => l.name === `box ${name}`).transform.position as [number, number];
    expect(at('North')[1]).toBeGreaterThan(at('Sales')[1]);
    expect(at('Sales')[1]).toBeGreaterThan(at('CEO')[1]);
    // the line from Sales down to its children drawn between them
    expect(org.dark(at('Sales')[0] - 3, (at('Sales')[1] + at('North')[1]) / 2 - 2, at('Sales')[0] + 3, (at('Sales')[1] + at('North')[1]) / 2 + 2)).toBeGreaterThan(0);
    const mx = await drawn({ text: 'flowchart\nA[Quick wins]\nB[Big bets]\nC[Fill-ins]\nD[Money pits]', kind: 'matrix', xAxis: 'Effort', yAxis: 'Value' });
    const down = mx.layers.find((l) => l.name === 'matrix down'), across = mx.layers.find((l) => l.name === 'matrix across');
    const [dx, dy] = down.transform.position, [ax, ay] = across.transform.position;
    expect(mx.dark(dx - 14, dy - 30, dx + 14, dy + 30)).toBeGreaterThan(20);
    expect(mx.dark(ax - 30, ay - 12, ax + 30, ay + 12)).toBeGreaterThan(20);
  }, 60_000);

  it('draws a sequence: lifelines, then each message in turn with its head (plan P9.3)', async () => {
    const text = 'sequenceDiagram\n  participant A as Client\n  participant B as Server\n  A->>B: Request\n  B-->>A: Response';
    const half = await drawn({ text, still: 0.9 + 0.12 });
    const msg = (name: string) => half.layers.find((l) => l.name === name);
    const [[ax, ay], [bx]] = msg('message 1 A to B').props.path.v, [[, ry]] = msg('message 2 B to A').props.path.v;
    // partway through: the first message's line drawn from its sender, the second not started
    expect(half.dark(ax + 8, ay - 2, ax + 30, ay + 3)).toBeGreaterThan(5);
    expect(half.dark(Math.min(ax, bx) + 30, ry - 2, Math.max(ax, bx) - 30, ry + 3)).toBe(0);
    const all = await drawn({ text, still: 3.9 });
    // at the end both are drawn, the first one's head at the server, the reply dashed: gaps along it
    expect(all.dark(bx - 14, ay - 8, bx - 2, ay + 8)).toBeGreaterThan(20);
    let runs = 0, was = false;
    for (let x = Math.min(ax, bx) + 20; x < Math.max(ax, bx) - 20; x++) { const ink = all.dark(x, ry - 1, x + 1, ry + 2) > 0; if (ink && !was) runs++; was = ink; }
    expect(runs).toBeGreaterThan(3);
    // the reply's head drawn whole at the client, not cut by the dashes
    const head = all.layers.find((l) => l.name === 'message 2 head');
    expect(head.props.endHead).toBe('triangle');
    expect(all.dark(ax + 2, ry - 8, ax + 14, ry + 8)).toBeGreaterThan(20);
    // the lifelines drawn down below the last message
    const life = all.layers.find((l) => l.name === 'lifeline A').props.path.v;
    expect(all.dark(life[0][0] - 2, ry + 10, life[0][0] + 3, life[1][1] - 4)).toBeGreaterThan(3);
    // a loop's frame round its message, a note over two lifelines, a message to oneself
    const more = await drawn({ text: 'sequenceDiagram\n  autonumber\n  A->>B: Ask\n  loop Retry\n    B->>B: Work\n  end\n  Note over A,B: Agreed\n  B-->>A: Answer', still: 4 });
    const frame = more.layers.find((l) => l.name === 'loop Retry'), note = more.layers.find((l) => l.name === 'note Agreed');
    const [fx, fy] = frame.transform.position, [fw, fh] = frame.props.size;
    expect(more.dark(fx - fw / 2 - 2, fy - 4, fx - fw / 2 + 2, fy + 4)).toBeGreaterThan(2);
    const [nx, ny] = note.transform.position;
    expect(more.dark(nx - 30, ny - 10, nx + 30, ny + 10)).toBeGreaterThan(20);
    expect(fh).toBeGreaterThan(0);
  }, 60_000);
});
