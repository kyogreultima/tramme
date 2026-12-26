// Operations between shapes (plan J4): two shapes subtracted from the layer menu, in French, drawn as one, the
// shapes inside still there; then made one path. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('operations between shapes', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('subtracts one shape from another, then makes it one path', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'fr' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'Grand', transform: { position: [640, 360] }, props: { size: [400, 400], fill: '#ffffff' } } },
          { op: 'add', path: `/compositions/${c}/layers/b`, value: { type: 'shape.ellipse', name: 'Trou', transform: { position: [640, 360] }, props: { size: [200, 200], fill: '#ffffff' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'b' },
        ]);
        T.select(['a', 'b']);
      });
      await sleep(400);
      const pick = async (label: string) => {
        await page.waitForSelector('.menu .menu-item');
        for (const it of await page.$$('.menu .menu-item')) if ((await it.evaluate((e) => e.textContent ?? '')).trim().startsWith(label)) { await it.click(); return; }
        throw new Error(`${label}: not in the menu`);
      };
      await page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.left-head [role=tab]')][0]?.click(); });
      await page.waitForSelector('.tree-row[data-layer="a"]', { timeout: 5000 });
      await page.click('.tree-row[data-layer="a"]', { button: 'right' });
      await pick('Combiner les formes');
      await sleep(200);
      await pick('Soustraction');
      await sleep(500);
      const layers = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers; });
      const L = await layers();
      const gid = Object.keys(L).find((k) => L[k].type === 'shape.boolean')!;
      expect(L[gid].children).toEqual(['a', 'b']);
      expect(L[gid].props.op).toBe('subtract');
      // a hole in the middle, the square round it
      const view = await page.$eval('.viewport canvas', (cv) => { const r = cv.getBoundingClientRect(); return { x: r.x, y: r.y, k: r.width / 1280 }; });
      const shot = await page.screenshot({ clip: { x: view.x, y: view.y, width: 1280 * view.k, height: 720 * view.k }, encoding: 'base64' });
      const lit = await page.evaluate(async (b64, k) => {
        const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
        const c = new OffscreenCanvas(img.naturalWidth, img.naturalHeight), g = c.getContext('2d')!; g.drawImage(img, 0, 0);
        const s = img.naturalWidth / (1280 * k);
        return ([[640, 360], [480, 360]] as [number, number][]).map(([x, y]) => { const d = g.getImageData(Math.round(x * k * s), Math.round(y * k * s), 1, 1).data; return d[0] + d[1] + d[2] > 600; });
      }, shot as string, view.k);
      expect(lit).toEqual([false, true]);
      // made one path
      await page.click(`.tree-row[data-layer="${gid}"]`, { button: 'right' });
      await pick('En faire un seul tracé');
      await sleep(400);
      const after = await layers();
      expect(Object.values(after).map((l: any) => l.type)).toEqual(['shape.path']);
    } finally { await p.close(); }
  }, 120_000);
});
