// Help for the expressions in the inspector (plan L16): colours and completion, an error said plainly, a ready-made
// expression, « Convert to keys », and a wire drawn from one property to another. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('the expression editor', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('helps write, explains, offers ready-made ones, bakes and wires', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 2 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'A', props: { size: [100, 100], fill: '#2EC4B6' }, transform: { rotation: { $expr: 't * 10' } } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' },
        ]);
        T.select(['a']);
      });
      await sleep(400);
      const row = '.prop[data-link-address="a.transform.rotation"]';
      await page.waitForSelector(`${row} [data-expr-editor] textarea`);
      expect(await page.$$eval(`${row} .expr-colours .ex-name`, (els) => els.map((e) => e.textContent))).toContain('t');

      // completion under the cursor
      const area = `${row} [data-expr-editor] textarea`;
      await page.click(area);
      await page.$eval(area, (e) => { (e as HTMLTextAreaElement).select(); });
      await page.keyboard.press('Backspace');
      await page.keyboard.type('Math.si');
      await page.waitForSelector(`${row} .expr-complete .ex-opt`);
      expect(await page.$$eval(`${row} .expr-complete .ex-opt`, (els) => els.map((e) => e.textContent))).toEqual(['sign', 'sin', 'sinh']);
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      await page.keyboard.type('(t) * vaue');
      await page.keyboard.down('Control'); await page.keyboard.press('Enter'); await page.keyboard.up('Control');
      await sleep(300);
      const rot = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.a.transform.rotation; });
      expect((await rot()).$expr).toBe('Math.sin(t) * vaue');
      // the error said plainly, with the name it was probably meant to be
      await page.waitForSelector(`${row} [data-expr-problem]`);
      expect(await page.$eval(`${row} [data-expr-problem]`, (e) => e.textContent)).toContain('did you mean “value”');

      // a ready-made expression
      await page.click(`${row} [data-expr-presets]`);
      await page.waitForSelector('.menu .menu-item');
      const items = await page.$$('.menu .menu-item');
      let picked = false;
      for (const it of items) if ((await it.evaluate((e) => e.textContent ?? '')).includes('Turn without end')) { await it.click(); picked = true; break; }
      expect(picked).toBe(true);
      await sleep(300);
      expect((await rot()).$expr).toBe('value + t * 90');
      await page.waitForSelector(`${row} [data-expr-now]`);

      // turned into keys: a straight line, two keys
      await page.click(`${row} [data-expr-bake]`);
      await sleep(300);
      const keys = (await rot()).$k as { t: number; v: number }[];
      expect(keys.map((k) => [k.t, k.v])).toEqual([[0, 0], [2, 180]]);

      // a wire from the opacity to the rotation: the opacity follows it
      await page.click('.prop[data-link-address="a.transform.opacity"] .more');
      await page.waitForSelector('.menu .menu-item');
      for (const it of await page.$$('.menu .menu-item')) if ((await it.evaluate((e) => e.textContent ?? '')).includes('Draw a wire')) { await it.click(); break; }
      await page.waitForSelector('[data-wire]');
      const target = await page.$eval(row, (e) => { const r = e.getBoundingClientRect(); return { x: r.left + 40, y: r.top + 10 }; });
      await page.mouse.move(target.x, target.y);
      await page.mouse.click(target.x, target.y);
      await sleep(300);
      expect(await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.a.transform.opacity; })).toEqual({ $link: 'a.transform.rotation' });
      expect(await page.$('[data-wire]')).toBeNull();
    } finally { await p.close(); }
  }, 120_000);
});
