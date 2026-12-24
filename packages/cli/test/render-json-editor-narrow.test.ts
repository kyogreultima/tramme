// The JSON editors work at 360 px (plan C8): nothing sticks out of a phone-wide inspector; a wide table
// scrolls sideways in its own box. Contributors without Chrome skip it (CHROME_PATH points to one).

import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME, launch } from '../src/browser.ts';
import { Server } from '../src/server.ts';

describe.skipIf(!CHROME)('the JSON editors on a phone', () => {
  let server: Server, close: () => Promise<void>, page: Awaited<ReturnType<typeof launch>>['page'];
  beforeAll(async () => {
    server = new Server({ dir: import.meta.dirname, mounts: [] });
    await server.bundle('jsoned', path.join(import.meta.dirname, 'pages/json-editor.tsx'));
    server.use((_q, res, url) => { if (url.pathname !== '/jsoned') return false; res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><html lang="en"><head><meta name="viewport" content="width=360"><link rel="stylesheet" href="/__tramme/jsoned/json-editor.css"></head><body style="margin:0"><script type="module" src="/__tramme/jsoned/json-editor.js"></script></body></html>'); return true; });
    await server.start();
    const b = await launch();
    page = b.page;
    close = async () => { await b.browser.close(); server.close(); };
    await page.setViewport({ width: 360, height: 900 });
    await page.goto(`http://127.0.0.1:${server.port}/jsoned`);
    await page.waitForFunction('window.READY');
  }, 120_000);
  afterAll(async () => { await close?.(); });

  it('keeps every editor inside the inspector\'s width', async () => {
    const out = await page.evaluate(() => {
      const bad: string[] = [];
      const box = document.querySelector('.inspector')!.getBoundingClientRect();
      for (const el of document.querySelectorAll<HTMLElement>('.prop-case *')) {
        if (el.closest('.json-table-wrap') && !el.classList.contains('json-table-wrap')) continue;
        const r = el.getBoundingClientRect();
        if (r.width && (r.left < box.left - 0.5 || r.right > box.right + 0.5)) bad.push(`${el.closest('.prop-case')!.id} ${el.tagName.toLowerCase()}.${el.className}: ${Math.round(r.left)}..${Math.round(r.right)}`);
      }
      const table = document.querySelector<HTMLElement>('#table .json-table-wrap')!;
      return { bad: bad.slice(0, 12), page: document.documentElement.scrollWidth, styled: getComputedStyle(table).overflowX, cells: document.querySelectorAll('#table tbody .json-cell').length };
    });
    expect(out.bad).toEqual([]);
    expect(out.page).toBeLessThanOrEqual(360);
    expect(out.cells).toBe(8);
    // the editor's own styles are there (a wide table scrolls in its box)
    expect(out.styled).toBe('auto');
  }, 60_000);
});
