// What an effect costs, in the inspector (plan H16): a mark on a heavy effect, a word when it is heavy for nothing,
// and the setting that draws heavy effects lighter while playing. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('an effect\'s cost', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('is marked when heavy, and told when heavy for nothing', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/plate`, value: { type: 'shape.rect', transform: { position: [640, 360] }, props: { size: [1280, 720], fill: '#204080' }, effects: [{ id: 'b', type: 'fx.blur', props: { radius: 200 } }, { id: 't', type: 'fx.tint', props: { color: '#FF0000', amount: 0.5 } }] } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'plate' },
        ]);
        T.select(['plate']);
      });
      await page.waitForSelector('.fx-heavy', { timeout: 15_000 });
      // one mark, on the blur alone
      expect(await page.evaluate(() => document.querySelectorAll('.fx-heavy').length)).toBe(1);
      expect(await page.evaluate(() => document.querySelector('.fx-advice')?.textContent)).toMatch(/plain colour that fills the frame/);
    } finally { await p.close(); }
  }, 180_000);
});
