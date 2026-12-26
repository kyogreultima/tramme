// Corners (plan J2): a rectangle's corner style chosen in French in the inspector, one corner given its own radius.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('corners', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('chooses a continuous corner in French and sets one corner apart', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'fr' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/r`, value: { type: 'shape.rect', name: 'Carte', transform: { position: [640, 360] }, props: { size: [400, 240], radius: 40 } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'r' },
        ]);
        T.select(['r']);
      });
      await sleep(400);
      const props = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.r.props; });
      // the style, by its French name
      const row = await page.waitForSelector('[data-link-address="r.cornerStyle"]');
      await row!.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await (await row!.$('button.select'))!.click();
      await page.waitForSelector('.as-menu .menu-item');
      let picked = false;
      for (const it of await page.$$('.as-menu .menu-item')) if ((await it.evaluate((e) => e.textContent ?? '')).trim() === 'Continu') { await it.click(); picked = true; break; }
      expect(picked).toBe(true);
      await sleep(300);
      expect((await props()).cornerStyle).toBe('smooth');
      // one corner its own radius
      const field = await page.waitForSelector('[data-link-address="r.radiusTopLeft"] input');
      await field!.click();
      await field!.type('0');
      await page.keyboard.press('Enter');
      await sleep(300);
      expect((await props()).radiusTopLeft).toBe(0);
    } finally { await p.close(); }
  }, 120_000);
});
