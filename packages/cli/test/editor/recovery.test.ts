// Nothing lost when a tab closes (plan S13.2): a change made a moment before the tab is killed, and words typed in a
// field not yet left, come back at the next opening as one step, then reach the server; words given up with Escape do
// not. Contributors without Chrome skip it.

import type { Page } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('a tab that closes', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('loses neither the last change nor the words being typed', async () => {
    const p = await openProject(editor.url);
    const browser = p.page.browser();
    let page: Page = p.page;
    /** the tab killed: its page crashes on the spot, nothing more runs in it, as when a computer goes off */
    const kill = async () => {
      const cdp = await page.createCDPSession();
      // the page is gone before it can answer
      void cdp.send('Page.crash').catch(() => {});
      await sleep(500);
      await Promise.race([page.close({ runBeforeUnload: false }).catch(() => {}), sleep(3000)]);
    };
    const reopen = async () => {
      page = await browser.newPage();
      await page.setViewport({ width: 1400, height: 900 });
      await page.goto(`${editor.url}/p/${p.id}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => (window as any).__tramme?.S.doc.value && document.querySelector('canvas'), { timeout: 60_000 });
      await sleep(1200);
    };
    const serverDoc = async () => (await (await fetch(`${editor.url}/api/projects/${p.id}/files/document.tramme.json`)).json()) as { root: string; compositions: Record<string, { layers: Record<string, { props?: { text?: string } }> }> };
    const textOnServer = async () => { const d = await serverDoc(); return d.compositions[d.root].layers.words?.props?.text; };
    try {
      await page.evaluate(() => (window as any).__tramme.setPrefs({ view: 'atelier', language: 'en' }));
      // a change, the tab killed before its save could leave
      // kept in the same moment as the change, before anything else runs on the page
      expect(await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek(), before = performance.getEntriesByName('tramme:kept').length;
        const ok = T.commit('add', [
          { op: 'add', path: `/compositions/${c}/layers/words`, value: { type: 'text', name: 'Words', props: { text: 'Hi' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'words' },
        ]);
        return { ok, kept: performance.getEntriesByName('tramme:kept').length > before };
      })).toEqual({ ok: true, kept: true });
      await kill();
      expect(await textOnServer()).toBeUndefined();
      await sleep(1500);
      expect(await textOnServer()).toBeUndefined();
      await reopen();
      expect(await page.evaluate(() => { const S = (window as any).__tramme.S; return S.doc.value.compositions[S.doc.value.root].layers.words?.props?.text; })).toBe('Hi');
      expect(await page.evaluate(() => (window as any).__tramme.S.toasts.value.map((x: { text: string }) => x.text).join(' '))).toContain('are back');
      await page.waitForFunction(() => (window as any).__tramme.S.save.value === 'saved', { timeout: 10_000 });
      expect(await textOnServer()).toBe('Hi');

      // words typed in the text field, the field not left yet
      await page.evaluate(() => (window as any).__tramme.select(['words']));
      const field = await page.waitForSelector('[data-link-address="words.text"] textarea');
      await field!.click({ count: 3 });
      await page.keyboard.type('Bonjour à tous', { delay: 30 });
      // the last words kept a moment after the last key
      await page.waitForFunction((id) => (localStorage.getItem(`tramme.unsaved.${id}`) ?? '').includes('Bonjour à tous'), { timeout: 3000 }, p.id);
      await kill();
      await reopen();
      expect(await page.evaluate(() => { const S = (window as any).__tramme.S; return S.doc.value.compositions[S.doc.value.root].layers.words.props.text; })).toBe('Bonjour à tous');
      await page.waitForFunction(() => (window as any).__tramme.S.save.value === 'saved', { timeout: 10_000 });
      expect(await textOnServer()).toBe('Bonjour à tous');

      // words given up with Escape: nothing to bring back
      await page.evaluate(() => (window as any).__tramme.select(['words']));
      const again = await page.waitForSelector('[data-link-address="words.text"] textarea');
      await again!.click({ count: 3 });
      await page.keyboard.type('Oublié', { delay: 30 });
      await sleep(500);
      await page.keyboard.press('Escape');
      await sleep(600);
      await kill();
      await reopen();
      expect(await page.evaluate(() => { const S = (window as any).__tramme.S; return S.doc.value.compositions[S.doc.value.root].layers.words.props.text; })).toBe('Bonjour à tous');
      expect(await page.evaluate(() => (window as any).__tramme.S.toasts.value.map((x: { text: string }) => x.text).join(' '))).not.toContain('are back');
    } finally {
      await browser.close();
      await fetch(`${editor.url}/api/projects/${p.id}`, { method: 'DELETE', headers: { origin: editor.url } }).catch(() => {});
    }
  }, 240_000);
});
