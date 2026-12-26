// Moving around a long timeline (plan L10.1): Shift+S frames the chosen clip, the overview strip shows the view window
// and moves the view, the zoom slider keeps the playhead in place. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('long timelines', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('frames the selection, shows the overview and keeps the playhead through a zoom', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 60 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'A', in: 40, out: 44, props: { size: [100, 100], fill: '#2EC4B6' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' },
        ]);
        T.select(['a']);
      });
      await sleep(300);
      expect(await page.$('.tl-minimap')).toBeNull();
      // Shift+S: the clip fills most of the view
      await page.mouse.click(700, 300);
      await page.evaluate(() => (window as any).__tramme.select(['a']));
      await page.keyboard.down('Shift'); await page.keyboard.press('S'); await page.keyboard.up('Shift');
      await sleep(500);
      const clip = await page.$eval('.clip[data-layer="a"]', (el) => { const r = el.getBoundingClientRect(), v = document.querySelector('.tl-tracks')!.getBoundingClientRect(); return { left: r.left - v.left, right: v.right - r.right, width: r.width, view: v.width }; });
      expect(clip.width).toBeGreaterThan(clip.view * 0.8);
      expect(clip.left).toBeGreaterThanOrEqual(0);
      // the overview strip, with its window on the clip's part of the minute
      await page.waitForSelector('.tl-minimap');
      const win = await page.$eval('.tl-minimap .mm-window', (el) => parseFloat((el as HTMLElement).style.left));
      expect(win).toBeGreaterThan(60);
      // a click at the start of the strip brings the view back to the start
      const strip = (await (await page.$('.tl-minimap'))!.boundingBox())!;
      await page.mouse.click(strip.x + 2, strip.y + 3);
      await sleep(300);
      expect(await page.$eval('.tl-tracks', (el) => el.scrollLeft)).toBeLessThan(50);
      // the playhead at 3 s (in view), then a zoom with the slider: the playhead stays where it was on the screen
      await page.evaluate(() => (window as any).__tramme.setTime(3));
      await sleep(200);
      const head = () => page.$eval('.tl-tracks .playhead', (el) => el.getBoundingClientRect().left);
      const before = await head();
      await page.$eval('.tl-zoom input', (el) => { const i = el as HTMLInputElement; i.value = String(Number(i.value) + 10); i.dispatchEvent(new Event('input', { bubbles: true })); });
      await sleep(400);
      expect(Math.abs((await head()) - before)).toBeLessThan(3);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);

  it('loops the selection and goes to the range edges (plan L10.2)', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 20 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'A', in: 5, out: 6, props: { size: [100, 100], fill: '#2EC4B6' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' },
        ]);
        T.select(['a']);
      });
      await sleep(300);
      const time = () => page.evaluate(() => (window as any).__tramme.S.time.peek());
      // Shift+O and Shift+I: no export range, so the chosen clip's edges
      await page.keyboard.down('Shift'); await page.keyboard.press('O'); await page.keyboard.up('Shift');
      expect(await time()).toBeCloseTo(6, 3);
      await page.keyboard.down('Shift'); await page.keyboard.press('I'); await page.keyboard.up('Shift');
      expect(await time()).toBeCloseTo(5, 3);
      // the selection played in a loop: it never leaves the clip's second
      await page.click('.transport [data-loop-range], .transport .icon-btn[title="Loop"]', { button: 'right' });
      await page.waitForSelector('.menu-item');
      await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.trim() === 'Loop the selection')!).click());
      await page.waitForSelector('.tl-loop-range');
      const seen: number[] = [];
      for (let i = 0; i < 12; i++) { await sleep(200); seen.push(await time()); }
      await page.evaluate(() => { (window as any).__tramme.S.playing.value = false; });
      expect(Math.min(...seen)).toBeGreaterThanOrEqual(5 - 1e-3);
      expect(Math.max(...seen)).toBeLessThan(6 + 0.1);
      // the loop button now loops the whole film again
      await page.click('.transport [data-loop-range]');
      expect(await page.$('.tl-loop-range')).toBeNull();
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);

  it('plays with J K L when the settings say so (plan L10.3)', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 20 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en', jklPlayback: true })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      const state = () => page.evaluate(() => { const T = (window as any).__tramme; return { t: T.S.time.peek() as number, rate: T.S.playRate.peek() as number, playing: T.S.playing.peek() as boolean }; });
      await page.evaluate(() => (window as any).__tramme.setTime(10));
      await page.mouse.click(700, 300);
      await page.keyboard.press('l');
      await sleep(100);
      expect((await state()).rate).toBe(1);
      await page.keyboard.press('l');
      await sleep(100);
      expect((await state()).rate).toBe(2);
      expect(await page.$eval('.play-rate', (el) => el.textContent)).toBe('2×');
      const a = (await state()).t; await sleep(600); const b = (await state()).t;
      expect(b - a).toBeGreaterThan(0.8);
      // J: backwards
      await page.keyboard.press('j');
      await sleep(100);
      const c = (await state()).t; await sleep(500); const d = (await state()).t;
      expect((await state()).rate).toBe(-1);
      expect(d).toBeLessThan(c);
      // K: stopped, back to the normal speed
      await page.keyboard.press('k');
      await sleep(100);
      expect(await state()).toMatchObject({ rate: 1, playing: false });
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
