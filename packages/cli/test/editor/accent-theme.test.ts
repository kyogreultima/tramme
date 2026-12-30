// The accent colour and high contrast in the editor (plan S11.3): the accent chosen takes its dark or light shade as
// the theme changes, from the first paint; high contrast keeps its own and says so. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('the accent colour', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('follows the theme, and high contrast keeps its own', async () => {
    const p = await openProject(editor.url);
    try {
      const { page } = p;
      await page.evaluate(() => {
        const k = 'tramme.preferences';
        localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) ?? '{}'), theme: 'studio', accent: 'blue', language: 'en' }));
      });
      await page.evaluateOnNewDocument(() => { document.addEventListener('DOMContentLoaded', () => { (window as any).__accentFirst = document.documentElement.style.getPropertyValue('--accent'); }); });
      await p.open();
      expect(await page.evaluate(() => (window as any).__accentFirst)).toBe('#6aa8ff');
      const accent = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
      await page.evaluate(() => (window as any).__tramme.setPrefs({ theme: 'paper' }));
      await page.waitForFunction(() => document.documentElement.dataset.theme === 'paper');
      expect(await accent()).toBe('#1f62c4');
      await page.evaluate(() => (window as any).__tramme.setPrefs({ theme: 'contrast' }));
      await page.waitForFunction(() => document.documentElement.dataset.theme === 'contrast');
      expect(await accent()).toBe('#ffd400');
      expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(0, 0, 0)');
      await page.keyboard.down('Control'); await page.keyboard.press(','); await page.keyboard.up('Control');
      await page.waitForSelector('.modal-body.settings');
      const nav = await page.$$('.set-nav-item');
      const names = await Promise.all(nav.map((n) => n.evaluate((e) => e.textContent ?? '')));
      await nav[names.findIndex((n) => n.includes('Appearance'))].click();
      await page.waitForSelector('[data-set-pref="accent"]');
      expect(await page.$eval('[data-set-pref="accent"]', (e) => e.textContent)).toContain('keeps its own yellow');
      expect(await page.$$eval('.theme-card', (cards) => cards.map((c) => c.getAttribute('data-theme-preview')))).toContain('contrast');
    } finally {
      await p.close();
    }
  }, 180_000);
});
