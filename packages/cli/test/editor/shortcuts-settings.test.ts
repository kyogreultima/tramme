// The keys set in the settings (plan L18): a command given a new key by pressing it, the new key doing it and the old
// one nothing; a key given twice shown; a profile; everything put back. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('the shortcuts in the settings', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('changes a key, shows a conflict, takes a profile and puts all back', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 8 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'A', in: 0, out: 8, props: { size: [100, 100] } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' },
        ]);
        T.select(['a']); T.setTime(2);
      });
      await sleep(300);
      // the settings, the shortcuts page
      await page.keyboard.down('Control'); await page.keyboard.press(','); await page.keyboard.up('Control');
      await page.waitForSelector('.set-nav-item');
      for (const b of await page.$$('.set-nav-item')) if ((await b.evaluate((e) => e.textContent ?? '')).includes('Shortcuts')) { await b.click(); break; }
      await page.waitForSelector('[data-shortcuts]');
      // the split at the playhead moved to Ctrl+E
      await page.click('[data-shortcut="split"] .key-btn');
      await page.keyboard.down('Control'); await page.keyboard.press('e'); await page.keyboard.up('Control');
      await sleep(150);
      expect(await page.$eval('[data-shortcut="split"] kbd', (e) => e.textContent)).toBe('Ctrl+E');
      // the marker given the same key: shown as a conflict
      await page.click('[data-shortcut="marker"] .key-btn');
      await page.keyboard.down('Control'); await page.keyboard.press('e'); await page.keyboard.up('Control');
      await sleep(150);
      expect(await page.$('[data-shortcuts-conflicts]')).not.toBeNull();
      expect(await page.$eval('[data-shortcut="marker"]', (e) => e.classList.contains('clash'))).toBe(true);
      // the marker put back
      await page.click('[data-shortcut="marker"] .icon-btn');
      await sleep(150);
      expect(await page.$('[data-shortcuts-conflicts]')).toBeNull();
      await page.keyboard.press('Escape');
      await sleep(200);

      const count = () => page.evaluate(() => { const T = (window as any).__tramme; return Object.keys(T.S.doc.peek().compositions[T.S.compId.peek()].layers).length; });
      await page.mouse.click(10, 450);
      await page.evaluate(() => { const T = (window as any).__tramme; T.select(['a']); T.setTime(2); });
      // the old key does nothing, the new one cuts
      await page.keyboard.down('Control'); await page.keyboard.press('b'); await page.keyboard.up('Control');
      await sleep(200);
      expect(await count()).toBe(1);
      await page.keyboard.down('Control'); await page.keyboard.press('e'); await page.keyboard.up('Control');
      await sleep(200);
      expect(await count()).toBe(2);

      // a profile, then everything put back
      await page.keyboard.down('Control'); await page.keyboard.press(','); await page.keyboard.up('Control');
      await page.waitForSelector('[data-shortcuts]');
      await page.click('[data-shortcuts-reset]');
      await sleep(150);
      expect(await page.$eval('[data-shortcut="split"] kbd', (e) => e.textContent)).toBe('Ctrl+B');
      const prefs = await page.evaluate(() => JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}').shortcuts);
      expect(prefs).toEqual({ profile: 'tramme', keys: {} });
    } finally { await p.close(); }
  }, 120_000);
});
