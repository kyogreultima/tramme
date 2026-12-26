// Dashes and the stroke's position on the picture (plan J3.1): a dashed outline drawn in dashes, an outside stroke
// drawn outside the box and an inside one within it. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('the stroke\'s dashes and position', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('draws dashes, and a stroke outside or inside its box', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        const rect = (id: string, x: number, props: Record<string, unknown>) => ({ op: 'add', path: `/compositions/${c}/layers/${id}`, value: { type: 'shape.rect', transform: { position: [x, 360] }, props: { size: [300, 300], fill: null, stroke: '#ffffff', strokeWidth: 30, ...props } } });
        T.commit('setup', [
          rect('d', 220, { dash: 40, dashGap: 40, strokeWidth: 20 }),
          rect('o', 640, { strokeAlign: 'outside' }),
          rect('i', 1060, { strokeAlign: 'inside' }),
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'd' },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'o' },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'i' },
        ]);
        T.select([]);
      });
      await sleep(600);
      const view = await page.$eval('.viewport canvas', (cv) => { const r = cv.getBoundingClientRect(); return { x: r.x, y: r.y, k: r.width / 1280 }; });
      const shot = await page.screenshot({ clip: { x: view.x, y: view.y, width: 1280 * view.k, height: 720 * view.k }, encoding: 'base64' });
      // how bright the picture is at points of the composition
      const lit = (pts: [number, number][]) => page.evaluate(async (b64, pts, k) => {
        const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
        const c = new OffscreenCanvas(img.naturalWidth, img.naturalHeight), g = c.getContext('2d')!; g.drawImage(img, 0, 0);
        const s = img.naturalWidth / (1280 * k);
        return pts.map(([x, y]) => { const d = g.getImageData(Math.round(x * k * s), Math.round(y * k * s), 1, 1).data; return d[0] + d[1] + d[2] > 600; });
      }, shot as string, pts, view.k);
      // the dashed box's top edge (y 210), reached 900 px along the outline from its start on the right side: a dash, a gap, a dash
      expect(await lit([[80, 210], [110, 210], [150, 210]])).toEqual([true, false, true]);
      // outside: the stroke lies past the box's edge (x 490) and not within it
      expect(await lit([[475, 360], [500, 360]])).toEqual([true, false]);
      // inside: within the box's edge (x 910) and not past it
      expect(await lit([[900, 360], [925, 360]])).toEqual([false, true]);
    } finally { await p.close(); }
  }, 120_000);

  it('draws a path\'s head, a second stroke and a gradient along the stroke (plan J3.2)', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        const add = (id: string, value: unknown) => [{ op: 'add', path: `/compositions/${c}/layers/${id}`, value }, { op: 'add', path: `/compositions/${c}/order/-`, value: id }];
        T.commit('setup', [
          // a line ending in a triangle head at x 400
          ...add('h', { type: 'shape.path', transform: { position: [0, 0] }, props: { path: { v: [[100, 150], [400, 150]], closed: false }, fill: null, stroke: '#ffffff', strokeWidth: 6, endHead: 'triangle', headSize: 60 } }),
          // a box with a red stroke and a wide green one round it
          ...add('s', { type: 'shape.rect', transform: { position: [800, 200] }, props: { size: [200, 200], fill: null, stroke: '#ff0000', strokeWidth: 10, stroke2: '#00ff00', stroke2Width: 15 } }),
          // a line from black to white along it
          ...add('g', { type: 'shape.path', transform: { position: [0, 0] }, props: { path: { v: [[100, 550], [1100, 550]], closed: false }, fill: null, stroke: { type: 'linear', from: [0, 0], to: [0, 1], stops: [[0, '#0000ff'], [1, '#ffff00']] }, strokeWidth: 30, strokeAlong: true } }),
        ]);
        T.select([]);
      });
      await sleep(600);
      const view = await page.$eval('.viewport canvas', (cv) => { const r = cv.getBoundingClientRect(); return { x: r.x, y: r.y, k: r.width / 1280 }; });
      const shot = await page.screenshot({ clip: { x: view.x, y: view.y, width: 1280 * view.k, height: 720 * view.k }, encoding: 'base64' });
      const colours = (pts: [number, number][]) => page.evaluate(async (b64, pts, k) => {
        const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
        const c = new OffscreenCanvas(img.naturalWidth, img.naturalHeight), g = c.getContext('2d')!; g.drawImage(img, 0, 0);
        const s = img.naturalWidth / (1280 * k);
        return pts.map(([x, y]) => [...g.getImageData(Math.round(x * k * s), Math.round(y * k * s), 1, 1).data.slice(0, 3)]);
      }, shot as string, pts, view.k);
      const [head, below, outer, inner, start, end] = await colours([[370, 165], [370, 190], [800 - 100 - 15, 200], [800 - 100, 200], [150, 550], [1050, 550]]);
      // the head is filled out beside the line, not further
      expect(head.reduce((a, b) => a + b)).toBeGreaterThan(600);
      expect(below.reduce((a, b) => a + b)).toBeLessThan(300);
      // green round the red
      expect(outer[1]).toBeGreaterThan(200); expect(outer[0]).toBeLessThan(80);
      expect(inner[0]).toBeGreaterThan(200); expect(inner[1]).toBeLessThan(80);
      // blue at the start of the line, yellow at its end
      expect(start[2]).toBeGreaterThan(start[0]);
      expect(end[0]).toBeGreaterThan(end[2]);
    } finally { await p.close(); }
  }, 120_000);

  it('draws a stroke thin at its start, and one that keeps its thickness when scaled (plan J3.3)', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        const add = (id: string, value: unknown) => [{ op: 'add', path: `/compositions/${c}/layers/${id}`, value }, { op: 'add', path: `/compositions/${c}/order/-`, value: id }];
        T.commit('setup', [
          ...add('w', { type: 'shape.path', transform: { position: [0, 0] }, props: { path: { v: [[100, 200], [1100, 200]], closed: false }, fill: null, stroke: '#ffffff', strokeWidth: 60, widthProfile: 'start', widthMin: 0 } }),
          // scaled four times, its 10 px stroke kept at 10 px: 40 px into it from its edge is past the stroke
          ...add('k', { type: 'shape.rect', transform: { position: [640, 520], scale: [4, 4] }, props: { size: [50, 30], fill: null, stroke: '#ffffff', strokeWidth: 10, strokeFixed: true } }),
        ]);
        T.select([]);
      });
      await sleep(600);
      const view = await page.$eval('.viewport canvas', (cv) => { const r = cv.getBoundingClientRect(); return { x: r.x, y: r.y, k: r.width / 1280 }; });
      const shot = await page.screenshot({ clip: { x: view.x, y: view.y, width: 1280 * view.k, height: 720 * view.k }, encoding: 'base64' });
      const lit = (pts: [number, number][]) => page.evaluate(async (b64, pts, k) => {
        const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
        const c = new OffscreenCanvas(img.naturalWidth, img.naturalHeight), g = c.getContext('2d')!; g.drawImage(img, 0, 0);
        const s = img.naturalWidth / (1280 * k);
        return pts.map(([x, y]) => { const d = g.getImageData(Math.round(x * k * s), Math.round(y * k * s), 1, 1).data; return d[0] + d[1] + d[2] > 600; });
      }, shot as string, pts, view.k);
      // 20 px above the line: not reached near its thin start, reached near its thick end
      expect(await lit([[200, 180], [1050, 180]])).toEqual([false, true]);
      // the box's left edge at x 540: its stroke there, nothing 12 px inside
      expect(await lit([[540, 520], [552, 520]])).toEqual([true, false]);
    } finally { await p.close(); }
  }, 120_000);
});
