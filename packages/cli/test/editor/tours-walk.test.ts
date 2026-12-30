// Every guided tour, walked step by step (plan S12): each step with a place shows beside it, none is skipped because
// its place went missing, a tour never opens over a window, and one that offers itself waits until the interface
// has been left alone, with « Never again ». Contributors without Chrome skip it.

import type { Page } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

/** a tour played to its end with Next: the steps it showed, by their place in it, and the ones whose box covered the place */
async function walk(page: Page, id: string) {
  await page.evaluate((id) => (window as any).tramme.tours.start(id), id);
  const shown: number[] = [], covered: string[] = [];
  let total = 0;
  for (let n = 0; n < 40; n++) {
    const step = await page.waitForSelector('.driver-popover.tramme-tour', { timeout: 6000 }).then(() => page.evaluate(() => {
      const text = document.querySelector('.driver-popover-progress-text')?.textContent ?? '1 / 1';
      const [i, of] = text.split('/').map((x) => parseInt(x, 10));
      const box = document.querySelector('.driver-popover')!.getBoundingClientRect();
      const place = document.querySelector('.driver-active-element')?.getBoundingClientRect();
      // the box over the place: the share of the box lying on it
      const over = place ? Math.max(0, Math.min(box.right, place.right) - Math.max(box.left, place.left)) * Math.max(0, Math.min(box.bottom, place.bottom) - Math.max(box.top, place.top)) / (box.width * box.height) : 0;
      // the room around the place: no side could have held the box
      const room = place ? Math.max(place.left, innerWidth - place.right) >= 348 || Math.max(place.top, innerHeight - place.bottom) >= 220 : true;
      return { i: i || 1, of: of || 1, over, room, title: document.querySelector('.driver-popover-title')?.textContent ?? '' };
    })).catch(() => null);
    if (!step) break;
    total = step.of;
    if (!shown.includes(step.i)) shown.push(step.i);
    if (step.over > 0.2 && step.room) covered.push(step.title);
    const next = await page.$('.driver-popover-next-btn');
    if (!next) break;
    await next.click();
    await page.waitForFunction((i) => !document.querySelector('.driver-popover') || !document.querySelector('.driver-popover-progress-text')?.textContent?.startsWith(`${i} `), { timeout: 6000 }, step.i).catch(() => {});
    await new Promise((r) => setTimeout(r, 250));
  }
  await page.evaluate(() => document.querySelector<HTMLElement>('.driver-popover-close-btn')?.click());
  return { total, shown, covered };
}

