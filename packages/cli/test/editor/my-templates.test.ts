// A project made a template (plan S2.3): from its card's menu on the home screen its fields are written into its document and
// it is marked; it shows under "Your templates", and using it opens a fresh copy that is not a template; the menu takes the
// mark back. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('the person\'s own templates', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('makes a project a template, offers it on the home screen and uses it as a copy', async () => {
    const p = await openProject(editor.url, { width: 640, height: 360, duration: 3 });
    const made: string[] = [];
    try {
      const { page } = p;
      // the project has a text to fill in
      await page.evaluate(() => {
        const T = (window as any).__tramme;
        T.commit('a title', [{ op: 'add', path: `/compositions/${T.S.doc.peek().root}/layers/title`, value: { type: 'text', name: 'Title', props: { text: 'Hello there', size: 64 } } }, { op: 'add', path: `/compositions/${T.S.doc.peek().root}/order/-`, value: 'title' }]);
      });
      await new Promise((r) => setTimeout(r, 1500));
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), language: 'en' })); });
      await page.goto(`${editor.url}/`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      await page.waitForSelector('.cards .card', { timeout: 60_000 });
      expect(await page.$('[data-mine]')).toBeNull();
      const menu = async () => {
        const card = await page.evaluateHandle(() => [...document.querySelectorAll<HTMLElement>('.cards .card')].find((c) => c.textContent?.includes('Gestures')));
        await (card as any).click({ button: 'right' });
        await page.waitForSelector('[role=menuitem]');
      };
      await menu();
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[role=menuitem]')].find((b) => b.textContent?.includes('Make it a template'))!.click());
      await page.waitForSelector(`[data-mine-id="${p.id}"]`, { timeout: 20_000 });
      const info = await (await fetch(`${editor.url}/api/projects/${p.id}`)).json() as any;
      expect(info.manifest.template).toBe(true);
      const doc = await (await fetch(`${editor.url}/api/projects/${p.id}/files/document.tramme.json`)).json() as any;
      expect(doc.meta.fields.find((f: any) => f.kind === 'text')).toMatchObject({ layer: 'title' });

      // used: a fresh copy, opened, not a template itself
      await page.click(`[data-mine-id="${p.id}"]`);
      await page.waitForFunction((id) => /\/p\//.test(location.pathname) && !location.pathname.includes(id) && (window as any).__tramme?.S.doc.value, { timeout: 60_000 }, p.id);
      const copy = await page.evaluate(() => location.pathname.split('/p/')[1].split(/[/?#]/)[0]);
      made.push(copy);
      expect((await (await fetch(`${editor.url}/api/projects/${copy}`)).json() as any).manifest.template).toBeUndefined();
      // the copy opens on what to fill in
      await page.waitForSelector('[data-fill]', { timeout: 20_000 });

      // the mark taken back from the menu
      await page.goto(`${editor.url}/`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      await page.waitForSelector(`[data-mine-id="${p.id}"]`, { timeout: 30_000 });
      await menu();
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[role=menuitem]')].find((b) => b.textContent?.includes('No longer a template'))!.click());
      await page.waitForFunction(() => !document.querySelector('[data-mine]'), { timeout: 20_000 });
      expect(p.errors).toEqual([]);
    } finally {
      for (const id of made) await fetch(`${editor.url}/api/projects/${id}`, { method: 'DELETE', headers: { origin: editor.url } }).catch(() => {});
      await p.close();
    }
  }, 300_000);
});
