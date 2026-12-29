// Path modifiers (plan J6): offered among a shape's effects in French, not on a text, drawn as the changed outline
// and changed in the inspector. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('path modifiers', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('cuts a shape from its effects menu, only a shape', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'fr' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/sq`, value: { type: 'shape.rect', name: 'Carré', transform: { position: [640, 360] }, props: { size: [300, 300], fill: '#ffffff' } } },
          { op: 'add', path: `/compositions/${c}/layers/tx`, value: { type: 'text', name: 'Texte', transform: { position: [200, 100] }, props: { text: 'Bonjour' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'sq' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'tx' },
        ]);
        T.select(['tx']);
      });
      await sleep(400);
      const items = () => page.evaluate(() => [...document.querySelectorAll('.menu .menu-item .menu-text > span')].map((x) => x.textContent?.trim()));
      const openAdd = async () => { await page.evaluate(() => document.querySelector<HTMLElement>('button[title="Ajouter un effet"]')!.click()); await page.waitForSelector('.menu .menu-item'); };
      await openAdd();
      expect(await items()).not.toContain('Coupe');
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('.menu .menu-item'), { timeout: 3000 }).catch(async () => { await page.mouse.click(5, 450); });
      await sleep(300);
      await page.evaluate(() => (window as any).__tramme.select(['sq']));
      await sleep(300);
      await openAdd();
      expect(await items()).toContain('Zigzag');
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((x) => x.querySelector('.menu-text > span')?.textContent?.trim() === 'Coupe')!.click());
      await sleep(300);
      const fx = await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.sq.effects; });
      expect(fx.map((e: any) => e.type)).toEqual(['path.cut']);
      // the cut at the middle, turned a quarter: the top half gone, the bottom kept
      const field = await page.waitForSelector(`[data-link-address="sq.effects.${fx[0].id}.angle"] input`);
      await field!.click({ count: 3 }); await field!.type('90'); await page.keyboard.press('Enter');
      await sleep(400);
      const view = await page.$eval('.viewport canvas', (cv) => { const r = cv.getBoundingClientRect(); return { x: r.x, y: r.y, k: r.width / 1280 }; });
      const shot = await page.screenshot({ clip: { x: view.x, y: view.y, width: 1280 * view.k, height: 720 * view.k }, encoding: 'base64' });
      const lit = await page.evaluate(async (b64, k) => {
        const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
        const c = new OffscreenCanvas(img.naturalWidth, img.naturalHeight), g = c.getContext('2d')!; g.drawImage(img, 0, 0);
        const s = img.naturalWidth / (1280 * k);
        return ([[640, 270], [640, 450]] as [number, number][]).map(([x, y]) => { const d = g.getImageData(Math.round(x * k * s), Math.round(y * k * s), 1, 1).data; return d[0] + d[1] + d[2] > 600; });
      }, shot as string, view.k);
      expect(lit).toEqual([false, true]);
    } finally { await p.close(); }
  }, 120_000);
});
