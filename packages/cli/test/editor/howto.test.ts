// "How do I…" in the editor (plan S9.2): opened from the help menu, searched in French while the editor speaks English,
// an answer naming the person's key, and its button taking them there (the export panel, a command run).
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('how do I', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('finds, answers with the keys set, and takes the person there', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en', shortcuts: { profile: 'tramme', keys: { marker: 'Shift+M' } } })); });
      await p.open();
      const openHowTo = async () => {
        await page.click('[data-tour="help"]');
        await page.waitForSelector('.menu-item');
        const items = await page.$$('.menu-item');
        const names = await Promise.all(items.map((i) => i.evaluate((e) => e.textContent ?? '')));
        await items[names.findIndex((n) => n.includes('How do I'))].click();
        await page.waitForSelector('[data-howto]');
        // the words typed go to its search
        await page.waitForFunction(() => document.activeElement === document.querySelector('[data-howto] input'));
      };
      await openHowTo();
      expect(await page.$$eval('[data-howto-item]', (els) => els.length)).toBeGreaterThanOrEqual(60);
      // in French, without its accents
      await page.keyboard.type('marquer moment');
      await page.waitForFunction(() => document.querySelector('[data-howto-item]')?.getAttribute('data-howto-item') === 'marker');
      await page.click('[data-howto-item="marker"] .howto-q');
      const answer = await page.$eval('[data-howto-item="marker"] .howto-a p', (e) => e.textContent ?? '');
      expect(answer).toMatch(/Shift/);
      expect(answer).toContain('Add a marker');
      // Show me: the marker made at the playhead
      await page.click('[data-howto-item="marker"] [data-howto-go]');
      await page.waitForFunction(() => { const T = (window as any).__tramme; return (T.S.doc.peek().compositions[T.S.compId.peek()].markers ?? []).length === 1; });

      // the export question takes the person to the export panel
      await openHowTo();
      await page.keyboard.type('video file');
      await page.waitForSelector('[data-howto-item="export"]');
      await page.click('[data-howto-item="export"] .howto-q');
      await page.click('[data-howto-item="export"] [data-howto-go]');
      await page.waitForSelector('.export-pop');

      // the common problems: a cause and what to do, and the way to the setting that helps
      await page.keyboard.press('Escape');
      await page.click('[data-tour="help"]');
      await page.waitForSelector('.menu-item');
      const items = await page.$$('.menu-item');
      const names = await Promise.all(items.map((i) => i.evaluate((e) => e.textContent ?? '')));
      await items[names.findIndex((n) => n.includes('Common problems'))].click();
      await page.waitForSelector('[data-howto="problems"]');
      expect(await page.$$eval('[data-howto-item]', (els) => els.length)).toBeGreaterThanOrEqual(10);
      await page.click('[data-howto-item="stutter"] .howto-q');
      expect(await page.$eval('[data-howto-item="stutter"] .howto-a', (e) => e.textContent ?? '')).toContain('Heavy');
      await page.click('[data-howto-item="stutter"] [data-howto-go]');
      await page.waitForSelector('.modal-body.settings', { timeout: 10_000 });
    } finally {
      await p.close();
    }
  }, 180_000);
});
