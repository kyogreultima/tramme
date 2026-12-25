// A project saved by a later Tramme (plan E11), opened in the editor that `pnpm dev:local` starts: it
// opens read-only with a message, a change is refused in words, and the document is never written,
// so nothing this version cannot read is lost. Contributors without Chrome skip it.

import type { HTTPRequest } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('a project from a later version', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  const later = {
    'a later schema': (doc: any) => ({ ...doc, schema: 'tramme/2' }),
    'settings this version does not know': (doc: any) => { const comp = doc.compositions[doc.root]; comp.layers.box.depth = { focus: 3 }; return { ...doc, grading: 'film' }; },
  };

  for (const [name, make] of Object.entries(later)) {
    it(name, async () => {
      const p = await openProject(editor.url);
      try {
        // the project as a later version would have saved it: a layer, and what this version cannot read
        const doc = await p.page.evaluate(() => structuredClone((window as any).__tramme.S.doc.peek()));
        const comp = doc.compositions[doc.root];
        comp.layers.box = { type: 'shape', name: 'Box', in: 0, out: comp.duration, props: {} };
        comp.order.push('box');
        const text = JSON.stringify(make(doc), null, 2);
        const written: string[] = [];
        await p.page.setRequestInterception(true);
        p.page.on('request', (r: HTTPRequest) => {
          if (!r.url().includes('document.tramme.json')) return void r.continue();
          if (r.method() === 'GET') return void r.respond({ status: 200, contentType: 'application/json', headers: { etag: '"later"' }, body: text });
          written.push(r.method());
          return void r.respond({ status: 200, contentType: 'application/json', body: '{"path":"document.tramme.json","size":0,"etag":"x","modified":"now"}' });
        });
        await p.open();
        // said at the top of the screen
        const notice = await p.page.$eval('.later-doc', (el) => el.textContent ?? '').catch(() => '');
        expect(notice).toMatch(/read-only/);
        // a change, made as a person makes it: refused, in words
        await p.page.evaluate(() => (window as any).__tramme.select(['box']));
        await p.page.keyboard.press('Delete');
        await sleep(300);
        const toast = await p.page.$$eval('.toast', (els) => els.map((e) => e.textContent).join(' '));
        expect(toast).toMatch(/newer version of Tramme/);
        const kept = await p.page.evaluate(() => (window as any).__tramme.S.doc.peek().compositions[(window as any).__tramme.S.doc.peek().root].order as string[]);
        expect(kept).toContain('box');
        // and never written, even after the saves would have gone
        await p.page.evaluate(() => (window as any).__tramme.commit('try', [{ op: 'remove', path: '/compositions/x' }]));
        await sleep(2000);
        expect(written).toEqual([]);
        expect(p.errors).toEqual([]);
      } finally { await p.close(); }
    }, 180_000);
  }
});
