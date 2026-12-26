// The film watched full screen (plan K21), in a real browser: a horizontal film and a vertical one fill the screen at
// their shape on black, play at the film's own rate, the controls fade while it plays, a social interface is drawn over
// it at will, and Escape comes back to the picture it was opened at. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('the film full screen', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  for (const [shape, size] of [['horizontal', { width: 1280, height: 720 }], ['vertical', { width: 720, height: 1280 }]] as const) {
    it(`watches a ${shape} film`, async () => {
      const p = await openProject(editor.url, { ...size, duration: 6 }, { width: 1400, height: 900, touch: false });
      try {
        const { page } = p;
        await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
        await p.open();
        await page.evaluate(() => {
          const T = (window as any).__tramme, c = T.S.compId.peek(), comp = T.S.doc.peek().compositions[c];
          T.commit('setup', [{ op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'A', transform: { position: [comp.width / 2, comp.height / 2] }, props: { size: [200, 200], fill: '#2EC4B6' } } }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' }]);
          T.setTime(1.5);
        });
        await sleep(300);
        // Shift+F: the picture alone, fitted to the screen at the film's shape, nothing to edit on it
        await page.keyboard.down('Shift'); await page.keyboard.press('KeyF'); await page.keyboard.up('Shift');
        await page.waitForSelector('.viewport.watching');
        await sleep(400);
        const view = await page.evaluate(() => {
          const v = document.querySelector('.viewport.watching')!.getBoundingClientRect(), s = document.querySelector('.viewport.watching .stage')!.getBoundingClientRect();
          return { vw: v.width, vh: v.height, sw: s.width, sh: s.height, tools: !!document.querySelector('.viewport.watching .toolbar, .viewport.watching .draw-bar'), bg: getComputedStyle(document.querySelector('.viewport.watching')!).backgroundColor };
        });
        expect(view.vw).toBeGreaterThanOrEqual(1390);
        expect(view.bg).toBe('rgb(0, 0, 0)');
        expect(view.tools).toBe(false);
        expect(Math.abs(view.sw / view.sh - size.width / size.height)).toBeLessThan(0.01);
        expect(Math.max(view.sw / view.vw, view.sh / view.vh)).toBeGreaterThan(0.99);

        // played at the film's own rate, the controls fading while the pointer rests
        const t0 = await page.evaluate(() => { const T = (window as any).__tramme; T.S.playing.value = true; return performance.now(); });
        await sleep(3000);
        const played = await page.evaluate((t0) => { const T = (window as any).__tramme; return { time: T.S.time.peek(), wall: (performance.now() - t0) / 1000 }; }, t0);
        expect(played.time - 1.5).toBeGreaterThan(played.wall * 0.8);
        expect(played.time - 1.5).toBeLessThan(played.wall * 1.15);
        expect(await page.$('.watch-bar.idle')).not.toBeNull();
        await page.mouse.move(300, 300);
        await sleep(100);
        expect(await page.$('.watch-bar.idle')).toBeNull();

        // a social interface drawn over the film
        await page.select('.watch-pick', 'tiktok');
        await sleep(100);
        expect(await page.$$eval('.watch-ui circle', (xs) => xs.length)).toBe(4);

        // Escape: back to the editor, on the picture it was opened at
        await page.keyboard.press('Escape');
        await sleep(300);
        expect(await page.$('.viewport.watching')).toBeNull();
        expect(await page.evaluate(() => { const T = (window as any).__tramme; return [T.S.time.peek(), T.S.playing.peek()]; })).toEqual([1.5, false]);
        // the transport's button opens it too
        await page.click('.transport [data-watch]');
        await page.waitForSelector('.viewport.watching');
        await page.keyboard.press('Escape');
        expect(p.errors).toEqual([]);
      } finally { await p.close(); }
    }, 180_000);
  }
});
