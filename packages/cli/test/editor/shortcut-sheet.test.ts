// The shortcut sheet in the editor (plan S9.1): ? opens it, it searches as one types, the help menu opens it too, and
// printed it is the one thing on the page. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('the shortcut sheet', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('opens on ?, searches, opens from the help, prints alone', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.click('.viewport');
      await page.keyboard.type('?');
      await page.waitForSelector('[data-shortcut-sheet]');
      expect(await page.$$eval('[data-sheet-group]', (els) => els.map((e) => e.getAttribute('data-sheet-group')))).toEqual(['layer', 'arrange', 'edit', 'view', 'tool', 'timeline']);
      expect(await page.$eval('[data-sheet-command="undo"] kbd', (e) => e.textContent)).toMatch(/Z/);
      await page.keyboard.type('undo');
      await page.waitForFunction(() => document.querySelectorAll('[data-sheet-command]').length === 1);
      expect(await page.$eval('[data-sheet-command]', (e) => e.getAttribute('data-sheet-command'))).toBe('undo');

      // printed: the sheet alone on the page
      await page.evaluate(() => document.body.classList.add('printing-sheet'));
      await page.emulateMediaType('print');
      const shown = await page.evaluate(() => [...document.body.children].filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.className));
      expect(shown).toEqual(['modal-back']);
      await page.emulateMediaType(undefined);
      await page.evaluate(() => document.body.classList.remove('printing-sheet'));

      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('[data-shortcut-sheet]'));
      // from the help menu
      await page.click('[data-tour="help"]');
      await page.waitForSelector('.menu-item');
      const items = await page.$$('.menu-item');
      const names = await Promise.all(items.map((i) => i.evaluate((e) => e.textContent ?? '')));
      await items[names.findIndex((n) => n.includes('Keyboard shortcuts'))].click();
      await page.waitForSelector('[data-shortcut-sheet]');
    } finally {
      await p.close();
    }
  }, 180_000);
});
