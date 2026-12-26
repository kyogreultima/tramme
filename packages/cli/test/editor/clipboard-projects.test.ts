// Layers between projects (plan K13.2): a group copied in one project goes on the system's clipboard as text, with the
// file and the token it uses; pasted in another project, its picture is imported there and its token added. The
// browser's copy and paste events are sent as a person's keys send them. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('layers between projects', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('copies a group in one project and pastes it in another, its picture brought in', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    const made = await fetch(`${editor.url}/api/projects`, { method: 'POST', headers: { 'content-type': 'application/json', origin: editor.url }, body: JSON.stringify({ name: 'Other', fps: 30, duration: 4, width: 1280, height: 720 }) });
    const other = (await made.json() as { id: string }).id;
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        const src = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="36"><rect width="64" height="36" fill="#c8642d"/></svg>');
        T.commit('setup', [
          { op: 'add', path: '/assets/pic', value: { type: 'image', src } },
          { op: 'add', path: '/tokens/brand', value: { type: 'color', value: '#123456' } },
          { op: 'add', path: `/compositions/${c}/layers/g`, value: { type: 'group', name: 'Card', children: ['i', 'r'] } },
          { op: 'add', path: `/compositions/${c}/layers/i`, value: { type: 'image', name: 'Pic', transform: { position: [400, 300] }, props: { image: 'pic', size: [320, 180] } } },
          { op: 'add', path: `/compositions/${c}/layers/r`, value: { type: 'shape.rect', name: 'Band', transform: { position: [400, 450] }, props: { size: [320, 40], fill: '@brand' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'g' }]);
        T.select(['g']);
      });
      await sleep(300);
      // the browser's copy: what it puts on the clipboard
      const text = await page.evaluate(() => { const dt = new DataTransfer(); document.dispatchEvent(new ClipboardEvent('copy', { clipboardData: dt, bubbles: true, cancelable: true })); return dt.getData('text/plain'); });
      expect(text).toContain('"clip/1"');
      const env = JSON.parse(text);
      expect(Object.keys(env.assets)).toEqual(['pic']);
      expect(env.tokens.brand.value).toBe('#123456');
      // the other project, opened in the same tab, and the browser's paste
      await page.goto(`${editor.url}/p/${other}`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      await page.waitForFunction(() => (window as any).__tramme?.S.doc.value && document.querySelector('canvas'), { timeout: 60_000 });
      await sleep(800);
      await page.evaluate((text) => { const dt = new DataTransfer(); dt.setData('text/plain', text); document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, text);
      await page.waitForFunction(() => { const T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; return Object.values(c.layers).some((l: any) => l.type === 'group'); }, { timeout: 20_000 });
      const got = await page.evaluate(() => {
        const T = (window as any).__tramme, doc = T.S.doc.peek(), c = doc.compositions[T.S.compId.peek()];
        const g = Object.values(c.layers).find((l: any) => l.type === 'group') as any;
        const kids = g.children.map((k: string) => c.layers[k]);
        const img = kids.find((l: any) => l.type === 'image');
        return { kids: kids.length, image: img.props.image, asset: doc.assets[img.props.image], token: doc.tokens.brand };
      });
      expect(got.kids).toBe(2);
      expect(got.asset).toBeTruthy();
      expect(got.asset.src.startsWith('data:')).toBe(false);
      expect(got.token.value).toBe('#123456');
      expect(p.errors).toEqual([]);
    } finally {
      await p.close();
      await fetch(`${editor.url}/api/projects/${other}`, { method: 'DELETE', headers: { origin: editor.url } }).catch(() => {});
    }
  }, 180_000);
});
