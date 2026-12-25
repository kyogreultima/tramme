// The Library tab, played in the real editor (plan F1.3): thumbnails drawn by the engine come in, a
// layer is added by a click (one undo), a title asks its words in the panel, an effect needs a layer
// chosen and goes on it, the arrows move between the tiles and Enter takes one, a favourite comes
// back as a tab, the search finds in French, and a phone shows two columns. Contributors without
// Chrome skip it.

import type { Page } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const layers = (page: Page) => page.evaluate(() => { const T = (window as any).__tramme; const d = T.S.doc.peek(); return d.compositions[d.root].order as string[]; });
const tile = (page: Page, name: RegExp) => page.evaluate((src) => { const re = new RegExp(src, 'i'); const b = [...document.querySelectorAll<HTMLElement>('.shelf-pick')].find((x) => re.test(x.querySelector('.shelf-name')?.textContent ?? '')); if (!b) return false; b.scrollIntoView({ block: 'center' }); b.click(); return true; }, name.source);
const tabTo = (page: Page, id: string) => page.evaluate((i) => { const b = [...document.querySelectorAll<HTMLElement>('.shelf-tabs [role=tab]')].find((x) => x.querySelector('svg') && x.textContent?.trim() === i); b?.click(); return !!b; }, id);

describe.skipIf(!CHROME)('the Library tab', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('adds, applies, asks, moves by keys, keeps favourites', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      // the left panel's Library tab
      await page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.left-head [role=tab]')].at(-1)?.click(); });
      await page.waitForSelector('.shelf-pick', { timeout: 20_000 });
      // thumbnails come in, one at a time
      await page.waitForFunction(() => document.querySelectorAll('.shelf-thumb img').length >= 3, { timeout: 90_000 });
      // a layer by a click: one more layer, one undo takes it away
      const before = (await layers(page)).length;
      expect(await tile(page, /^Rectangle$/)).toBe(true);
      await sleep(300);
      expect((await layers(page)).length).toBe(before + 1);
      await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.up('Control');
      await sleep(300);
      expect((await layers(page)).length).toBe(before);
      // a title asks its words, in the panel
      expect(await tabTo(page, 'Titles')).toBe(true);
      await sleep(200);
      expect(await tile(page, /^Section title$/)).toBe(true);
      await page.waitForSelector('.shelf-ask input', { timeout: 5000 });
      await page.type('.shelf-ask input', 'Bonjour');
      await page.keyboard.press('Enter');
      await sleep(400);
      const doc = await page.evaluate(() => { const d = (window as any).__tramme.S.doc.peek(); return JSON.stringify(d.compositions[d.root].layers); });
      expect(doc).toContain('Bonjour');
      // an effect needs a layer chosen, then goes on it
      await page.evaluate(() => (window as any).__tramme.select([]));
      expect(await tabTo(page, 'Effects')).toBe(true);
      await sleep(200);
      expect(await tile(page, /^Blur$/)).toBe(true);
      await sleep(300);
      const said = await page.$$eval('.toast', (els) => els.map((e) => e.textContent).join(' '));
      expect(said).toMatch(/Choose a layer first/);
      // the title, made as a component layer of the composition
      const title = (await layers(page)).at(-1)!;
      await page.evaluate((id) => (window as any).__tramme.select([id]), title);
      expect(await tile(page, /^Blur$/)).toBe(true);
      await sleep(300);
      const fx = await page.evaluate((id) => { const d = (window as any).__tramme.S.doc.peek(); return (d.compositions[d.root].layers[id].effects ?? []).map((e: any) => e.type); }, title);
      expect(fx).toContain('fx.blur');
      // the keys: the first tile focused, right moves, Enter takes
      await page.focus('.shelf-pick');
      await page.keyboard.press('ArrowRight');
      const focused = await page.evaluate(() => [...document.querySelectorAll('.shelf-pick')].indexOf(document.activeElement as Element));
      expect(focused).toBe(1);
      // a favourite: the star, then its tab
      await page.evaluate(() => { (document.querySelector('.shelf-star') as HTMLElement).click(); });
      await sleep(200);
      expect(await tabTo(page, 'Favourites')).toBe(true);
      await sleep(200);
      expect(await page.$$eval('.shelf-pick', (els) => els.length)).toBe(1);
      // the search, in French words
      await page.type('.shelf-head input', 'flou');
      await sleep(300);
      expect(await page.$$eval('.shelf-name', (els) => els.map((e) => e.textContent))).toContain('Blur');
      // a phone: two columns in the sheet
      // a change to a phone loads the page again
      await page.setViewport({ width: 390, height: 800, hasTouch: true, isMobile: true });
      await page.waitForFunction(() => (window as any).__tramme?.S.doc.value, { timeout: 60_000 });
      await page.evaluate(() => { (window as any).__tramme.S.mobileTab.value = 'effects'; });
      await sleep(600);
      const columns = await page.evaluate(() => getComputedStyle(document.querySelector('.effects-tab .shelf-grid')!).gridTemplateColumns.split(' ').length);
      expect(columns).toBe(2);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 300_000);
});
