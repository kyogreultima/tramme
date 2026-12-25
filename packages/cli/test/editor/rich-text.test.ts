// A text in several styles, in the inspector (plan I3): a chosen passage set in bold, the runs kept as words are
// typed, and marks typed in a text made into styles when the setting is on. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('a text in several styles', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('sets a passage in bold, keeps it while typing, and turns typed marks into styles', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en', quickMarks: true })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/t`, value: { type: 'text', name: 'T', transform: { position: [200, 300] }, props: { text: 'make this bold', size: 64 } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 't' },
        ]);
        T.select(['t']);
      });
      const text = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.t.props.text; });
      await page.waitForSelector('.rich-text textarea', { timeout: 15_000 });
      // "this" chosen, then Bold
      await page.evaluate(() => { const a = document.querySelector('.rich-text textarea') as HTMLTextAreaElement; a.focus(); a.setSelectionRange(5, 9); });
      await page.click('.rich-bold');
      await page.waitForFunction(() => { const T = (window as any).__tramme; return Array.isArray(T.S.doc.peek().compositions[T.S.compId.peek()].layers.t.props.text); }, { timeout: 10_000 });
      expect(await text()).toEqual([{ text: 'make ' }, { text: 'this', style: { weight: 700 } }, { text: ' bold' }]);
      expect(await page.evaluate(() => document.querySelector('.rich-preview span[style*="font-weight"]')?.textContent)).toBe('this');
      // typed at the start: the bold word stays bold
      await page.evaluate(() => { const a = document.querySelector('.rich-text textarea') as HTMLTextAreaElement; a.focus(); a.setSelectionRange(0, 0); });
      await page.keyboard.type('Now ');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => { const T = (window as any).__tramme; const v = T.S.doc.peek().compositions[T.S.compId.peek()].layers.t.props.text; return Array.isArray(v) && v[0].text.startsWith('Now'); }, { timeout: 10_000 });
      expect(await text()).toEqual([{ text: 'Now make ' }, { text: 'this', style: { weight: 700 } }, { text: ' bold' }]);
      // a new plain text with marks typed: styles once the text is left
      await page.evaluate(() => { const T = (window as any).__tramme, c = T.S.compId.peek(); T.commit('plain', [{ op: 'replace', path: `/compositions/${c}/layers/t/props/text`, value: '' }]); });
      await page.waitForFunction(() => (document.querySelector('.rich-text textarea') as HTMLTextAreaElement).value === '', { timeout: 10_000 });
      await page.click('.rich-text textarea');
      await page.keyboard.type('A **big** day');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => { const T = (window as any).__tramme; return Array.isArray(T.S.doc.peek().compositions[T.S.compId.peek()].layers.t.props.text); }, { timeout: 10_000 });
      expect(await text()).toEqual([{ text: 'A ' }, { text: 'big', style: { weight: 700 } }, { text: ' day' }]);
    } finally { await p.close(); }
  }, 180_000);
});
