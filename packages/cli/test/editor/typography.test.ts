// Typography as you type (plan I10): in a project in French, a text typed gets its thin spaces and quotes, and one
// Ctrl+Z gives back the text as it was typed. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('typography as you type', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('sets French as it is typed, one undo away from what was typed', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      // the project's language chosen where the composition is set (nothing chosen)
      await page.evaluate(() => (window as any).__tramme.select([]));
      await page.waitForFunction(() => [...document.querySelectorAll('.inspector .prop')].some((x) => x.textContent?.includes('Project language')), { timeout: 10_000 });
      await page.evaluate(() => { const row = [...document.querySelectorAll('.inspector .prop')].find((x) => x.textContent?.includes('Project language'))!; (row.querySelector('button, select') as HTMLElement).click(); });
      await page.waitForFunction(() => [...document.querySelectorAll('.menu-item')].some((b) => b.textContent?.includes('Français')), { timeout: 10_000 });
      await page.evaluate(() => ([...document.querySelectorAll('.menu-item')].find((b) => b.textContent?.includes('Français')) as HTMLElement).click());
      await page.waitForFunction(() => (window as any).__tramme.S.doc.peek().meta.lang === 'fr', { timeout: 10_000 });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [{ op: 'add', path: `/compositions/${c}/layers/t`, value: { type: 'text', name: 'T', transform: { position: [200, 300] }, props: { text: 'x', size: 64 } } }, { op: 'add', path: `/compositions/${c}/order/-`, value: 't' }]);
        T.select(['t']);
      });
      const text = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.t.props.text; });
      await page.waitForSelector('.rich-text textarea', { timeout: 15_000 });
      await page.evaluate(() => { const a = document.querySelector('.rich-text textarea') as HTMLTextAreaElement; a.focus(); a.select(); });
      await page.keyboard.type('Bonjour ! "Oui"');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => { const T = (window as any).__tramme; return String(T.S.doc.peek().compositions[T.S.compId.peek()].layers.t.props.text).includes('«'); }, { timeout: 10_000 });
      expect(await text()).toBe('Bonjour\u202F! «\u00A0Oui\u00A0»');
      await page.evaluate(() => (window as any).__tramme.undo());
      expect(await text()).toBe('Bonjour ! "Oui"');
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
