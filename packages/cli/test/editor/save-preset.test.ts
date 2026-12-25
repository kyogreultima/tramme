// Save as preset in the real editor (plan F3.2): the layer menu opens the dialog, the preset keeps
// what was chosen, in every project (the personal library) or in this one, and it comes back under My
// presets, filed in its folder, where a click sets it on another layer. Contributors without Chrome
// skip it.

import type { Page } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const layerOf = (page: Page, id: string) => page.evaluate((lid) => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers[lid]; }, id);
const saveFrom = async (page: Page, id: string, form: { name: string; folder: string; kind: string; where: string }) => {
  await page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.left-head [role=tab]')][0]?.click(); });
  await page.waitForSelector(`.tree-row[data-layer="${id}"]`, { timeout: 5000 });
  await page.click(`.tree-row[data-layer="${id}"]`, { button: 'right' });
  await page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.menu-item')].find((x) => x.textContent?.includes('Save as preset'))?.click(); });
  await page.waitForSelector('.save-preset', { timeout: 5000 });
  const name = await page.$('.save-preset input.field');
  await name!.click({ count: 3 });
  await name!.type(form.name);
  await page.type('.save-preset input[list="preset-folders"]', form.folder);
  await page.evaluate((k) => { [...document.querySelectorAll<HTMLElement>('.save-preset-kinds label')].find((x) => x.textContent === k)?.click(); }, form.kind);
  await page.evaluate((w) => { [...document.querySelectorAll<HTMLElement>('.save-preset .seg button')].find((x) => x.textContent?.trim() === w)?.click(); }, form.where);
  await page.click('.save-preset button[type=submit]');
  await page.waitForFunction(() => !document.querySelector('.save-preset'), { timeout: 5000 });
};

describe.skipIf(!CHROME)('Save as preset', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('keeps a colour in every project and a layer in this one, filed under My presets', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('add', [
          { op: 'add', path: `/compositions/${c}/layers/badge`, value: { type: 'shape.rect', name: 'Badge', transform: { position: [300, 300] }, props: { size: [200, 80], fill: '#E4572E' } } },
          { op: 'add', path: `/compositions/${c}/layers/plain`, value: { type: 'shape.ellipse', name: 'Plain', transform: { position: [900, 300] }, props: { size: [120, 120], fill: '#FFFFFF' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'badge' },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'plain' },
        ]);
      });
      // the badge's colour, kept for every project
      await saveFrom(page, 'badge', { name: 'Brand red', folder: 'Brand', kind: 'Its colour', where: 'Every project' });
      // the badge itself, kept in this project
      await saveFrom(page, 'badge', { name: 'Badge here', folder: 'Shapes', kind: 'The layer', where: 'This project' });
      // both under My presets, each in its folder
      await page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.left-head [role=tab]')].at(-1)?.click(); });
      await page.waitForSelector('.shelf-pick', { timeout: 20_000 });
      await page.waitForFunction(() => [...document.querySelectorAll('.shelf-tabs [role=tab]')].some((x) => x.textContent?.trim() === 'My presets'), { timeout: 20_000 });
      await page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.shelf-tabs [role=tab]')].find((x) => x.textContent?.trim() === 'My presets')?.click(); });
      await page.waitForFunction(() => document.querySelectorAll('.shelf-grid .shelf-pick').length >= 2, { timeout: 30_000 });
      const shown = await page.$$eval('.shelf-grid > *', (els) => els.map((e) => e.classList.contains('shelf-folder') ? `[${e.textContent}]` : e.querySelector('.shelf-name')?.textContent ?? ''));
      expect(shown).toEqual(['[Brand]', 'Brand red', '[Shapes]', 'Badge here']);
      // the colour set on the other layer by a click
      await page.evaluate(() => (window as any).__tramme.select(['plain']));
      await page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.shelf-pick')].find((x) => x.querySelector('.shelf-name')?.textContent === 'Brand red')?.click(); });
      await sleep(400);
      expect((await layerOf(page, 'plain')).props.fill).toBe('#E4572E');
      // the project's own preset is a module of the project
      expect(await page.evaluate(() => (window as any).__tramme.S.doc.peek().plugins)).toContain('preset-badge-here');
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 300_000);
});
