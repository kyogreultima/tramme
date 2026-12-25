// The Library's Media tab (plan F17.2), in the real editor, the free libraries answering as their APIs do
// (served here, the network being stubbed): a photo found with French words and kept with the mouse, a clip
// with the keyboard, an icon with a finger; an emoji dropped on the picture lands where it is dropped, another
// dropped on the timeline starts at that moment. Without the network the icons and emoji stay. Contributors
// without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { HTTPRequest, Page } from 'puppeteer-core';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const PHOTOS = { photos: [{ id: 11, width: 1600, height: 900, url: 'https://www.pexels.com/photo/11/', photographer: 'Pia', alt: 'A red car', src: { original: 'https://img.test/car.png', large2x: 'https://img.test/car.png', medium: 'https://img.test/car-t.png' } }] };
const VIDEOS = { videos: [{ id: 22, width: 1920, height: 1080, url: 'https://www.pexels.com/video/22/', image: 'https://img.test/road-t.png', duration: 8, user: { name: 'Vik' }, video_files: [{ link: 'https://img.test/road.mp4', width: 1920, file_type: 'video/mp4' }] }] };

/** the libraries, answering; offline: nothing answers but the editor itself */
function serve(page: Page, asked: string[], state: { offline: boolean }) {
  page.on('request', (r: HTTPRequest) => {
    const url = r.url();
    if (url.includes('/api/stock/pexels/')) { asked.push(url); return void (state.offline ? r.abort() : r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(url.includes('/videos') ? VIDEOS : PHOTOS) })); }
    if (url.startsWith('https://api.openverse.org/')) { asked.push(url); return void (state.offline ? r.abort() : r.respond({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"results":[]}' })); }
    if (url.startsWith('https://img.test/')) return void (state.offline ? r.abort() : r.respond({ status: 200, contentType: url.endsWith('.mp4') ? 'video/mp4' : 'image/png', headers: { 'access-control-allow-origin': '*' }, body: PNG }));
    return void r.continue();
  });
}

describe.skipIf(!CHROME)('the Media tab', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('finds and places a photo, a clip and an icon with the mouse, the keyboard and a finger, and by a drop', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 10 }, { width: 1400, height: 900, touch: false });
    const asked: string[] = [], state = { offline: false };
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await page.setRequestInterception(true);
      serve(page, asked, state);
      await p.open();
      const doc = () => page.evaluate(() => (window as any).__tramme.S.doc.peek());
      const apply = async () => {
        await page.waitForFunction(() => (window as any).__tramme.S.proposal.peek()?.status === 'pending', { timeout: 30_000 });
        await page.waitForSelector('.banner.ai .btn.primary', { timeout: 10_000 });
        await page.click('.banner.ai .btn.primary');
        await page.waitForFunction(() => (window as any).__tramme.S.proposal.peek()?.status !== 'pending', { timeout: 10_000 });
      };
      const chip = (label: string) => page.evaluate((l) => [...document.querySelectorAll<HTMLElement>('.shelf-tabs .chip, .media-kinds .chip')].find((x) => x.textContent?.trim() === l)!.click(), label);
      const search = async (words: string) => {
        await page.click('.shelf-head input');
        await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control');
        await page.keyboard.press('Backspace');
        await page.type('.shelf-head input', words);
      };
      const tile = (name: string) => page.waitForFunction((n) => [...document.querySelectorAll<HTMLElement>('.shelf-pick')].find((x) => x.querySelector('.shelf-name')?.textContent === n) ?? null, { timeout: 20_000 }, name);

      await page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.left-head [role=tab]')].at(-1)?.click(); });
      await page.waitForSelector('.shelf-tabs', { timeout: 20_000 });
      await chip('Media');
      // a photo, found with French words (put in English for the libraries), kept with the mouse
      await search('voiture rouge');
      await ((await tile('A red car')).asElement() as import('puppeteer-core').ElementHandle<Element>).click();
      expect(asked.some((u) => u.includes('/photos') && u.includes('query=car+red'))).toBe(true);
      await apply();
      expect(Object.values((await doc()).assets).some((a: any) => a.type === 'image' && a.src === 'assets/stock/stock-pexels-11.png')).toBe(true);

      // a clip, with the keyboard: its tile focused, Enter
      await chip('Clips');
      await tile('Clip 22');
      await page.evaluate(() => document.querySelector<HTMLElement>('.shelf-pick')!.focus());
      await page.keyboard.press('Enter');
      await apply();
      expect(Object.values((await doc()).assets).some((a: any) => a.type === 'video')).toBe(true);

      // an icon, with a finger: a tap on its tile
      await chip('Icons');
      await search('fusée');
      const rocket = (await tile('rocket')).asElement() as import('puppeteer-core').ElementHandle<Element>;
      const box = (await rocket.boundingBox())!;
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      await apply();
      expect(Object.values((await doc()).compositions.main.layers).some((l: any) => l.name === 'icon:rocket')).toBe(true);

      // an emoji dragged onto the picture: where it is dropped
      await chip('Emoji');
      await search('feu');
      await tile('fire');
      const dropped = await page.evaluate(() => {
        const from = [...document.querySelectorAll<HTMLElement>('.shelf-pick')].find((x) => x.querySelector('.shelf-name')?.textContent === 'fire')!;
        const to = document.querySelector<HTMLElement>('.viewport canvas')!, r = to.getBoundingClientRect();
        const dt = new DataTransfer();
        from.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
        const at = { clientX: r.left + r.width * 0.25, clientY: r.top + r.height * 0.25 };
        to.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, ...at }));
        to.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, ...at }));
        return true;
      });
      expect(dropped).toBe(true);
      await apply();
      const fire = Object.values((await doc()).compositions.main.layers).find((l: any) => l.name === 'fire') as any;
      expect(fire.transform.position[0]).toBeLessThan(640);
      expect(fire.transform.position[1]).toBeLessThan(360);

      // an emoji dropped on the timeline: it starts at the moment it is dropped
      await search('étincelles');
      await tile('sparkles');
      await page.evaluate(() => {
        const from = [...document.querySelectorAll<HTMLElement>('.shelf-pick')].find((x) => x.querySelector('.shelf-name')?.textContent === 'sparkles')!;
        const to = document.querySelector<HTMLElement>('.tl-content')!, r = to.getBoundingClientRect();
        const dt = new DataTransfer();
        from.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
        const at = { clientX: r.left + 200, clientY: r.top + 10 };
        to.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, ...at }));
        to.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, ...at }));
      });
      await apply();
      const moment = await page.evaluate(() => (window as any).__tramme.S.time.peek());
      expect(moment).toBeGreaterThan(0);
      const sparkles = Object.values((await doc()).compositions.main.layers).find((l: any) => l.name === 'sparkles') as any;
      expect(sparkles.in).toBeCloseTo(moment, 2);

      // the photos once more, by a chip
      await chip('Photos');
      await search('voiture');
      await tile('A red car');

      // offline: the photos say why they are missing, the icons are still here
      state.offline = true;
      await search('montagne');
      await page.waitForFunction(() => document.querySelector('.media-bar')?.textContent?.includes('need the network'), { timeout: 20_000 });
      await chip('Icons');
      await tile('mountain');
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 300_000);
});
