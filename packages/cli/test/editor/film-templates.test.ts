// The home screen's templates (plan S1.1): sorted by use, in three formats, each tile's still drawn by the engine and the
// film itself played on hover; a tap makes the project, its music synthesised as a WAV in it. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('the templates of the home screen', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('shows the templates by use and format, previews them with the engine and makes a project with its music', async () => {
    const p = await openProject(editor.url, { width: 320, height: 180, duration: 2 });
    let made: string | undefined;
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), language: 'en' })); });
      await page.goto(`${editor.url}/`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      await page.waitForSelector('.template[data-film="launch"]', { timeout: 60_000 });
      expect(await page.$$eval('.template', (l) => l.map((b) => (b as HTMLElement).dataset.film))).toEqual(['launch', 'quote', 'countdown', 'logo', 'promo', 'limited', 'event', 'app', 'makeover', 'property', 'restaurant', 'fashion', 'portfolio', 'highlight', 'news5', 'results', 'annual', 'infographic', 'explainer', 'press', 'poll', 'quiz', 'hiring', 'testimonial', 'tutorial', 'recipe', 'lesson', 'podcast', 'lyrics', 'game', 'sport', 'birthday', 'wedding', 'greetings', 'slideshow', 'travel', 'credits', 'waiting', 'endscreen', 'trailer']);

      // each still drawn by the engine: a picture, not a plain fill
      // the first four, in view (the others are drawn when they come into view)
      await page.waitForFunction(() => [...document.querySelectorAll<HTMLElement>('.template')].slice(0, 4).every((b) => b.dataset.state === 'still'), { timeout: 120_000 });
      const pixels = () => page.$eval('.template[data-film="launch"] canvas', (c) => {
        const el = c as HTMLCanvasElement, g = document.createElement('canvas');
        g.width = el.width; g.height = el.height;
        const x = g.getContext('2d')!; x.drawImage(el, 0, 0);
        const d = x.getImageData(0, 0, g.width, g.height).data, seen = new Set<number>();
        for (let i = 0; i < d.length; i += 4 * 7) seen.add((d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | d[i + 2] >> 4);
        return { w: el.width, h: el.height, colours: seen.size, print: el.toDataURL() };
      });
      const still = await pixels();
      if (process.env.LOOK) {
        await page.setViewport({ width: 1400, height: 1500 });
        await page.evaluate(() => document.querySelector('.templates')!.scrollIntoView());
        await page.waitForFunction(() => [...document.querySelectorAll<HTMLElement>('.template')].every((b) => b.dataset.state === 'still'), { timeout: 240_000 });
        await page.screenshot({ path: '/tmp/templates.png' });
        await page.setViewport({ width: 1400, height: 900 });
      }
      // drawn small: the film's longer side at 360 px
      expect(still.w).toBe(360);
      expect(Math.abs(still.h - 203)).toBeLessThanOrEqual(2);
      expect(still.colours).toBeGreaterThan(12);

      // on hover the film plays: the picture changes from frame to frame
      await page.hover('.template[data-film="launch"]');
      await page.waitForFunction(() => document.querySelector<HTMLElement>('.template[data-film="launch"]')!.dataset.state === 'playing', { timeout: 30_000 });
      const a = (await pixels()).print;
      await sleep(900);
      const b = (await pixels()).print;
      expect(a).not.toBe(b);
      await page.mouse.move(2, 2);
      await page.waitForFunction(() => document.querySelector<HTMLElement>('.template[data-film="launch"]')!.dataset.state === 'still', { timeout: 30_000 });

      // by use, then in the upright format: the tiles drawn again, upright
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.templates-bar .chip')].find((c) => c.textContent === 'Celebrate and screens')!.click());
      expect(await page.$$eval('.template', (l) => l.map((b) => (b as HTMLElement).dataset.film))).toEqual(['countdown', 'logo', 'birthday', 'wedding', 'greetings', 'slideshow', 'travel', 'credits', 'waiting', 'endscreen', 'trailer']);
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.templates-bar .seg button')].find((c) => c.textContent === '9:16')!.click());
      await page.waitForFunction(() => { const c = document.querySelector<HTMLCanvasElement>('.template[data-film="countdown"] canvas'); return c && c.height === 360 && Math.abs(c.width - 203) <= 3; }, { timeout: 60_000 });

      // at 360 px the shelf holds in the screen
      await page.setViewport({ width: 360, height: 780 });
      await sleep(300);
      expect(await page.$eval('.templates', (s) => s.scrollWidth <= s.clientWidth + 1)).toBe(true);
      await page.setViewport({ width: 1400, height: 900 });

      // a tap: the project made in that format, its music a WAV in its files, its checks quiet
      await page.click('.template[data-film="countdown"]');
      await page.waitForFunction(() => /\/p\//.test(location.pathname) && (window as any).__tramme?.S.doc.value, { timeout: 120_000 });
      made = await page.evaluate(() => location.pathname.split('/p/')[1].split(/[/?#]/)[0]);
      const doc = await page.evaluate(() => (window as any).__tramme.S.doc.peek());
      const root = doc.compositions[doc.root];
      expect([root.width, root.height]).toEqual([1080, 1920]);
      expect(doc.assets.music.src).toBe('assets/music/tense.wav');
      const wav = new Uint8Array(await (await fetch(`${editor.url}/api/projects/${made}/files/assets/music/tense.wav`)).arrayBuffer());
      expect(new TextDecoder().decode(wav.slice(0, 4))).toBe('RIFF');
      expect(new TextDecoder().decode(wav.slice(8, 12))).toBe('WAVE');
      // mono 24 kHz 16-bit for the whole film
      expect(wav.length).toBeGreaterThan(24_000 * 2 * root.duration * 0.95);
      const sound = new Int16Array(wav.buffer, 44, Math.floor((wav.length - 44) / 2));
      let peak = 0;
      for (let i = 0; i < sound.length; i += 13) peak = Math.max(peak, Math.abs(sound[i]));
      expect(peak).toBeGreaterThan(3000);
      expect(p.errors).toEqual([]);
    } finally {
      if (made) await fetch(`${editor.url}/api/projects/${made}`, { method: 'DELETE', headers: { origin: editor.url } }).catch(() => {});
      await p.close();
    }
  }, 400_000);
});
