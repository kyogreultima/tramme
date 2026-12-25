// The Library tab, played in the real editor (plan F1.3): thumbnails drawn by the engine come in, a
// layer is added by a click (one undo), a title asks its words in the panel, an effect needs a layer
// chosen and goes on it, the arrows move between the tiles and Enter takes one, a favourite comes
// back as a tab, the search finds in French, and a phone shows two columns (F1.3). Then the
// gestures (F1.4): a tile dropped on the picture is put at that point, an effect dropped on a layer
// or on its clip goes on it, and a long hover tries an effect on the chosen layer as a draft that
// leaves the document as it was. Contributors without Chrome skip it.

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

  // the browser's own drag events, carried by one DataTransfer from the tile to where it is dropped
  const dragTo = (page: Page, name: string, to: { stage?: [number, number]; clip?: string }) => page.evaluate((n, where) => {
    const from = [...document.querySelectorAll<HTMLElement>('.shelf-pick')].find((x) => x.querySelector('.shelf-name')?.textContent === n);
    if (!from) return 'no tile';
    const dt = new DataTransfer();
    from.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
    let target: HTMLElement, x: number, y: number;
    if (where.stage) {
      const T = (window as any).__tramme, d = T.S.doc.peek(), c = d.compositions[T.S.compId.peek()];
      target = document.querySelector<HTMLElement>('.viewport .stage')!;
      const r = target.getBoundingClientRect();
      x = r.left + (where.stage[0] / c.width) * r.width; y = r.top + (where.stage[1] / c.height) * r.height;
      target = document.elementFromPoint(x, y) as HTMLElement;
    } else {
      target = document.querySelector<HTMLElement>(`.tl-content .clip[data-layer="${where.clip}"]`)!;
      if (!target) return 'no clip';
      const r = target.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top + r.height / 2;
    }
    target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
    target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
    from.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
    return 'ok';
  }, name, to);

  it('puts what is dragged where it is dropped, and tries on a long hover', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.left-head [role=tab]')].at(-1)?.click(); });
      await page.waitForSelector('.shelf-pick', { timeout: 20_000 });
      const doc = () => page.evaluate(() => { const T = (window as any).__tramme; const d = T.S.doc.peek(); return d.compositions[T.S.compId.peek()]; });
      // a rectangle dropped at a point of the picture: there
      const before = (await doc()).order.length;
      expect(await dragTo(page, 'Rectangle', { stage: [300, 200] })).toBe('ok');
      await sleep(400);
      const c1 = await doc();
      expect(c1.order.length).toBe(before + 1);
      const rect = c1.order.at(-1);
      const pos = c1.layers[rect].transform.position;
      expect(Math.abs(pos[0] - 300)).toBeLessThan(2);
      expect(Math.abs(pos[1] - 200)).toBeLessThan(2);
      // nothing chosen: an effect dropped on the rectangle goes on it
      await page.evaluate(() => (window as any).__tramme.select([]));
      expect(await tabTo(page, 'Effects')).toBe(true);
      await sleep(200);
      expect(await dragTo(page, 'Blur', { stage: [300, 200] })).toBe('ok');
      await sleep(400);
      expect(((await doc()).layers[rect].effects ?? []).map((x: any) => x.type)).toContain('fx.blur');
      // one undo takes it back
      await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.up('Control');
      await sleep(300);
      expect((await doc()).layers[rect].effects ?? []).toEqual([]);
      // on its clip in the timeline: the same
      await page.evaluate(() => (window as any).__tramme.select([]));
      expect(await dragTo(page, 'Blur', { clip: rect })).toBe('ok');
      await sleep(400);
      expect(((await doc()).layers[rect].effects ?? []).map((x: any) => x.type)).toContain('fx.blur');
      await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.up('Control');
      await sleep(300);
      // a long hover over an effect, the rectangle chosen: a draft, the document untouched; away, gone
      await page.evaluate((id) => (window as any).__tramme.select([id]), rect);
      const written = JSON.stringify(await doc());
      const tileBox = await page.evaluate(() => { const b = [...document.querySelectorAll<HTMLElement>('.shelf-pick')].find((x) => x.querySelector('.shelf-name')?.textContent === 'Blur')!; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      await page.mouse.move(tileBox.x, tileBox.y);
      // the try comes after the hover's delay, on a page that may still be drawing thumbnails: waited for, not timed
      await page.waitForFunction(() => !!(window as any).__tramme.S.draft.peek(), { timeout: 10_000, polling: 50 }).catch(() => {});
      const tried = await page.evaluate((id) => { const T = (window as any).__tramme; const d = T.S.draft.peek(); return d ? (d.compositions[T.S.compId.peek()].layers[id].effects ?? []).map((x: any) => x.type) : null; }, rect);
      expect(tried).toContain('fx.blur');
      expect(JSON.stringify(await doc())).toBe(written);
      await page.mouse.move(640, 300);
      await sleep(300);
      expect(await page.evaluate(() => (window as any).__tramme.S.draft.peek())).toBeNull();
      expect(JSON.stringify(await doc())).toBe(written);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 300_000);
});
