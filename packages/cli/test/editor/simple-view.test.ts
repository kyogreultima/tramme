// The simple view (plan S6.1): an empty film says what to add; with a layer, what to change in it is beside the film;
// the atelier is one click away; it holds on a phone's width. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('the simple view', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('starts an empty film, changes its text and leaves for the atelier in one click', async () => {
    const p = await openProject(editor.url, { width: 1920, height: 1080, duration: 3 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), language: 'en', view: 'simple' })); });
      await p.open();
      await page.waitForSelector('[data-simple] [data-empty-film]', { timeout: 30_000 });
      expect(await page.$eval('[data-empty-film]', (x) => x.textContent)).toContain('Nothing in the film yet');

      // a text added from the empty film: what to change in it shows beside the film
      await page.click('[data-empty-film] [data-add="text"]');
      await page.waitForSelector('[data-simple] [data-fill] [data-fill-kind="text"] textarea, [data-simple] [data-fill] [data-fill-kind="text"] input', { timeout: 20_000 });
      const field = await page.$('[data-fill] [data-fill-kind="text"] textarea') ?? await page.$('[data-fill] [data-fill-kind="text"] input');
      await field!.click({ count: 3 });
      await page.keyboard.type('My first film');
      await page.keyboard.press('Tab');
      await page.waitForFunction(() => {
        const T = (window as any).__tramme, d = T.S.doc.peek(), c = d.compositions[d.root];
        return Object.values(c.layers).some((l: any) => l.type === 'text' && l.props?.text === 'My first film');
      }, { timeout: 10_000 });

      // the phone's width: nothing goes past it, the fields under the film
      await page.setViewport({ width: 360, height: 780 });
      await page.waitForSelector('.simple-stage');
      await page.waitForFunction(() => document.documentElement.scrollWidth <= 360, { timeout: 10_000 });
      const [film, side] = await page.evaluate(() => [document.querySelector('.simple-stage')!.getBoundingClientRect().bottom, document.querySelector('.simple-side')!.getBoundingClientRect().top]);
      expect(side).toBeGreaterThanOrEqual(film - 1);
      await page.setViewport({ width: 1400, height: 900 });

      // the atelier, one click away
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.topbar [role=tab]')].find((b) => b.textContent?.trim() === 'Atelier')!.click());
      await page.waitForFunction(() => !document.querySelector('[data-simple]') && !!document.querySelector('.app .workspace'), { timeout: 10_000 });
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem('tramme.preferences')!).view)).toBe('atelier');
      expect(p.errors).toEqual([]);
    } finally {
      await p.close();
    }
  }, 240_000);
});
