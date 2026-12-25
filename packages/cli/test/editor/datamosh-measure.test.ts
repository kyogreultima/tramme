// A datamosh added from the inspector reads the shot's movement from its pictures (plan H7.3), and measures it
// again on the button. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('a datamosh\'s movement', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('is measured from the shot when the effect is added', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      // a striped card crossing the frame at 120 px a second
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'A', transform: { position: { $k: [{ t: 0, v: [300, 360] }, { t: 4, v: [780, 360] }] } }, props: { size: [400, 300], fill: { type: 'linear', from: [-200, 0], to: [200, 0], stops: [[0, '#000000'], [0.25, '#FFFFFF'], [0.5, '#202020'], [0.75, '#F0F0F0'], [1, '#101010']] } } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' },
        ]);
        T.select(['a']);
        T.setTime(1);
      });
      await page.click('button[title="Add an effect"]');
      await page.waitForFunction(() => [...document.querySelectorAll('.menu .menu-item .menu-text > span')].some((x) => x.textContent?.trim() === 'Datamosh'), { timeout: 10_000 });
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((x) => x.querySelector('.menu-text > span')?.textContent?.trim() === 'Datamosh')!.click());
      await page.waitForFunction(() => { const T = (window as any).__tramme; return !!T.S.doc.peek().compositions[T.S.compId.peek()].layers.a.effects?.[0]?.props?.motion; }, { timeout: 30_000 });
      const motion = await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.a.effects[0].props.motion as [number, number]; });
      expect(Math.abs(motion[0] - 120)).toBeLessThan(15);
      expect(Math.abs(motion[1])).toBeLessThan(10);
      // measured again on its button, after it was changed by hand: back to the shot's
      await page.evaluate(() => { const T = (window as any).__tramme, c = T.S.compId.peek(); T.commit('hand', [{ op: 'replace', path: `/compositions/${c}/layers/a/effects/0/props/motion`, value: [0, 0] }]); });
      await page.waitForSelector('button[title="Measure the movement"]', { timeout: 10_000 });
      await page.click('button[title="Measure the movement"]');
      await page.waitForFunction(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.a.effects[0].props.motion[0] > 60; }, { timeout: 30_000 });
    } finally { await p.close(); }
  }, 180_000);
});
