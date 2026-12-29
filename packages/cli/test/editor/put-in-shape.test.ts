// A picture in a shape (plan J10): an image put in an ellipse from its menu in French, seen only inside it, and a
// shape filled with an image from the inspector. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('a picture in a shape', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('puts an image in an ellipse and fills a shape with it', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'fr' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        const src = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="#ff0000"/></svg>');
        T.commit('setup', [
          { op: 'add', path: '/assets/pic', value: { type: 'image', src } },
          { op: 'add', path: `/compositions/${c}/layers/ph`, value: { type: 'image', name: 'Photo', transform: { position: [400, 360] }, props: { image: 'pic', size: [400, 400] } } },
          { op: 'add', path: `/compositions/${c}/layers/sq`, value: { type: 'shape.star', name: 'Étoile', transform: { position: [960, 360] }, props: { size: [300, 300], fill: '#ffffff' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'ph' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'sq' },
        ]);
      });
      await sleep(800);
      const pick = async (label: string) => {
        await page.waitForSelector('.menu .menu-item');
        const ok = await page.evaluate((l) => { const it = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((x) => x.textContent?.trim() === l); it?.click(); return !!it; }, label);
        if (!ok) throw new Error(`${label}: not in the menu`);
      };
      await page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.left-head [role=tab]')][0]?.click(); });
      await page.waitForSelector('.tree-row[data-layer="ph"]');
      await page.click('.tree-row[data-layer="ph"]', { button: 'right' });
      await pick('Mettre dans une forme');
      await sleep(200);
      await pick('Ellipse');
      await sleep(400);
      const c = await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()]; });
      expect(c.layers.ph.clip).toBeTruthy();
      expect(c.layers[c.layers.ph.clip]).toMatchObject({ type: 'shape.ellipse', visible: false });
      // the star filled with the picture
      await page.evaluate(() => (window as any).__tramme.select(['sq']));
      await sleep(300);
      const row = await page.waitForSelector('[data-link-address="sq.fill"]');
      await row!.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await (await row!.$('button[title="Type de remplissage"]'))!.click();
      await pick('Image');
      await sleep(400);
      const fill = await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.sq.props.fill; });
      expect(fill).toEqual({ type: 'image', asset: 'pic', fit: 'cover', focus: [0.5, 0.5] });
      await page.evaluate(() => (window as any).__tramme.select([]));
      await sleep(500);
      const view = await page.$eval('.viewport canvas', (cv) => { const r = cv.getBoundingClientRect(); return { x: r.x, y: r.y, k: r.width / 1280 }; });
      const shot = await page.screenshot({ clip: { x: view.x, y: view.y, width: 1280 * view.k, height: 720 * view.k }, encoding: 'base64' });
      const red = await page.evaluate(async (b64, k) => {
        const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
        const c = new OffscreenCanvas(img.naturalWidth, img.naturalHeight), g = c.getContext('2d')!; g.drawImage(img, 0, 0);
        const s = img.naturalWidth / (1280 * k);
        // the photo's middle and its corner (outside the ellipse), the star's middle
        return ([[400, 360], [215, 175], [960, 360]] as [number, number][]).map(([x, y]) => { const d = g.getImageData(Math.round(x * k * s), Math.round(y * k * s), 1, 1).data; return d[0] > 180 && d[1] < 80; });
      }, shot as string, view.k);
      expect(red).toEqual([true, false, true]);
    } finally { await p.close(); }
  }, 120_000);
});
