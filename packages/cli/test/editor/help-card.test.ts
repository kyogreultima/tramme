// The help on hover in the editor (plan S9.3): the pointer resting on a property's name shows its sentence and its small
// example playing; on an effect's name, the effect's; gone when the pointer leaves. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('the help on hover', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('shows a sentence and a playing example for a property and an effect', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1500, height: 950, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('A square', [
          { op: 'add', path: `/compositions/${c}/layers/box`, value: { type: 'shape.rect', name: 'Box', in: 0, out: 4, props: { size: [300, 300], fill: '#2EC4B6' }, effects: [{ id: 'g', type: 'fx.glow', props: {} }] } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'box' },
        ]);
        T.select(['box']);
      });
      // the fill's name: its sentence, its example drawn
      const fill = await page.waitForSelector('.prop[data-link-address="box.fill"] .plabel', { timeout: 20_000 });
      await fill!.hover();
      await page.waitForSelector('[data-help-card]', { timeout: 5_000 });
      expect(await page.$eval('[data-help-card] p', (e) => e.textContent)).toBe('What fills the inside: a colour, a gradient, or nothing.');
      await page.waitForFunction(() => {
        const c = document.querySelector('[data-help-example]') as HTMLCanvasElement | null;
        if (!c) return false;
        const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
        let lit = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 200) lit++;
        return lit > 200;
      }, { timeout: 20_000 });
      // the pointer away: the card goes
      await page.mouse.move(5, 5);
      await page.waitForFunction(() => !document.querySelector('[data-help-card]'));
      // the effect's name
      const glow = await page.waitForSelector('.fx-title');
      await glow!.hover();
      await page.waitForSelector('[data-help-card]', { timeout: 5_000 });
      expect(await page.$eval('[data-help-card] p', (e) => e.textContent)).toBe("A soft light of a colour around the layer's bright parts.");
    } finally {
      await p.close();
    }
  }, 180_000);
});
