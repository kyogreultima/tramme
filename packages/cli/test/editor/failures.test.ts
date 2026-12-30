// When a turn fails, in the real editor (plan R7): the failure told in three sentences with a button that sends the
// message again; a page closed during a turn offers it again at the next opening; a proposal the film no longer
// takes is told as such. Contributors without Chrome skip it.

import type { Page } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const last = (page: Page) => page.evaluate(() => { const it = (window as any).__tramme.chat.peek().at(-1); return { text: it?.text as string, failure: it?.failure }; });

describe.skipIf(!CHROME)('a turn that fails', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('says what happened, what is kept and what to do, and offers it again', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 800 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ view: 'studio', language: 'fr' })); });
      await p.open();
      // no assistant here: the turn fails at once, told in three sentences, with the message to send again
      await page.evaluate(() => (window as any).__tramme.send('Rends le titre plus grand'));
      await page.waitForFunction(() => !!(window as any).__tramme.chat.peek().at(-1)?.failure, { timeout: 20_000 });
      const failed = await last(page);
      expect(failed.failure).toEqual({ kind: 'other', again: 'Rends le titre plus grand' });
      expect(failed.text.split('\n\n')[0]).toMatch(/^Le tour de l’assistant s’est arrêté sur une erreur\. Votre film est tel que vous l’avez laissé.*\. Renvoyez le message/);
      await page.waitForSelector('[data-failure-again="other"]', { timeout: 10_000 });
      expect(await page.$eval('[data-failure-again="other"]', (b) => b.textContent)).toBe('Renvoyer');
      // the page closed in the middle of a turn: the next opening offers the message again
      await page.evaluate(() => {
        const T = (window as any).__tramme;
        localStorage.setItem('tramme.turn', JSON.stringify({ project: T.S.project.peek().id, chat: T.chatId.peek(), text: 'Ajoute un fondu', at: Date.now() - 60_000 }));
      });
      await sleep(1500);
      await page.reload({ waitUntil: 'networkidle2' });
      await page.waitForFunction(() => (window as any).__tramme?.chat.peek().at(-1)?.failure?.kind === 'closed', { timeout: 30_000 });
      const closed = await last(page);
      expect(closed.failure).toEqual({ kind: 'closed', again: 'Ajoute un fondu' });
      expect(closed.text).toMatch(/^La page a été fermée pendant que l’assistant travaillait\. Votre message est gardé/);
      await page.waitForSelector('[data-failure-again="closed"]', { timeout: 10_000 });
      expect(await page.$eval('[data-failure-again="closed"]', (b) => b.textContent)).toBe('Reprendre');
      expect(await page.evaluate(() => localStorage.getItem('tramme.turn'))).toBe(null);
      // a proposal the film no longer takes: told, kept
      await page.evaluate(() => {
        const T = (window as any).__tramme, at = `/compositions/${T.S.compId.peek()}`;
        const ops = [{ op: 'replace', path: `${at}/layers/gone/props/text`, value: 'x' }];
        T.chat.value = [...T.chat.peek(), { id: 'pc', role: 'assistant', proposal: { id: 'px', label: 'Plus grand', count: 1, status: 'pending', lines: ['texte'], ops } }];
        T.S.proposal.value = { id: 'px', label: 'Plus grand', status: 'pending', ops };
      });
      await page.waitForSelector('.take .take-actions .btn.primary, .take .btn.primary', { timeout: 10_000 });
      await page.click('.take .btn.primary');
      await page.waitForFunction(() => (window as any).__tramme.chat.peek().at(-1)?.failure?.kind === 'changed', { timeout: 10_000 });
      expect((await last(page)).text).toMatch(/^Le film a changé pendant que l’assistant travaillait.*Sa proposition en attente est gardée/);
      expect(await page.evaluate(() => (window as any).__tramme.S.proposal.peek().status)).toBe('pending');
    } finally { await p.close(); }
  }, 300_000);
});
