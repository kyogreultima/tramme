// The library of curves in the curve editor (plan L1.3): a named curve given to a key, its dot playing while the
// pointer is over it, a favourite kept in the bar, a CSS curve pasted, and a curve kept in the project. Contributors
// without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('the library of curves', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('gives named curves, favourites, CSS and project curves to a key', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [{ op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'A', transform: { position: { $k: [{ t: 0, v: [200, 360] }, { t: 2, v: [1000, 360] }] } }, props: { size: [100, 100], fill: '#2EC4B6' } } }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' }]);
        T.select(['a']);
        T.S.bottomTab.value = 'graph';
        T.S.keys.value = ['a|transform.position|0'];
      });
      await page.waitForSelector('.graph-library');
      const ease = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.a.transform.position.$k[0].ease; });

      // the library: a dot plays the curve under the pointer; a click gives it to the key
      await page.click('.graph-library');
      await page.waitForSelector('[data-curve="bounce.out"]');
      await page.hover('[data-curve="bounce.out"]');
      await sleep(200);
      expect(await page.$('.curve-play span')).not.toBeNull();
      await page.click('[data-curve="bounce.out"]');
      await sleep(200);
      expect((await ease()).points?.length).toBeGreaterThan(40);

      // a favourite: it shows in the editor's bar
      await page.evaluate(() => (document.querySelector('[data-curve="elastic.out"]')!.parentElement!.querySelector('.curve-star') as HTMLElement).click());
      await sleep(150);
      expect(await page.$$eval('.graph-presets > .btn', (xs) => xs.map((x) => x.textContent))).toContain('Elastic Out');

      // a CSS curve pasted
      await page.type('.curve-css .input', 'cubic-bezier(0.2, 0, 0, 1)');
      await page.keyboard.press('Enter');
      await sleep(200);
      expect(await ease()).toEqual([0.2, 0, 0, 1]);

      // the key's curve kept in the project: a curve token, the key naming it
      await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.curve-css .btn')].find((b) => b.textContent?.includes('Keep in the project'))!).click());
      await sleep(250);
      const kept = await page.evaluate(() => (window as any).__tramme.S.doc.peek().tokens);
      const name = (await ease()) as string;
      expect(name.startsWith('@')).toBe(true);
      expect(kept[name.slice(1)]).toEqual({ type: 'ease', value: [0.2, 0, 0, 1] });
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
