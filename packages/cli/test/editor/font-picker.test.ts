// Choosing a font in the inspector (plan I4): the project's fonts shown in their own face, a favourite marked, a
// font chosen and remembered, and the catalogue searched by the letters typed. Contributors without Chrome skip it.

import fs from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const inter = fs.readFileSync(new URL('../../../../examples/launch-film/assets/fonts/Inter.ttf', import.meta.url)).toString('base64');
const caveat = `data:font/woff2;base64,${fs.readFileSync(new URL('../../../../plugins/handmade/Caveat-Medium.woff2', import.meta.url)).toString('base64')}`;

describe.skipIf(!CHROME)('the font picker', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('shows, marks, chooses and searches fonts', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate((src) => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: '/assets/cav', value: { type: 'font', src, family: 'Caveat', name: 'Caveat' } },
          { op: 'add', path: `/compositions/${c}/layers/t`, value: { type: 'text', name: 'T', transform: { position: [200, 300] }, props: { text: 'Hello', size: 64 } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 't' },
        ]);
        T.select(['t']);
      }, caveat);
      await page.waitForSelector('.font-current', { timeout: 15_000 });
      await page.click('.font-current');
      await page.waitForSelector('.font-picker .font-row', { timeout: 10_000 });
      // the project's font, in its own face
      expect(await page.evaluate(() => document.querySelector('.font-head')?.textContent)).toBe('In the project');
      expect(await page.evaluate(() => getComputedStyle(document.querySelector('.font-row .font-pick')!).fontFamily)).toMatch(/Caveat/);
      // marked as a favourite
      await page.click('.font-row .font-star');
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}').fontFavourites?.includes('Caveat'), { timeout: 10_000 });
      // chosen: the layer's font, and the recent list
      await page.click('.font-row .font-pick');
      await page.waitForFunction(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.t.props.font === 'cav'; }, { timeout: 10_000 });
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}').fontRecent[0])).toBe('Caveat');
      // the catalogue searched by Cyrillic letters: families that have them
      await page.click('.font-current');
      await page.waitForSelector('.font-search', { timeout: 10_000 });
      await page.type('.font-search', 'Жж');
      await page.waitForFunction(() => document.querySelectorAll('.font-picker .font-row').length > 3, { timeout: 20_000 });
      const samples = await page.evaluate(() => [...document.querySelectorAll('.font-picker .font-sample')].map((e) => e.textContent ?? ''));
      expect(samples.length).toBeGreaterThan(3);
      // a font file dropped on the picker: imported under its own family name, and chosen
      await page.evaluate((b64) => {
        const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), dt = new DataTransfer();
        dt.items.add(new File([bytes], 'some-file-name.ttf', { type: 'font/ttf' }));
        document.querySelector('.font-drop')!.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
      }, inter);
      await page.waitForFunction(() => { const T = (window as any).__tramme, d = T.S.doc.peek(), f = d.compositions[T.S.compId.peek()].layers.t.props.font; return f && f !== 'cav' && d.assets[f]?.family === 'Inter'; }, { timeout: 20_000 });
      // a font whose file is missing says so
      await page.evaluate(() => { const T = (window as any).__tramme, c = T.S.compId.peek(); T.commit('gone', [{ op: 'add', path: '/assets/gone', value: { type: 'font', src: 'assets/no-such-font.ttf', family: 'Gone' } }, { op: 'replace', path: `/compositions/${c}/layers/t/props/font`, value: 'gone' }]); });
      await page.waitForSelector('.font-missing', { timeout: 20_000 });
    } finally { await p.close(); }
  }, 180_000);
});
