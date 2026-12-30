// The first film in two minutes (plan S6.2): someone who has never been here, with no account and no AI, goes from the home
// screen to a film saved on their computer: a template, one of its texts, one of its pictures, the export. Each click and
// the words on screen at each step are counted and held under a ceiling, so what stands in the way shows up here first.
// Contributors without Chrome skip it.

import { mkdtempSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME, launch } from '../../src/browser.ts';
import { startEditor, type Editor } from './editor.ts';

/** a plain 64 × 40 picture, as a phone or a camera would give one */
function png(): Buffer {
  const crc = (b: Buffer) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (type: string, data: Buffer) => { const t = Buffer.from(type), len = Buffer.alloc(4), sum = Buffer.alloc(4); len.writeUInt32BE(data.length); sum.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, sum]); };
  const w = 64, h = 40, head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  const rows = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * (w * 3 + 1) + 1 + x * 3; rows[i] = 200; rows[i + 1] = 80 + y * 3; rows[i + 2] = 40 + x * 2; }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

/** the ceilings: clicks from the home screen to the saved file, and the words on screen at any step */
const CLICKS = 6, WORDS = 280;

describe.skipIf(!CHROME)('the first film', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('goes from the home screen to a saved film in a few clicks, nothing in the way', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'tramme-first-film-')), picture = path.join(dir, 'party.png'), downloads = path.join(dir, 'downloads');
    writeFileSync(picture, png());
    const { browser, page } = await launch({ quiet: true });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push((e as Error).message));
    // the file lands in the downloads, as a browser without a save dialog does
    await page.evaluateOnNewDocument(() => { delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker; });
    const cdp = await page.createCDPSession();
    await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
    let clicks = 0;
    const words: Record<string, number> = {};
    const tap = async (selector: string) => { await page.waitForSelector(selector, { visible: true, timeout: 60_000 }); await page.click(selector); clicks++; };
    // the words a person sees at this moment: the text of what is on screen
    const read = async (step: string) => {
      words[step] = await page.evaluate(() => {
        const out: string[] = [];
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          const el = n.parentElement!, r = el.getBoundingClientRect(), st = getComputedStyle(el);
          if (!n.textContent?.trim() || st.visibility === 'hidden' || st.display === 'none' || Number(st.opacity) === 0 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth || r.width === 0) continue;
          out.push(...n.textContent.trim().split(/\s+/));
        }
        return out.length;
      });
    };
    const started = Date.now();
    try {
      await page.setViewport({ width: 1366, height: 800 });
      await page.goto(`${editor.url}/`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      await page.waitForSelector('.template[data-film="logo"]', { timeout: 60_000 });
      await new Promise((r) => setTimeout(r, 1500));
      // nothing covers the home screen of someone who has never been here
      expect(await page.$('.tour-pop, .tour, [data-tour-step]')).toBeNull();
      await read('home');

      // a template: the film opens in the simple view, on what to change
      await tap('.template[data-film="logo"]');
      await page.waitForSelector('[data-simple] [data-fill] [data-fill-kind="text"] textarea', { visible: true, timeout: 60_000 });
      await new Promise((r) => setTimeout(r, 1000));
      expect(await page.$('.tour-pop, .tour, [data-tour-step], .modal')).toBeNull();
      await read('film');

      // its first text
      await tap('[data-fill] [data-fill-kind="text"] textarea');
      await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control');
      await page.keyboard.type('MY PARTY');
      await page.keyboard.press('Tab');
      await page.waitForFunction(() => {
        const d = (window as any).__tramme.S.doc.peek();
        return Object.values(d.compositions[d.root].layers).some((l: any) => l.props?.text === 'MY PARTY');
      }, { timeout: 10_000 });

      // its logo, a picture from the computer
      const before = await page.evaluate(() => Object.keys((window as any).__tramme.S.doc.peek().assets).length);
      const chooser = page.waitForFileChooser({ timeout: 20_000 });
      await tap('[data-fill] [data-fill-kind="logo"] [data-fill-file]');
      await (await chooser).accept([picture]);
      await page.waitForFunction((n) => Object.keys((window as any).__tramme.S.doc.peek().assets).length > n, { timeout: 30_000 }, before);

      // the export, then the file
      await tap('[data-tour="export"]');
      await read('export');
      await tap('.export-go .btn.primary');
      await page.waitForFunction(() => (window as any).__tramme.exportQueue.jobs.some((j: any) => j.status === 'done' || j.status === 'error'), { timeout: 600_000 });
      const failed = await page.evaluate(() => (window as any).__tramme.exportQueue.jobs.find((j: any) => j.status === 'error')?.error ?? '');
      expect(failed).toBe('');
      await tap('.export-saves .btn');
      const saved = await (async () => {
        for (let i = 0; i < 100; i++) {
          const files = (() => { try { return readdirSync(downloads).filter((f) => !f.endsWith('.crdownload')); } catch { return []; } })();
          if (files.length) return files[0];
          await new Promise((r) => setTimeout(r, 200));
        }
        return '';
      })();
      // the film in the format the browser offers first (MP4, or WebM where it has no H.264 encoder)
      expect(saved).toMatch(/\.(mp4|webm)$/);
      expect(statSync(path.join(downloads, saved)).size).toBeGreaterThan(10_000);

      // what it took, for anyone who changes this path
      console.log(`first film: ${clicks} clicks, words on screen ${JSON.stringify(words)}, ${Math.round((Date.now() - started) / 1000)} s with the render`);
      expect(clicks).toBeLessThanOrEqual(CLICKS);
      for (const [step, n] of Object.entries(words)) expect(n, step).toBeLessThanOrEqual(WORDS);
      expect(errors).toEqual([]);
    } finally {
      await browser.close();
    }
  }, 900_000);
});
