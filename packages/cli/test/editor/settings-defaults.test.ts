// The settings in the editor (plan S10): each setting says its default, a section puts its own back after a question,
// settings read from a file apply, and the project's own settings stand apart, one press from where they are changed.
// Contributors without Chrome skip it.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('the settings', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('says defaults, puts a section back, reads a file, and keeps the project apart', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en', motion: 'half', exactFrames: false })); });
      await p.open();
      const prefs = () => page.evaluate(() => JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'));
      await page.keyboard.down('Control'); await page.keyboard.press(','); await page.keyboard.up('Control');
      await page.waitForSelector('.modal-body.settings');
      const pane = async (name: string) => {
        const nav = await page.$$('.set-nav-item');
        const names = await Promise.all(nav.map((n) => n.evaluate((e) => e.textContent ?? '')));
        await nav[names.findIndex((n) => n.includes(name))].click();
      };
      // the project's own settings, in a group of their own, first
      expect(await page.$eval('.set-group-title', (e) => e.textContent)).toBe('This project');
      await pane('Project');
      expect(await page.$eval('[data-project-size]', (e) => e.textContent)).toBe('1280×720');
      // the preview: each setting says its default
      await pane('Preview');
      await page.waitForSelector('[data-set-pref="motion"]');
      expect(await page.$eval('[data-set-pref="motion"] .set-default', (e) => e.textContent)).toBe('By default: Automatic');
      expect(await page.$eval('[data-set-pref="exactFrames"] .set-default', (e) => e.textContent)).toBe('By default: On');
      // put back: a question, then the defaults
      await page.click('[data-set-reset]');
      await page.waitForSelector('.set-confirm');
      await page.click('.set-confirm .btn.primary');
      await page.waitForFunction(() => !document.querySelector('.set-confirm'));
      const back = await prefs();
      expect([back.motion, back.exactFrames]).toEqual(['auto', true]);

      // settings read from a file: applied, and a choice about money left as it was
      const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tramme-')), 'settings.json');
      fs.writeFileSync(file, JSON.stringify({ kind: 'tramme-preferences', version: 1, preferences: { motion: 'quarter', confirmPaid: false } }));
      const [chooser] = await Promise.all([page.waitForFileChooser(), page.click('[data-prefs-import]')]);
      await chooser.accept([file]);
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}').motion === 'quarter');
      expect((await prefs()).confirmPaid).not.toBe(false);

      // the project's settings: one press to where they are changed
      await pane('Project');
      await page.click('[data-project-edit]');
      await page.waitForFunction(() => !document.querySelector('.modal-body.settings'));
      await page.waitForSelector('.inspector [data-section="comp"], .inspector #comp, .inspector .section', { timeout: 10_000 });
    } finally {
      await p.close();
    }
  }, 180_000);
});
