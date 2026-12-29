// "Turn into…" (plan J8): a rectangle turned into a star from its menu in French, drawn as a star once the change
// has played. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('turn into another shape', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('turns a rectangle into a star', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'fr' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/box`, value: { type: 'shape.rect', name: 'Boîte', transform: { position: [640, 360] }, props: { size: [400, 400], fill: '#ffffff' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'box' },
        ]);
        T.select(['box']);
      });
      await sleep(400);
      const pick = async (label: string) => {
        await page.waitForSelector('.menu .menu-item');
        const ok = await page.evaluate((l) => { const it = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((x) => x.textContent?.trim().startsWith(l)); it?.click(); return !!it; }, label);
        if (!ok) throw new Error(`${label}: not in the menu`);
      };
      await page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.left-head [role=tab]')][0]?.click(); });
      await page.waitForSelector('.tree-row[data-layer="box"]');
      await page.click('.tree-row[data-layer="box"]', { button: 'right' });
      await pick('Transformer en…');
      await sleep(200);
      await pick('Étoile');
      await sleep(400);
      const l = await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.box; });
      expect(l.type).toBe('shape.path');
      expect(l.props.path.$k).toHaveLength(2);
      // after the change: a star, its corners of the box left empty
      await page.evaluate(() => (window as any).__tramme.setTime(1.5));
      await sleep(600);
      const view = await page.$eval('.viewport canvas', (cv) => { const r = cv.getBoundingClientRect(); return { x: r.x, y: r.y, k: r.width / 1280 }; });
      const shot = await page.screenshot({ clip: { x: view.x, y: view.y, width: 1280 * view.k, height: 720 * view.k }, encoding: 'base64' });
      const lit = await page.evaluate(async (b64, k) => {
        const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
        const c = new OffscreenCanvas(img.naturalWidth, img.naturalHeight), g = c.getContext('2d')!; g.drawImage(img, 0, 0);
        const s = img.naturalWidth / (1280 * k);
        return ([[600, 380], [460, 540]] as [number, number][]).map(([x, y]) => { const d = g.getImageData(Math.round(x * k * s), Math.round(y * k * s), 1, 1).data; return d[0] + d[1] + d[2] > 600; });
      }, shot as string, view.k);
      expect(lit).toEqual([true, false]);
    } finally { await p.close(); }
  }, 120_000);
});
