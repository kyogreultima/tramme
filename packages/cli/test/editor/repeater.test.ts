// The repeater (plan J5.2): a shape repeated from its menu in French, drawn five times, its layout and its steps
// changed in the inspector, then made layers again. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('the repeater', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('repeats a shape, sets it in a circle with steps, and makes the copies layers', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'fr' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/dot`, value: { type: 'shape.ellipse', name: 'Point', transform: { position: [640, 360] }, props: { size: [60, 60], fill: '#ffffff' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'dot' },
        ]);
        T.select(['dot']);
      });
      await sleep(400);
      const pick = async (label: string, menu = '.menu .menu-item') => {
        await page.waitForSelector(menu);
        for (const it of await page.$$(menu)) if ((await it.evaluate((e) => e.textContent ?? '')).trim().startsWith(label)) { await it.click(); return; }
        throw new Error(`${label}: not in the menu`);
      };
      await page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.left-head [role=tab]')][0]?.click(); });
      await page.waitForSelector('.tree-row[data-layer="dot"]', { timeout: 5000 });
      await page.click('.tree-row[data-layer="dot"]', { button: 'right' });
      await pick('Répéter');
      await sleep(500);
      const state = () => page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek(), d = T.S.doc.peek();
        const id = T.S.selection.peek()[0];
        return { id, layer: d.compositions[c].layers[id], order: d.compositions[c].order, layers: d.compositions[c].layers };
      });
      const made = await state();
      expect(made.layer.distribute.count).toBe(5);
      expect(made.layer.distribute.layout.type).toBe('list');
      // the layout, by its French name
      const row = await page.waitForSelector('[data-repeat="layout"]');
      await row!.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await (await row!.$('button.select'))!.click();
      await pick('Cercle', '.as-menu .menu-item');
      await sleep(300);
      expect((await state()).layer.distribute.layout.type).toBe('circle');
      // each copy a little smaller
      const scale = await page.waitForSelector('[data-repeat="scale"] input');
      await scale!.click(); await scale!.type('-0.1'); await page.keyboard.press('Enter');
      await sleep(300);
      expect((await state()).layer.distribute.step).toEqual({ scale: -0.1 });
      // drawn five times round the middle: one copy at the top of the circle (y 360 − radius 240)
      const view = await page.$eval('.viewport canvas', (cv) => { const r = cv.getBoundingClientRect(); return { x: r.x, y: r.y, k: r.width / 1280 }; });
      const shot = await page.screenshot({ clip: { x: view.x, y: view.y, width: 1280 * view.k, height: 720 * view.k }, encoding: 'base64' });
      const lit = await page.evaluate(async (b64, k) => {
        const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
        const c = new OffscreenCanvas(img.naturalWidth, img.naturalHeight), g = c.getContext('2d')!; g.drawImage(img, 0, 0);
        const s = img.naturalWidth / (1280 * k);
        return ([[640, 120], [640, 360]] as [number, number][]).map(([x, y]) => { const d = g.getImageData(Math.round(x * k * s), Math.round(y * k * s), 1, 1).data; return d[0] + d[1] + d[2] > 600; });
      }, shot as string, view.k);
      expect(lit).toEqual([true, false]);
      // made layers: five groups in its place
      await page.click('[data-repeat="decompose"]');
      await sleep(400);
      const after = await state();
      expect(after.order).toHaveLength(5);
      expect(after.order.every((g: string) => after.layers[g].type === 'group')).toBe(true);
    } finally { await p.close(); }
  }, 120_000);
});
