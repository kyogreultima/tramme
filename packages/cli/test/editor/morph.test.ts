// The morph between two scenes, in the real editor (plan G9): offered in the cut's menu between two scenes and
// only there, laid with its overlap, its pairs set in the inspector, the preview drawing it without a word.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('a morph between two scenes', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('is laid from the cut\'s menu between two scenes, and its pairs set in the inspector', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 6 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek(), comp = T.S.doc.peek().compositions[c];
        const scene = (fill: string, x: number) => ({ name: 'Scene', width: comp.width, height: comp.height, fps: comp.fps, duration: 4, background: '#101820', order: ['logo'], layers: { logo: { type: 'shape.ellipse', name: 'Logo', transform: { position: [x, 360] }, props: { size: [200, 200], fill } } } });
        const at = (id: string, inT: number, outT: number, comp2: string, start: number) => ({ type: 'comp', name: id, in: inT, out: outT, transform: { position: [comp.width / 2, comp.height / 2] }, props: { comp: comp2, start } });
        T.commit('setup', [
          { op: 'add', path: '/compositions/sa', value: scene('#E03020', 300) },
          { op: 'add', path: '/compositions/sb', value: scene('#2050E0', 980) },
          { op: 'add', path: `/compositions/${c}/layers/one`, value: at('one', 0, 3, 'sa', 0) },
          { op: 'add', path: `/compositions/${c}/layers/two`, value: at('two', 3, 6, 'sb', 1) },
          { op: 'add', path: `/compositions/${c}/layers/card`, value: { type: 'shape.rect', name: 'card', in: 0, out: 3, transform: { position: [640, 600] }, props: { size: [200, 80], fill: '#FFC857' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'one' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'two' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'card' },
        ]);
      });
      const labels = () => page.evaluate(() => [...document.querySelectorAll('.menu .menu-item .menu-text > span')].map((x) => x.textContent?.trim()));
      const pick = async (label: string) => {
        await page.waitForFunction((l) => [...document.querySelectorAll('.menu .menu-item')].some((x) => x.querySelector('.menu-text > span')?.textContent?.trim() === l), { timeout: 10_000 }, label);
        await page.evaluate((l) => [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((x) => x.querySelector('.menu-text > span')?.textContent?.trim() === l)!.click(), label);
      };
      const menuOn = async (id: string) => {
        const clip = await page.waitForSelector(`.timeline [data-layer="${id}"]`, { timeout: 10_000 });
        const b = (await clip!.boundingBox())!;
        await page.mouse.click(b.x + b.width * 0.5, b.y + b.height / 2, { button: 'right' });
      };
      // between two scenes it is offered
      await menuOn('two');
      await pick('Transition from the shot before…');
      await page.waitForFunction(() => document.querySelectorAll('.menu .menu-item').length > 6, { timeout: 10_000 });
      expect(await labels()).toContain('Morph');
      await pick('Morph');
      await page.waitForFunction(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.two.effects?.length === 1; }, { timeout: 10_000 });
      const two = await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.two; });
      expect(two.effects[0]).toMatchObject({ type: 'fx.morph', props: { from: 'one' } });
      // with its overlap, taken from the second scene's room before its start
      expect(two.in).toBeLessThan(3);
      await page.waitForSelector('.timeline [data-layer="two"] .tr-band', { timeout: 10_000 });
      // its pairs, set in the inspector (the band's click shows its settings)
      await page.click('.timeline [data-layer="two"] .tr-band');
      const field = await page.waitForFunction(() => [...document.querySelectorAll('.inspector .prop')].find((x) => x.textContent?.includes('Pairs'))?.querySelector('input, textarea'), { timeout: 10_000 });
      await (field.asElement() as any).click({ count: 3 });
      await page.keyboard.type('Logo = Logo');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.two.effects[0].props.links === 'Logo = Logo'; }, { timeout: 10_000 });
      // the preview draws it without a word against it
      await page.evaluate(() => (window as any).__tramme.setTime(2.9));
      await new Promise((r) => setTimeout(r, 800));
      expect(p.errors).toEqual([]);
      // between two plain shots it is not offered
      await page.keyboard.press('Escape');
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('more', [{ op: 'add', path: `/compositions/${c}/layers/after`, value: { type: 'shape.rect', name: 'after', in: 3, out: 6, transform: { position: [640, 600] }, props: { size: [200, 80], fill: '#2EC4B6' } } }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'after' }]);
      });
      await menuOn('after');
      await pick('Transition from the shot before…');
      await page.waitForFunction(() => document.querySelectorAll('.menu .menu-item').length > 6, { timeout: 10_000 });
      expect(await labels()).not.toContain('Morph');
    } finally { await p.close(); }
  }, 240_000);
});
