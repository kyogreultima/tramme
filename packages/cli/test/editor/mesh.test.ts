// A mesh gradient (plan J9.2): chosen for a shape's fill in the inspector in French, spread over the shape's own box,
// its grid changed, each corner its own colour. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('a mesh gradient', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('fills a shape from the inspector', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'fr' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/sq`, value: { type: 'shape.rect', name: 'Carré', transform: { position: [640, 360] }, props: { size: [500, 500], fill: '#ff0000' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'sq' },
        ]);
        T.select(['sq']);
      });
      await sleep(400);
      const row = await page.waitForSelector('[data-link-address="sq.fill"]');
      await row!.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await (await row!.$('button[title="Type de remplissage"]'))!.click();
      await page.waitForSelector('.menu .menu-item');
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((x) => x.textContent?.trim() === 'Dégradé maillé')!.click());
      await sleep(400);
      const fill = await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.sq.props.fill; });
      expect(fill).toMatchObject({ type: 'mesh', box: [-250, -250, 500, 500], columns: 3, rows: 3 });
      // two by two: the corners kept
      await page.select('[data-mesh="columns"]', '2'); await sleep(200);
      await page.select('[data-mesh="rows"]', '2'); await sleep(300);
      const now = await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.sq.props.fill; });
      expect(now.colors).toEqual([fill.colors[0], fill.colors[2], fill.colors[6], fill.colors[8]]);
      expect(await page.$$eval('[data-mesh="colors"] > *', (els) => els.length)).toBe(4);
      // the top left corner red, the bottom right not
      await page.evaluate(() => { const T = (window as any).__tramme, c = T.S.compId.peek(), f = T.S.doc.peek().compositions[c].layers.sq.props.fill; T.commit('colours', [{ op: 'replace', path: `/compositions/${c}/layers/sq/props/fill`, value: { ...f, colors: ['#ff0000', '#000000', '#000000', '#0000ff'] } }]); T.select([]); });
      await sleep(500);
      const view = await page.$eval('.viewport canvas', (cv) => { const r = cv.getBoundingClientRect(); return { x: r.x, y: r.y, k: r.width / 1280 }; });
      const shot = await page.screenshot({ clip: { x: view.x, y: view.y, width: 1280 * view.k, height: 720 * view.k }, encoding: 'base64' });
      const px = await page.evaluate(async (b64, k) => {
        const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
        const c = new OffscreenCanvas(img.naturalWidth, img.naturalHeight), g = c.getContext('2d')!; g.drawImage(img, 0, 0);
        const s = img.naturalWidth / (1280 * k);
        return ([[400, 120], [880, 600]] as [number, number][]).map(([x, y]) => [...g.getImageData(Math.round(x * k * s), Math.round(y * k * s), 1, 1).data].slice(0, 3));
      }, shot as string, view.k);
      expect(px[0][0]).toBeGreaterThan(200);
      expect(px[0][2]).toBeLessThan(60);
      expect(px[1][2]).toBeGreaterThan(200);
    } finally { await p.close(); }
  }, 120_000);
});
