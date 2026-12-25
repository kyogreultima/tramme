// A surface laid by the surface tool is a layer with settings of its own names (plan H10.3): the
// inspector shows the amount, the speed and the halftone's cell by name, and hides what it does not
// read. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { surfaceLayer } from '../../../../apps/editor/src/surfaces.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('a surface\'s settings', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('are shown by their names in the inspector', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate((layer) => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/s`, value: layer },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 's' },
        ]);
        T.select(['s']);
      }, surfaceLayer('halftone', { width: 1280, height: 720 }, ['#000000', '#FFFFFF']));
      await page.waitForFunction(() => [...document.querySelectorAll('.plabel')].some((x) => x.textContent?.trim() === 'Cell'), { timeout: 15_000 });
      const labels = await page.evaluate(() => [...document.querySelectorAll('.plabel')].map((x) => x.textContent?.trim()));
      expect(labels).toContain('Amount');
      expect(labels).toContain('Speed');
      expect(labels).not.toContain('p1');
      expect(labels).not.toContain('p4');
    } finally { await p.close(); }
  }, 180_000);
});
