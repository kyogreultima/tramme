// The project's variables in the editor (plan I13): added where the composition is set, its sample shown in a text
// that reads it while it has no value, its value in its place once given. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('the project\'s variables', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('adds one, shows its sample in a text, then its value', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [{ op: 'add', path: `/compositions/${c}/layers/t`, value: { type: 'text', name: 'T', transform: { position: [200, 300] }, props: { text: 'Hello {{value}}', size: 64 } } }, { op: 'add', path: `/compositions/${c}/order/-`, value: 't' }]);
        T.select([]);
      });
      await page.waitForFunction(() => [...document.querySelectorAll('.variables button')].some((b) => b.textContent?.includes('Add a variable')), { timeout: 15_000 });
      await page.evaluate(() => ([...document.querySelectorAll('.variables button')].find((b) => b.textContent?.includes('Add a variable')) as HTMLElement).click());
      await page.waitForFunction(() => document.querySelectorAll('.variable-row:not(.head)').length === 1, { timeout: 10_000 });
      const vars = () => page.evaluate(() => (window as any).__tramme.S.doc.peek().meta.variables);
      expect(await vars()).toEqual({ value: '' });
      // its sample, typed in its third box
      const type = async (col: number, s: string) => {
        await page.evaluate((c) => { const i = document.querySelectorAll('.variable-row:not(.head) input')[c] as HTMLInputElement; i.focus(); i.select(); }, col);
        await page.keyboard.type(s);
        await page.keyboard.press('Enter');
      };
      await type(2, 'Ada');
      await page.waitForFunction(() => (window as any).__tramme.S.doc.peek().meta.variables?.value?.sample === 'Ada', { timeout: 10_000 });
      // the preview reads the sample in the text while the variable has no value
      const shown = () => page.evaluate(() => { const T = (window as any).__tramme, r = T.preview.renderer; return r?.evaluator?.frame(0, T.S.compId.peek()).layers.find((l: any) => l.id === 't')?.props.text ?? null; });
      await page.waitForFunction(() => (window as any).__tramme.preview.renderer?.evaluator, { timeout: 15_000 });
      await new Promise((r) => setTimeout(r, 500));
      expect(await shown()).toBe('Hello Ada');
      await type(1, 'Grace');
      await page.waitForFunction(() => (window as any).__tramme.S.doc.peek().meta.variables?.value?.value === 'Grace', { timeout: 10_000 });
      expect(await vars()).toEqual({ value: { value: 'Grace', sample: 'Ada' } });
      await new Promise((r) => setTimeout(r, 500));
      expect(await shown()).toBe('Hello Grace');
      await page.evaluate(() => (window as any).__tramme.undo());
      expect(await vars()).toEqual({ value: { sample: 'Ada' } });
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
