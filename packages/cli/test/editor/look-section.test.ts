// The Look section of the inspector, in the real editor (plan F9.3): a colour look taken from the
// library shows in the chosen picture's inspector with its amount, the amount changes it as one undo,
// the button held shows the picture without it and lets go, the same look goes on every shot, and it
// comes off. Contributors without Chrome skip it.

import type { Page } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const tile = (page: Page, name: RegExp) => page.evaluate((src) => { const re = new RegExp(src, 'i'); const b = [...document.querySelectorAll<HTMLElement>('.shelf-pick')].find((x) => re.test(x.querySelector('.shelf-name')?.textContent ?? '')); if (!b) return false; b.scrollIntoView({ block: 'center' }); b.click(); return true; }, name.source);
const tabTo = (page: Page, id: string) => page.evaluate((i) => { const b = [...document.querySelectorAll<HTMLElement>('.shelf-tabs [role=tab]')].find((x) => x.querySelector('svg') && x.textContent?.trim() === i); b?.click(); return !!b; }, id);
/** a layer's effects as ids and the props an amount changes, as the document and the picture on screen have them */
const effects = (page: Page, id: string, onScreen = false) => page.evaluate((lid, view) => {
  const T = (window as any).__tramme, d = view ? (T.S.draft.peek() ?? T.S.doc.peek()) : T.S.doc.peek();
  for (const c of Object.values<any>(d.compositions)) if (c.layers[lid]) return (c.layers[lid].effects ?? []).map((e: any) => `${e.id}${e.props?.strength !== undefined ? `@${e.props.strength}` : ''}`);
  return null;
}, id, onScreen);

describe.skipIf(!CHROME)('the Look section', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('doses a look, compares it, puts it on every shot and takes it off', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      // two pictures, the first chosen
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        const src = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="36"><rect width="64" height="36" fill="#c8642d"/></svg>');
        T.commit('add', [
          { op: 'add', path: '/assets/pic', value: { type: 'image', src } },
          { op: 'add', path: `/compositions/${c}/layers/one`, value: { type: 'image', name: 'One', transform: { position: [640, 360] }, props: { image: 'pic', size: [640, 360] } } },
          { op: 'add', path: `/compositions/${c}/layers/two`, value: { type: 'image', name: 'Two', in: 2, transform: { position: [640, 360] }, props: { image: 'pic', size: [640, 360] } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'one' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'two' },
        ]);
        T.select(['one']);
      });
      // the look from the library's Colours tab
      await page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.left-head [role=tab]')].at(-1)?.click(); });
      await page.waitForSelector('.shelf-pick', { timeout: 20_000 });
      expect(await tabTo(page, 'Colours')).toBe(true);
      await sleep(300);
      expect(await page.$$eval('.shelf-folder', (els) => els.map((e) => e.textContent))).toEqual(expect.arrayContaining(['Essentials', 'Film stocks', 'Black and white', 'Corrections']));
      expect(await tile(page, /^Noir$/)).toBe(true);
      await sleep(400);
      expect(await effects(page, 'one')).toEqual(['look-noir-grade@1', 'look-noir-vignette']);
      // its row in the inspector, at 100 %
      await page.waitForSelector('.look-row[data-look="look-noir"] input', { timeout: 10_000 });
      expect(await page.$eval('.look-row[data-look="look-noir"] input', (el) => (el as HTMLInputElement).value)).toMatch(/^100/);
      // the amount: 40 %, one undo back to 100 %
      const field = await page.$('.look-row[data-look="look-noir"] input');
      await field!.click({ count: 3 });
      await field!.type('40');
      await page.keyboard.press('Enter');
      await sleep(300);
      expect(await effects(page, 'one')).toEqual(['look-noir-grade@0.4', 'look-noir-vignette']);
      // out of the field (where Ctrl+Z undoes its typing), then one undo
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.up('Control');
      await sleep(300);
      expect(await effects(page, 'one')).toEqual(['look-noir-grade@1', 'look-noir-vignette']);
      // held: the picture without its look, the document untouched; let go: back
      const box = (await (await page.$('.look-row[data-look="look-noir"] .look-compare'))!.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await sleep(200);
      expect(await effects(page, 'one', true)).toEqual([]);
      expect(await effects(page, 'one')).toEqual(['look-noir-grade@1', 'look-noir-vignette']);
      await page.mouse.up();
      await sleep(200);
      expect(await effects(page, 'one', true)).toEqual(['look-noir-grade@1', 'look-noir-vignette']);
      // on every shot
      await page.click('.look-row[data-look="look-noir"] .look-everywhere');
      await sleep(300);
      expect(await effects(page, 'two')).toEqual(['look-noir-grade@1', 'look-noir-vignette']);
      // taken off the chosen one
      await page.click('.look-row[data-look="look-noir"] .look-remove');
      await sleep(300);
      expect(await effects(page, 'one')).toEqual([]);
      expect(await page.$('.look-row')).toBeNull();
    } finally { await p.close(); }
  }, 180_000);
});
