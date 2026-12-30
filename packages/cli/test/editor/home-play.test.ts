// A project's card plays its film on hover, and the editor's menu of recent projects opens another (plan S3.3).
// Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

describe.skipIf(!CHROME)('the cards that play and the recent projects', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('plays a card on hover and switches project from the top bar', async () => {
    const r = await fetch(`${editor.url}/api/projects`, { method: 'POST', headers: { 'content-type': 'application/json', origin: editor.url }, body: JSON.stringify({ name: 'S33 Other', fps: 30, duration: 2, width: 640, height: 360 }) });
    const other = ((await r.json()) as any).id as string;
    const p = await openProject(editor.url, { width: 640, height: 360, duration: 3 });
    try {
      const { page } = p;
      await page.evaluate(() => {
        localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), language: 'en' }));
        const T = (window as any).__tramme, root = T.S.doc.peek().root;
        T.commit('a title', [
          { op: 'add', path: `/compositions/${root}/layers/title`, value: { type: 'text', name: 'Title', props: { text: 'Hello there', size: 96 } } },
          { op: 'add', path: `/compositions/${root}/order/-`, value: 'title' },
        ]);
      });
      // saved before the home screen reads it
      for (let i = 0; i < 60; i++) {
        const doc = await (await fetch(`${editor.url}/api/projects/${p.id}/files/document.tramme.json`)).json() as any;
        if (doc.compositions[doc.root].layers.title) break;
        await new Promise((r) => setTimeout(r, 500));
        if (i === 59) throw new Error('the title was never saved');
      }

      // the recent projects: the other one offered, a tap opens it
      await page.click('[data-recent]');
      await page.waitForSelector('[role=menuitem]');
      const offered = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[role=menuitem]')].map((b) => b.textContent?.trim() ?? ''));
      expect(offered.some((x) => x.startsWith('S33 Other'))).toBe(true);
      expect(offered.some((x) => x.startsWith('Gestures'))).toBe(false);
      await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[role=menuitem]')].find((b) => b.textContent?.trim().startsWith('S33 Other'))!.click());
      await page.waitForFunction((id) => location.pathname.includes(id) && (window as any).__tramme?.S.doc.value, { timeout: 60_000 }, other);
      // and from there, the first one first
      await page.click('[data-recent]');
      await page.waitForSelector('[role=menuitem]');
      const back = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[role=menuitem]')].map((b) => b.textContent?.trim() ?? '').filter((x) => x && x !== 'All projects'));
      expect(back[0]).toMatch(/^Gestures/);
      await page.keyboard.press('Escape');

      // the card of the first plays its film while the pointer is on it
      await page.goto(`${editor.url}/`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      await page.waitForSelector(`[data-card="${p.id}"]`, { timeout: 60_000 });
      await page.hover(`[data-card="${p.id}"] .card-thumb`);
      await page.waitForSelector(`[data-card="${p.id}"] [data-card-play]`, { timeout: 30_000 });
      const lit = (id: string) => page.$eval(`[data-card="${id}"] canvas.card-play`, (c) => {
        const el = c as HTMLCanvasElement, d = el.getContext('2d')!.getImageData(0, 0, el.width, el.height).data;
        let lit = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i] > 90 && d[i + 1] > 90 && d[i + 2] > 90) lit++;
        return { w: el.width, lit };
      });
      await page.waitForFunction((id) => { const el = document.querySelector<HTMLCanvasElement>(`[data-card="${id}"] canvas.card-play`); if (!el?.width) return false; const d = el.getContext('2d')!.getImageData(0, 0, el.width, el.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 90 && d[i + 1] > 90 && d[i + 2] > 90) n++; return n > 20; }, { timeout: 15_000 }, p.id).catch(() => {});
      const drawn = await lit(p.id);
      expect(drawn.w).toBeGreaterThan(0);
      expect(drawn.w).toBeLessThanOrEqual(320);
      expect(drawn.lit).toBeGreaterThan(20);
      // the picture back once the pointer leaves
      await page.mouse.move(2, 2);
      await page.waitForFunction((id) => !document.querySelector(`[data-card="${id}"] [data-card-play]`), { timeout: 10_000 }, p.id);
      expect(p.errors).toEqual([]);
    } finally {
      await fetch(`${editor.url}/api/projects/${other}`, { method: 'DELETE', headers: { origin: editor.url } }).catch(() => {});
      await p.close();
    }
  }, 240_000);
});
