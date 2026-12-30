// "Ask…" on a layer, in the real editor (plan R6.1): the usual gestures happen at once without a model (length,
// colour from the project's colours, repeat), and the requests for the assistant wait for one, the box then
// saying the message is about that layer alone. Contributors without Chrome skip it.

import type { Page } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const layer = (page: Page) => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.title; });
const ask = async (page: Page, ...path: string[]) => {
  await page.click('.tree-row[data-layer="title"]', { button: 'right' });
  for (const label of ['Demander…', ...path]) {
    await page.waitForSelector('.menu-item', { timeout: 5000 });
    const ok = await page.evaluate((text) => { const b = [...document.querySelectorAll<HTMLButtonElement>('.menu-item')].find((x) => x.querySelector('.menu-text > span')?.textContent?.trim() === text); if (b && !b.disabled) b.click(); return b ? (b.disabled ? 'disabled' : 'ok') : 'none'; }, label);
    if (ok !== 'ok') return ok;
    await sleep(200);
  }
  return 'ok';
};

describe.skipIf(!CHROME)('Ask… on a layer', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('does the usual gestures at once and keeps a request to the layer', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ view: 'atelier', language: 'fr' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('add', [
          { op: 'add', path: '/tokens/accent', value: { type: 'color', value: '#e4572e' } },
          { op: 'add', path: `/compositions/${c}/layers/title`, value: { type: 'text', name: 'Titre', in: 1, transform: { position: [640, 360] }, props: { text: 'Bonjour', color: '#ffffff' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'title' },
        ]);
      });
      await page.evaluate(() => { document.querySelector<HTMLElement>('[data-tour="left-tab-layers"]')?.click(); });
      await page.waitForSelector('.tree-row[data-layer="title"]', { timeout: 10_000 });
      // the length: two seconds from where it starts, one undo
      expect(await ask(page, 'Durée', '2 s')).toBe('ok');
      expect((await layer(page)).out).toBe(3);
      // the colour, from the project's colours
      expect(await ask(page, 'Couleur', 'accent')).toBe('ok');
      expect((await layer(page)).props.color).toBe('@accent');
      // repeated
      expect(await ask(page, 'Répéter')).toBe('ok');
      expect(await page.evaluate(() => { const T = (window as any).__tramme; return T.S.selection.peek()[0] !== 'title'; })).toBe(true);
      await page.evaluate(() => { const T = (window as any).__tramme; T.undo(); T.select(['title']); });
      // with no assistant, its requests wait
      expect(await ask(page, 'Rends-le plus lisible')).toBe('disabled');
      await page.keyboard.press('Escape');
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 300_000);
});
