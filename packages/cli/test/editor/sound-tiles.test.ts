// The sounds of the gallery (plan F13.1), in the real editor: a sound's tile shows its length and its kind,
// the pointer resting on it plays it and leaving stops it, and the keyboard's focus does the same.
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('the sounds of the gallery', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('show their length and kind, and play while hovered or focused', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720 });
    try {
      const { page } = p;
      // every sound started or stopped, counted
      await page.evaluateOnNewDocument(() => {
        const w = window as any; w.__heard = { started: 0, stopped: 0 };
        const proto = AudioBufferSourceNode.prototype, start = proto.start, stop = proto.stop;
        proto.start = function (...a: any[]) { w.__heard.started++; return start.apply(this, a as never); };
        proto.stop = function (...a: any[]) { w.__heard.stopped++; return stop.apply(this, a as never); };
      });
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.left-head [role=tab]')].at(-1)?.click(); });
      await page.waitForSelector('.shelf-pick', { timeout: 20_000 });
      await page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.shelf-tabs [role=tab]')].find((x) => x.textContent?.trim() === 'Sounds')?.click(); });
      await page.type('.shelf-head input', 'Reverse swell');
      await page.waitForFunction(() => [...document.querySelectorAll('.shelf-name')].some((x) => x.textContent === 'Reverse swell'), { timeout: 30_000 });
      const shown = await page.evaluate(() => { const b = [...document.querySelectorAll<HTMLElement>('.shelf-pick')].find((x) => x.querySelector('.shelf-name')?.textContent === 'Reverse swell')!; return { seconds: b.querySelector('.shelf-seconds')?.textContent, kind: b.querySelector('.shelf-sub')?.textContent, title: b.title }; });
      expect(shown).toEqual({ seconds: '1.6 s', kind: 'Riser', title: expect.stringContaining('reverse') });
      // hovered: it plays; left: it stops
      const box = await page.evaluate(() => { const b = [...document.querySelectorAll<HTMLElement>('.shelf-pick')].find((x) => x.querySelector('.shelf-name')?.textContent === 'Reverse swell')!; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
      await page.mouse.move(box.x, box.y);
      await page.waitForFunction(() => (window as any).__heard.started >= 1, { timeout: 15_000 });
      await sleep(200);
      await page.mouse.move(2, 2);
      await page.waitForFunction(() => (window as any).__heard.stopped >= 1, { timeout: 5000 });
      // the keyboard: focus plays it, blur stops it
      const before = await page.evaluate(() => ({ ...(window as any).__heard }));
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.shelf-pick')].find((x) => x.querySelector('.shelf-name')?.textContent === 'Reverse swell')!.focus());
      await page.waitForFunction((n) => (window as any).__heard.started > n, { timeout: 15_000 }, before.started);
      await page.evaluate(() => (document.activeElement as HTMLElement).blur());
      await page.waitForFunction((n) => (window as any).__heard.stopped > n, { timeout: 5000 }, before.stopped);
    } finally { await p.close(); }
  }, 240_000);
});
