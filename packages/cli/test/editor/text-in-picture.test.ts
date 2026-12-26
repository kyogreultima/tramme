// Writing in the picture (plan K6), with a real keyboard: a double click on a text puts a field over it, at 50 %,
// 100 % and 200 % zoom and on a turned layer; typing, a new line and a style on a chosen passage are kept by Escape in
// one change; a linked text writes in its source. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('writing in the picture', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('writes in a text at three zooms and on a turned layer, styles a passage, writes in a linked text\'s source', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek(), add = (id: string, v: unknown) => ({ op: 'add', path: `/compositions/${c}/layers/${id}`, value: v });
        T.commit('setup', [
          add('t', { type: 'text', name: 'T', transform: { position: [640, 360] }, props: { text: 'Hi', size: 80, align: 'center', baseline: 'middle' } }),
          add('r', { type: 'text', name: 'R', transform: { position: [900, 400], rotation: 30 }, props: { text: 'Turn', size: 60, align: 'center', baseline: 'middle' } }),
          add('l', { type: 'text', name: 'L', transform: { position: [400, 600] }, props: { text: { $link: 't.text' }, size: 40, align: 'center', baseline: 'middle' } }),
          ...['t', 'r', 'l'].map((id) => ({ op: 'add', path: `/compositions/${c}/order/-`, value: id })),
        ]);
        T.select([]);
      });
      await sleep(500);
      const text = (id: string) => page.evaluate((id) => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers[id].props.text; }, id);
      const centreOf = (id: string) => page.evaluate((id) => {
        const T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()], r = document.querySelector('.stage svg.overlay')!.getBoundingClientRect();
        const pos = c.layers[id].transform.position;
        return { x: r.x + (pos[0] / c.width) * r.width, y: r.y + (pos[1] / c.height) * r.height };
      }, id);
      const zoomTo = async (label: string) => {
        await page.click('.toolbar .zoom');
        await page.waitForFunction((l) => [...document.querySelectorAll('.menu-item')].some((b) => b.textContent?.trim().startsWith(l)), { timeout: 10_000 }, label);
        await page.evaluate((l) => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.trim().startsWith(l))!).click(), label);
        await sleep(400);
      };
      // where the field sits against the layer's box on the screen
      const fieldFits = (id: string) => page.evaluate((id) => {
        const f = document.querySelector('.text-in-picture')!.getBoundingClientRect(), T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()];
        const r = document.querySelector('.stage svg.overlay')!.getBoundingClientRect(), pos = c.layers[id].transform.position;
        return { dx: Math.abs(f.x + f.width / 2 - (r.x + (pos[0] / c.width) * r.width)), w: f.width };
      }, id);
      for (const [zoom, word] of [['50', 'Half'], ['100', 'Whole'], ['200', 'Twice']] as const) {
        await zoomTo(`${zoom} %`);
        const at = await centreOf('t');
        // a word of the text, at the frame's middle, in view at every zoom
        await page.mouse.click(at.x, at.y + 4, { count: 1 });
        await page.mouse.click(at.x, at.y + 4, { count: 2 });
        await page.waitForSelector('.text-in-picture', { timeout: 10_000 });
        const fit = await fieldFits('t');
        expect(fit.dx).toBeLessThan(fit.w);
        // all of it chosen on opening: typed over
        await page.keyboard.type(word);
        await page.keyboard.press('Enter');
        await page.keyboard.type('line');
        await page.keyboard.press('Escape');
        await sleep(300);
        expect(await page.$('.text-in-picture')).toBeNull();
        expect(await text('t')).toBe(`${word}\nline`);
        // one change
        await page.evaluate(() => (window as any).__tramme.undo());
        expect(await text('t')).toBe(zoom === '50' ? 'Hi' : zoom === '100' ? 'Half\nline' : 'Whole\nline');
        await page.keyboard.down('Control'); await page.keyboard.down('Shift'); await page.keyboard.press('z'); await page.keyboard.up('Shift'); await page.keyboard.up('Control');
        await sleep(200);
      }
      await zoomTo('Fit');
      // a turned layer: the field turned with it; a passage chosen and set in bold
      const r = await centreOf('r');
      await page.mouse.click(r.x, r.y); await page.mouse.click(r.x, r.y, { count: 2 });
      await page.waitForSelector('.text-in-picture', { timeout: 10_000 });
      const turned = await page.evaluate(() => getComputedStyle(document.querySelector('.text-in-picture')!).transform);
      const [a, b] = turned.replace(/^matrix\(|\)$/g, '').split(',').map(Number);
      expect(Math.round((Math.atan2(b, a) * 180) / Math.PI)).toBe(30);
      await page.keyboard.type('Bold word');
      await page.evaluate(() => { const el = document.querySelector('.text-in-picture') as HTMLTextAreaElement; el.setSelectionRange(0, 4); });
      await page.click('.rich-tools.in-picture .rich-bold');
      await sleep(150);
      await page.keyboard.press('Escape');
      await sleep(300);
      expect(await text('r')).toEqual([{ text: 'Bold', style: { weight: 700 } }, { text: ' word' }]);
      // the linked text writes in its source
      const l = await centreOf('l');
      await page.mouse.click(l.x, l.y); await page.mouse.click(l.x, l.y, { count: 2 });
      await page.waitForSelector('.text-in-picture', { timeout: 10_000 });
      expect(await page.evaluate(() => (window as any).__tramme.S.selection.peek())).toEqual(['t']);
      await page.keyboard.press('Escape');
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 240_000);
});
