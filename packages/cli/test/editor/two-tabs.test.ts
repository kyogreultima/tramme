// Two tabs on one project (plan S13.3): the second says the project is worked on elsewhere, changes nothing and saves
// nothing; « Work here » has the first save what it holds, takes the project and reads it again, and the first then
// changes nothing in its turn. Contributors without Chrome skip it.

import type { Page } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('two tabs on one project', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('lets one change it at a time, and hands it over', async () => {
    const p = await openProject(editor.url);
    const first = p.page, browser = first.browser();
    const addLayer = (page: Page, id: string) => page.evaluate((id) => {
      const T = (window as any).__tramme, c = T.S.compId.peek();
      return T.commit('add', [
        { op: 'add', path: `/compositions/${c}/layers/${id}`, value: { type: 'text', name: id, props: { text: id } } },
        { op: 'add', path: `/compositions/${c}/order/-`, value: id },
      ]);
    }, id);
    const layers = (page: Page) => page.evaluate(() => { const S = (window as any).__tramme.S; return Object.keys(S.doc.value.compositions[S.doc.value.root].layers); });
    try {
      await first.evaluate(() => (window as any).__tramme.setPrefs({ language: 'en' }));
      await p.open();
      expect(await first.$('[data-elsewhere]')).toBeNull();
      const second = await browser.newPage();
      await second.setViewport({ width: 1400, height: 900 });
      await second.goto(`${editor.url}/p/${p.id}`, { waitUntil: 'domcontentloaded' });
      await second.waitForFunction(() => (window as any).__tramme?.S.doc.value && document.querySelector('canvas'), { timeout: 60_000 });
      // the second says so, and changes nothing
      await second.waitForSelector('[data-elsewhere]', { timeout: 10_000 });
      expect(await addLayer(second, 'nope')).toBe(false);
      // the first goes on; a change not saved yet when the second asks to work there
      expect(await addLayer(first, 'one')).toBe(true);
      await second.click('[data-elsewhere] button');
      // the second read again, with what the first held; the first now changes nothing
      await second.waitForFunction(() => (window as any).__tramme?.S.doc.value && !document.querySelector('[data-elsewhere]'), { timeout: 30_000 });
      await sleep(800);
      expect(await layers(second)).toContain('one');
      await first.waitForSelector('[data-elsewhere]', { timeout: 10_000 });
      expect(await addLayer(first, 'late')).toBe(false);
      expect(await addLayer(second, 'two')).toBe(true);
      await second.waitForFunction(() => (window as any).__tramme.S.save.value === 'saved', { timeout: 10_000 });
      // the first saved nothing over it
      const doc = await (await fetch(`${editor.url}/api/projects/${p.id}/files/document.tramme.json`)).json() as { root: string; compositions: Record<string, { layers: Record<string, unknown> }> };
      expect(Object.keys(doc.compositions[doc.root].layers)).toEqual(expect.arrayContaining(['one', 'two']));
      expect(Object.keys(doc.compositions[doc.root].layers)).not.toContain('late');
    } finally {
      await p.close();
    }
  }, 240_000);
});
