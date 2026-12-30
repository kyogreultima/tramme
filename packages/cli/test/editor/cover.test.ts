// « Create the thumbnail » (plan S14.1): from the command search, three frames of the film are offered, the sharpest
// among them; the one used opens in a cover composition that names the film, the frame filling it.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('the thumbnail', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('offers three frames and opens the one chosen as a cover', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 12 });
    try {
      const { page } = p;
      await page.evaluate(() => (window as any).__tramme.setPrefs({ language: 'en' }));
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      // a film whose middle holds sharp text, its start and end a plain colour
      expect(await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        return T.commit('film', [
          { op: 'add', path: `/compositions/${c}/layers/title`, value: { type: 'text', name: 'Title', in: 4, out: 9, transform: { position: [640, 360] }, props: { text: 'LAUNCH DAY', size: 140, color: '#ffffff' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'title' },
          { op: 'add', path: `/compositions/${c}/background`, value: '#1d3b5c' },
        ]);
      }), JSON.stringify(await page.evaluate(() => (window as any).__tramme.S.toasts.value.map((x: { text: string }) => x.text)))).toBe(true);
      const film = await page.evaluate(() => (window as any).__tramme.S.compId.peek());
      await page.keyboard.down('Control'); await page.keyboard.press('k'); await page.keyboard.up('Control');
      await page.waitForSelector('.command-search input');
      await page.type('.command-search input', 'thumbnail');
      await sleep(300);
      await page.keyboard.press('Enter');
      await page.waitForSelector('[data-cover]');
      await page.waitForSelector('[data-cover-frame="2"]', { timeout: 120_000 });
      const times = await page.$$eval('[data-cover-frame] span', (s) => s.map((x) => parseFloat((x.textContent ?? '').replace(/[^0-9.]/g, ''))));
      expect(times).toHaveLength(3);
      // the sharp middle (the title shows from 4 to 9 s) is among them
      expect(times.some((at) => at >= 4 && at <= 9)).toBe(true);
      const sharpOne = times.findIndex((at) => at >= 4 && at <= 9);
      await page.click(`[data-cover-frame="${sharpOne}"]`);
      // the number design, its figure typed in
      expect(await page.$$eval('[data-cover-design]', (b) => b.length)).toBe(13);
      await page.click('[data-cover-design="number"]');
      const fields = await page.$$('[data-cover] input');
      await fields[0].click({ count: 3 }); await fields[0].type('Launch day');
      await fields[1].click(); await fields[1].type('3');
      await page.click('[data-cover-use]');
      await page.waitForFunction((film) => (window as any).__tramme.S.compId.peek() !== film, { timeout: 30_000 }, film);
      const made = await page.evaluate(() => { const S = (window as any).__tramme.S, c = S.doc.peek().compositions[S.compId.peek()]; return { cover: c.cover, w: c.width, h: c.height, fit: c.layers.frame.props.fit, image: S.doc.peek().assets[c.layers.frame.props.image]?.src }; });
      expect(made).toMatchObject({ cover: film, w: 1280, h: 720, fit: 'cover' });
      expect(made.image).toMatch(/^assets\/stills\/cover-/);
      // the design's layers over the frame: the figure and the title
      const texts = await page.evaluate(() => { const S = (window as any).__tramme.S, c = S.doc.peek().compositions[S.compId.peek()]; return { order: c.order, texts: c.order.filter((k: string) => c.layers[k].type === 'text').map((k: string) => c.layers[k].props.text) }; });
      expect(texts.order[0]).toBe('frame');
      expect(texts.texts.join(' ').replace(/\n/g, ' ')).toContain('LAUNCH DAY');
      expect(texts.texts).toContain('3');
      const r = await fetch(`${editor.url}/api/projects/${p.id}/files/${made.image}`);
      expect(r.ok).toBe(true);

      // three versions compared small, on a light page and a dark one, then a design tried kept (plan S14.3)
      await page.keyboard.down('Control'); await page.keyboard.press('k'); await page.keyboard.up('Control');
      await page.waitForSelector('.command-search input');
      await page.type('.command-search input', 'compare the thumbnails');
      await sleep(300);
      await page.keyboard.press('Enter');
      await page.waitForSelector('[data-cover-compare]');
      await page.waitForFunction(() => document.querySelectorAll('[data-cover-page] img').length === 6, { timeout: 90_000 });
      const seen = await page.$$eval('[data-cover-page] img', (im) => im.map((x) => Math.round(x.getBoundingClientRect().width)));
      expect(new Set(seen)).toEqual(new Set([168]));
      const pages = await page.$$eval('[data-cover-page]', (ps) => ps.map((x) => getComputedStyle(x).backgroundColor));
      expect(pages).toEqual(['rgb(249, 249, 249)', 'rgb(15, 15, 15)']);
      expect(await page.$$eval('[data-cover-small]', (x) => x.map((e) => (e as HTMLElement).dataset.coverSmall))).toEqual(['0', '0', '0']);
      await page.click('[data-cover-keep="1"]');
      await page.waitForSelector('[data-cover-compare]', { hidden: true });
      const after = await page.evaluate(() => { const S = (window as any).__tramme.S, c = S.doc.peek().compositions[S.compId.peek()]; return c.order.map((k: string) => c.layers[k].name); });
      expect(after[0]).toBe('Frame');
      expect(after).toContain('Band');

      // the thumbnail's export: the picture format, in JPEG or PNG, kept under 2 MB (plan S14.4)
      await page.keyboard.down('Control'); await page.keyboard.press('k'); await page.keyboard.up('Control');
      await page.waitForSelector('.command-search input');
      await page.type('.command-search input', 'compare the thumbnails');
      await sleep(300);
      await page.keyboard.press('Enter');
      await page.waitForSelector('[data-cover-export-open]');
      await page.click('[data-cover-export-open]');
      await page.waitForSelector('[data-cover-export]', { timeout: 20_000 });
      expect(await page.$eval('[data-cover-export]', (x) => x.textContent)).toContain('2 MB');
    } finally {
      await p.close();
    }
  }, 240_000);
});
