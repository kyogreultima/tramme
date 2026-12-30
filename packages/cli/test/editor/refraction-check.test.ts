// The refractive glass on a computer where it was found slow (plan S11.1): the frosted look stays, the appearance
// settings say why, and "Measure again" bends the picture again and weighs its frames anew.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('the glass on a slow computer', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('stays frosted, says why, and measures again on demand', async () => {
    const p = await openProject(editor.url);
    try {
      const { page } = p;
      await page.evaluate(() => {
        const k = 'tramme.preferences';
        localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) ?? '{}'), theme: 'liquid-glass', language: 'en' }));
        localStorage.setItem('tramme.refraction', 'slow');
      });
      await p.open();
      const bent = () => page.evaluate(() => 'refraction' in document.documentElement.dataset);
      expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('liquid-glass');
      expect(await bent()).toBe(false);
      await page.keyboard.down('Control'); await page.keyboard.press(','); await page.keyboard.up('Control');
      await page.waitForSelector('.modal-body.settings');
      const nav = await page.$$('.set-nav-item');
      const names = await Promise.all(nav.map((n) => n.evaluate((e) => e.textContent ?? '')));
      await nav[names.findIndex((n) => n.includes('Appearance'))].click();
      await page.waitForSelector('[data-refraction-off] button');
      await page.click('[data-refraction-off] button');
      await page.waitForFunction(() => 'refraction' in document.documentElement.dataset && !document.querySelector('[data-refraction-off]'));
      expect(await page.evaluate(() => localStorage.getItem('tramme.refraction'))).toBeNull();
      // a few seconds later the frames are weighed, and the verdict kept for this computer
      await page.waitForFunction(() => ['ok', 'slow'].includes(localStorage.getItem('tramme.refraction') ?? ''), { timeout: 20_000 });
      const verdict = await page.evaluate(() => localStorage.getItem('tramme.refraction'));
      await page.waitForFunction((v) => ('refraction' in document.documentElement.dataset) === (v === 'ok'), {}, verdict);
    } finally {
      await p.close();
    }
  }, 180_000);
});