describe.skipIf(!CHROME)('the guided tours', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('show every step beside its place, in each view, on the home page too', async () => {
    const p = await openProject(editor.url, { width: 1920, height: 1080, duration: 4 }, { width: 1440, height: 900, touch: false });
    try {
      const { page } = p;
      const walked: Record<string, Awaited<ReturnType<typeof walk>>> = {};
      for (const view of ['studio', 'atelier', 'simple']) {
        await page.evaluate((view) => (window as any).__tramme.setPrefs({ view, language: 'en' }), view);
        await new Promise((r) => setTimeout(r, 800));
        const ids: string[] = await page.evaluate(() => (window as any).tramme.tours.list('editor').map((t: { id: string }) => t.id));
        if (view !== 'simple') expect(ids.length, view).toBeGreaterThan(2);
        for (const id of ids) walked[`${view}:${id}`] = await walk(page, id);
      }
      await page.goto(`${editor.url}/`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-tour]');
      await new Promise((r) => setTimeout(r, 1500));
      for (const id of await page.evaluate(() => (window as any).tramme.tours.list('home').map((t: { id: string }) => t.id)) as string[]) walked[`home:${id}`] = await walk(page, id);
      expect(Object.keys(walked).length).toBeGreaterThan(12);
      for (const [name, w] of Object.entries(walked)) {
        expect(w.total, `${name}: shown at all`).toBeGreaterThan(0);
        expect(w.shown.length, `${name}: a step skipped, its place missing`).toBe(w.total);
        expect(w.covered, `${name}: a step over its place`).toEqual([]);
      }
    } finally {
      await p.close();
    }
  }, 900_000);

  it('never opens over a window, and ends when one opens', async () => {
    const p = await openProject(editor.url);
    try {
      const { page } = p;
      await page.evaluate(() => (window as any).__tramme.setPrefs({ view: 'atelier', language: 'en' }));
      await page.keyboard.press('?');
      await page.waitForSelector('.modal');
      await page.evaluate(() => (window as any).tramme.tours.start('editor'));
      await new Promise((r) => setTimeout(r, 800));
      expect(await page.$('.driver-popover')).toBeNull();
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('.modal'));
      await page.evaluate(() => (window as any).tramme.tours.start('editor'));
      await page.waitForSelector('.driver-popover');
      await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true })));
      await page.waitForFunction(() => !document.querySelector('.driver-popover'), { timeout: 5000 });
    } finally {
      await p.close();
    }
  }, 180_000);

  it('offers itself once the interface is left alone, with « Never again »', async () => {
    const p = await openProject(editor.url);
    try {
      const { page } = p;
      // tours offered on their own, none seen yet (the harness turns them off)
      await page.evaluateOnNewDocument(() => { localStorage.setItem('tramme.tours', JSON.stringify({ seen: {}, auto: true })); });
      await page.evaluate(() => (window as any).__tramme.setPrefs({ view: 'studio', language: 'en' }));
      await p.open();
      // at work: a key every second, no tour
      for (let i = 0; i < 7; i++) { await page.keyboard.press('Shift'); await new Promise((r) => setTimeout(r, 1000)); }
      expect(await page.$('.driver-popover')).toBeNull();
      // left alone: it comes, about five seconds later
      const start = Date.now();
      await page.waitForSelector('.driver-popover [data-tour-never]', { timeout: 15_000 });
      expect(Date.now() - start).toBeGreaterThan(3500);
      await page.click('.driver-popover [data-tour-never]');
      await page.waitForFunction(() => !document.querySelector('.driver-popover'));
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem('tramme.tours') ?? '{}').auto)).toBe(false);
    } finally {
      await p.close();
    }
  }, 180_000);

  it('is a sheet on a phone, never over its place', async () => {
    const p = await openProject(editor.url, { width: 1080, height: 1920, duration: 4 }, { width: 360, height: 740, touch: true });
    try {
      const { page } = p;
      await page.evaluate(() => (window as any).__tramme.setPrefs({ view: 'studio', language: 'en' }));
      await new Promise((r) => setTimeout(r, 800));
      const ids: string[] = await page.evaluate(() => (window as any).tramme.tours.list('editor').map((t: { id: string }) => t.id));
      expect(ids.length).toBeGreaterThan(0);
      await page.evaluate((id) => (window as any).tramme.tours.start(id), ids[0]);
      for (let n = 0; n < 12; n++) {
        const shown = await page.waitForSelector('.driver-popover', { timeout: 5000 }).catch(() => null);
        if (!shown) break;
        await new Promise((r) => setTimeout(r, 300));
        const fit = await page.evaluate(() => {
          const box = document.querySelector('.driver-popover')!.getBoundingClientRect();
          const place = document.querySelector('.driver-active-element')?.getBoundingClientRect();
          const middle = place && { x: place.left + place.width / 2, y: place.top + place.height / 2 };
          return { inside: box.left >= 0 && box.right <= innerWidth + 0.5, overMiddle: !!middle && place!.height < innerHeight * 0.5 && middle.x > box.left && middle.x < box.right && middle.y > box.top && middle.y < box.bottom };
        });
        expect(fit).toEqual({ inside: true, overMiddle: false });
        const next = await page.$('.driver-popover-next-btn');
        if (!next) break;
        await next.click();
        await new Promise((r) => setTimeout(r, 400));
      }
    } finally {
      await p.close();
    }
  }, 180_000);
});
