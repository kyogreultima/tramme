// Gathering a project (plan N14): the media nothing uses taken out and their files deleted once the user has seen
// how many and how much space they free; a medium's uses listed; a file saved over by another program read again
// when the window comes back. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

// a 1 × 1 PNG; bytes after its end make a file of another size and version
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');

describe.skipIf(!CHROME)('gathering a project', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('takes out the media nothing uses, with the space they free, and reads a changed file again', async () => {
    const p = await openProject(editor.url, { width: 320, height: 180, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      const put = (name: string, body: Buffer) => fetch(`${editor.url}/api/projects/${p.id}/files/assets/${name}`, { method: 'PUT', body: new Uint8Array(body), headers: { origin: editor.url } });
      const spare = Buffer.concat([PNG, Buffer.alloc(300_000)]);
      for (const [name, body] of [['used.png', PNG], ['spare.png', spare]] as const) expect((await put(name, body)).ok).toBe(true);
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, at = `/compositions/${T.S.compId.peek()}`;
        T.commit('media', [
          { op: 'add', path: '/assets/used', value: { type: 'image', src: 'assets/used.png', name: 'Used' } },
          { op: 'add', path: '/assets/spare', value: { type: 'image', src: 'assets/spare.png', name: 'Spare' } },
          { op: 'add', path: `${at}/layers/pic`, value: { type: 'image', name: 'Picture', in: 0, out: 4, transform: { position: [160, 90] }, props: { image: 'used', size: [320, 180] } } },
          { op: 'replace', path: `${at}/order`, value: ['pic'] },
        ]);
      });
      await page.click('[data-tour="left-tab-assets"]');
      await page.waitForSelector('[data-gather]');
      await page.click('[data-gather]');
      // the question names how many and how much
      await page.waitForFunction(() => /1 media are used nowhere: Spare\..*frees 0\.3 MB/.test(document.querySelector('.modal-body')?.textContent ?? ''), { timeout: 10_000 });
      await page.evaluate(() => [...document.querySelectorAll<HTMLButtonElement>('.modal-foot button')].find((b) => b.textContent?.includes('Delete them'))!.click());
      await page.waitForFunction(() => !(window as any).__tramme.S.doc.peek().assets.spare, { timeout: 10_000 });
      await new Promise((r) => setTimeout(r, 500));
      expect((await fetch(`${editor.url}/api/projects/${p.id}/files/assets/spare.png`)).status).toBe(404);
      expect((await fetch(`${editor.url}/api/projects/${p.id}/files/assets/used.png`)).ok).toBe(true);
      expect(await page.evaluate(() => !!(window as any).__tramme.S.doc.peek().assets.used)).toBe(true);
      // the file saved over elsewhere: read again when the window comes back, and said
      await page.evaluate(() => { (window as any).__said = []; new MutationObserver(() => { for (const t of document.querySelectorAll('.toast')) if (!(window as any).__said.includes(t.textContent)) (window as any).__said.push(t.textContent); }).observe(document.body, { childList: true, subtree: true }); });
      expect((await put('used.png', Buffer.concat([PNG, Buffer.alloc(10)]))).ok).toBe(true);
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await page.waitForFunction(() => ((window as any).__said as string[]).some((s) => /Changed elsewhere, read again: Used/.test(s)), { timeout: 10_000 });
    } finally { await p.close(); }
  }, 180_000);
});
