// The captions corrected as in a word processor (plan I9): a row retyped keeps its words' times, a cut at the
// caret starts a new caption, a replace changes every place; each change a new version of the transcript that
// undo takes back. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const transcript = { version: 1, duration: 4, language: 'fr', words: ['le', 'chat', 'noir', 'dort.', 'Le', 'chien', 'joue', 'dehors.'].map((w, i) => ({ w, s: i * 0.5, e: i * 0.5 + 0.4 })) };

describe.skipIf(!CHROME)('the captions editor', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('retypes, cuts and replaces, each change one undo', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate((tr) => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: '/assets/words', value: { type: 'json', src: `data:application/json,${encodeURIComponent(JSON.stringify(tr))}`, name: 'Words' } },
          { op: 'add', path: `/compositions/${c}/layers/cap`, value: { type: 'captions', name: 'Captions', transform: { position: [640, 600] }, props: { transcript: 'words', maxWords: 4, maxChars: 40 } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'cap' },
        ]);
        T.select(['cap']);
      }, transcript);
      const row = await page.waitForSelector('[data-layer="cap"]');
      await row!.click({ button: 'right' });
      await page.waitForFunction(() => [...document.querySelectorAll('.menu-item')].some((b) => b.textContent?.includes('Correct the captions')), { timeout: 10_000 });
      await page.evaluate(() => ([...document.querySelectorAll('.menu-item')].find((b) => b.textContent?.includes('Correct the captions')) as HTMLElement).click());
      await page.waitForFunction(() => document.querySelectorAll('.captions-row').length === 2, { timeout: 15_000 });
      const read = () => page.evaluate(async () => { const T = (window as any).__tramme, a = T.S.doc.peek().assets.words; const r = await fetch(new URL(a.src, new URL(T.S.docUrl.peek(), location.href))); return { src: a.src, tr: await r.json() }; });
      // the first row retyped: its words keep their times
      await page.evaluate(() => { const i = document.querySelector<HTMLInputElement>('.captions-row .words')!; i.focus(); i.value = 'Le chat noir dort.'; i.blur(); });
      await page.waitForFunction(() => !(window as any).__tramme.S.doc.peek().assets.words.src.startsWith('data:'), { timeout: 15_000 });
      let now = await read();
      expect(now.src).toMatch(/^assets\/transcripts\/words\.[a-z0-9]+\.json$/);
      expect(now.tr.words.slice(0, 4).map((w: any) => [w.w, w.s])).toEqual([['Le', 0], ['chat', 0.5], ['noir', 1], ['dort.', 1.5]]);
      // a cut before "chien": three captions
      await page.evaluate(() => { const i = document.querySelectorAll<HTMLInputElement>('.captions-row .words')[1]; i.focus(); i.setSelectionRange(3, 3); (i.parentElement!.querySelector('[title="Cut the caption here"]') as HTMLElement).click(); });
      await page.waitForFunction(() => document.querySelectorAll('.captions-row').length === 3, { timeout: 15_000 });
      const saved = (src: string) => page.waitForFunction((s) => (window as any).__tramme.S.doc.peek().assets.words.src !== s, { timeout: 15_000 }, src);
      await saved(now.src);
      now = await read();
      expect(now.tr.words[5]).toMatchObject({ w: 'chien', br: true });
      // replace everywhere
      await page.type('.captions-find input:first-child', 'chat');
      await page.type('.captions-find input:nth-child(2)', 'matou');
      await page.evaluate(() => ([...document.querySelectorAll('.captions-find button')].find((b) => b.textContent?.includes('Replace all')) as HTMLElement).click());
      await page.waitForFunction(() => [...document.querySelectorAll<HTMLInputElement>('.captions-row .words')].some((i) => i.value.includes('matou')), { timeout: 15_000 });
      await saved(now.src);
      now = await read();
      expect(now.tr.words[1]).toMatchObject({ w: 'matou', s: 0.5 });
      // undo: the version before
      const before = now.src;
      await page.evaluate(() => (window as any).__tramme.undo());
      const after = await page.evaluate(() => (window as any).__tramme.S.doc.peek().assets.words.src);
      expect(after).not.toBe(before);
      expect(after).toMatch(/^assets\/transcripts\//);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
