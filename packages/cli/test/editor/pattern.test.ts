// A pattern (plan J9.3): a shape filled with an image of the project repeated, chosen in the inspector in French,
// then scaled. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('a pattern', () => {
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
        // a tile of 100 × 100: red on the left half, blue on the right
        const src = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="50" height="100" fill="#ff0000"/><rect x="50" width="50" height="100" fill="#0000ff"/></svg>');
        T.commit('setup', [
          { op: 'add', path: '/assets/tile', value: { type: 'image', src } },
          { op: 'add', path: `/compositions/${c}/layers/sq`, value: { type: 'shape.rect', name: 'Carré', transform: { position: [640, 360] }, props: { size: [500, 500], fill: '#ff0000' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'sq' },
        ]);
        T.select(['sq']);
      });
      await sleep(800);
      const row = await page.waitForSelector('[data-link-address="sq.fill"]');
      await row!.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await (await row!.$('button[title="Type de remplissage"]'))!.click();
      await page.waitForSelector('.menu .menu-item');
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((x) => x.textContent?.trim() === 'Motif (une image répétée)')!.click());
      await sleep(400);
      const fill = await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.sq.props.fill; });
      expect(fill).toMatchObject({ type: 'pattern', asset: 'tile', scale: 1, offset: [0, 0], repeat: 'both' });
      // the tile repeats from the layer's middle: red just right of every 100 px from it, blue just left
      const colours = async () => {
        await page.evaluate(() => (window as any).__tramme.select([]));
        await sleep(400);
        const view = await page.$eval('.viewport canvas', (cv) => { const r = cv.getBoundingClientRect(); return { x: r.x, y: r.y, k: r.width / 1280 }; });
        const shot = await page.screenshot({ clip: { x: view.x, y: view.y, width: 1280 * view.k, height: 720 * view.k }, encoding: 'base64' });
        return page.evaluate(async (b64, k) => {
          const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
          const c = new OffscreenCanvas(img.naturalWidth, img.naturalHeight), g = c.getContext('2d')!; g.drawImage(img, 0, 0);
          const s = img.naturalWidth / (1280 * k);
          return ([[650, 300], [730, 300], [780, 300]] as [number, number][]).map(([x, y]) => { const d = g.getImageData(Math.round(x * k * s), Math.round(y * k * s), 1, 1).data; return d[0] > d[2] ? 'red' : 'blue'; });
        }, shot as string, view.k);
      };
      expect(await colours()).toEqual(['red', 'blue', 'red']);
      // twice the size: 200 px tiles, red for the first 100 px from the middle
      await page.evaluate(() => (window as any).__tramme.select(['sq']));
      await sleep(400);
      const scale = await page.waitForSelector('[data-link-address="sq.fill"] [data-pattern="scale"] input');
      await scale!.click({ count: 3 }); await scale!.type('2'); await page.keyboard.press('Enter');
      await sleep(300);
      expect(await colours()).toEqual(['red', 'red', 'blue']);
    } finally { await p.close(); }
  }, 120_000);
});
