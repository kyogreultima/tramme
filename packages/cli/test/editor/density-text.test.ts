// Density and text size (plan S11.2): set before the first paint, the compact density tightens the rows (the timeline
// counting them the same), the text size multiplies every size of the interface, and at 130 % a 360 px phone still
// shows the whole interface without scrolling sideways. Contributors without Chrome skip it.

import type { Page } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';


const look = (page: Page, density: string, textSize: number, view = 'atelier') => page.evaluate((density, textSize, view) => {
  const k = 'tramme.preferences';
  localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) ?? '{}'), density, textSize, view, language: 'en' }));
}, density, textSize, view);

describe.skipIf(!CHROME)('density and text size', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('tightens the rows and scales the words, from the first paint', async () => {
    const p = await openProject(editor.url, { width: 640, height: 360, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      const sizes = () => page.evaluate(() => ({
        base: parseFloat(getComputedStyle(document.body).fontSize),
        row: (document.querySelector('.tl-row:not(.folder)') as HTMLElement | null)?.offsetHeight,
        tree: (document.querySelector('.tree-row') as HTMLElement | null)?.offsetHeight,
        // a layer's name beside its row: its height and its margin make the row's
        name: (() => { const n = document.querySelector('.tl-name:not(.sub):not(.folder)') as HTMLElement | null; return n ? n.offsetHeight + parseFloat(getComputedStyle(n).marginBottom) : null; })(),
      }));
      await page.evaluate(() => {
        const k = 'tramme.preferences';
        localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) ?? '{}'), view: 'atelier' }));
      });
      await p.open();
      // a layer, for a row in the timeline (added again after a reopening, whether or not it was saved meanwhile)
      const addLayer = async () => expect(await page.evaluate(() => {
        const t = (window as any).__tramme, root = t.S.doc.value.root, id = `r${Date.now()}`;
        return t.commit('add', [
          { op: 'add', path: `/compositions/${root}/layers/${id}`, value: { type: 'shape.rect', props: {} } },
          { op: 'add', path: `/compositions/${root}/order/-`, value: id },
        ]);
      })).toBe(true);
      await addLayer();
      await page.waitForSelector('.tl-row:not(.folder)');
      const before = await sizes();
      expect([before.row, before.name]).toEqual([28, 28]);

      await look(page, 'compact', 130);
      // the page reads them before it paints: the attribute is there before any script of the editor
      await page.evaluateOnNewDocument(() => { document.addEventListener('DOMContentLoaded', () => { (window as any).__lookFirst = { density: document.documentElement.dataset.density, scale: document.documentElement.style.getPropertyValue('--text-scale') }; }); });
      await p.open();
      await addLayer();
      await page.waitForSelector('.tl-row:not(.folder)');
      expect(await page.evaluate(() => (window as any).__lookFirst)).toEqual({ density: 'compact', scale: '1.3' });
      const after = await sizes();
      expect([after.row, after.name]).toEqual([24, 24]);
      expect(after.tree).toBe(24);
      expect(after.base / before.base).toBeCloseTo(1.3, 1);
    } finally {
      await p.close();
    }
  }, 180_000);

  it('keeps a 360 px phone whole at 130 %', async () => {
    const p = await openProject(editor.url, { width: 1080, height: 1920, duration: 4 }, { width: 360, height: 740, touch: true });
    try {
      const { page } = p;
      for (const view of ['simple', 'studio', 'atelier']) {
        await look(page, 'comfortable', 130, view);
        await p.open();
        const wide = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
        expect(wide.scroll, view).toBeLessThanOrEqual(wide.client);
      }
    } finally {
      await p.close();
    }
  }, 240_000);
});
