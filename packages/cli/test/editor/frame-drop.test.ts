// A picture or a composition of the project dropped on a mockup frame in the real editor (plan F10.2):
// the frame becomes its parts where it stands, the picture covering its screen, as one undo; dropped
// again with a composition, the screen shows it instead. Contributors without Chrome skip it.

import type { Page } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** drags something of the project (an asset or a composition) over the middle of the picture and drops it there */
const dropOnPicture = (page: Page, mime: string, id: string) => page.evaluate((type, value) => {
  const v = document.querySelector('.viewport canvas, .viewport .stage') as HTMLElement, r = v.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2, target = document.elementFromPoint(x, y)!;
  const dt = new DataTransfer();
  dt.setData(type, value);
  for (const kind of ['dragenter', 'dragover', 'drop']) target.dispatchEvent(new DragEvent(kind, { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
}, mime, id);
/** waits until the frame is as expected (a drop answers from the plugin's sandbox), then reads it */
const settled = async (page: Page, type: string) => { await page.waitForFunction((t) => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.lap?.type === t; }, { timeout: 10_000 }, type).catch(() => {}); return shape(page); };
const shape = (page: Page) => page.evaluate(() => {
  const T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()], l = c.layers.lap;
  if (l.type !== 'group') return { type: l.type };
  const content = c.layers[l.children[2]];
  return { type: l.type, parts: l.children.map((k: string) => c.layers[k].type), fill: content.children.map((k: string) => `${c.layers[k].type}:${c.layers[k].props.image ?? c.layers[k].props.comp}`) };
});

describe.skipIf(!CHROME)('dropping on a mockup frame', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('covers the screen with the picture, then with a composition', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek(), d = T.S.doc.peek(), comp = d.compositions[c];
        const src = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="36"><rect width="64" height="36" fill="#c8642d"/></svg>');
        T.commit('add', [
          { op: 'add', path: '/assets/pic', value: { type: 'image', src } },
          { op: 'add', path: '/compositions/app', value: { name: 'App', width: 400, height: 800, fps: 30, duration: 2, layers: {}, order: [] } },
          { op: 'add', path: `/compositions/${c}/layers/lap`, value: { type: 'ui.device', name: 'Laptop', transform: { position: [comp.width / 2, comp.height / 2] }, props: { device: 'laptop', size: [Math.round(comp.width * 0.6), Math.round(comp.width * 0.375)] } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'lap' },
        ]);
      });
      // the frame's pack copied into the project (the first use of its layer does it), its tool reached
      await page.waitForFunction(() => { const T = (window as any).__tramme, d = T.S.doc.peek(); return T.S.registry.peek().hasTool('device-screen') && Object.values<any>(d.assets).some((a) => a.type === 'module' && /walkthrough/.test(a.src)) && d.compositions[T.S.compId.peek()].layers.lap; }, { timeout: 30_000 });
      await sleep(800);
      // the picture: the frame in its parts, the picture on its screen
      await dropOnPicture(page, 'application/x-tramme-asset', 'pic');
      expect(await settled(page, 'group')).toEqual({ type: 'group', parts: ['ui.device', 'shape.rect', 'group', 'ui.device'], fill: ['image:pic'] });
      // one undo: the frame as it was
      await page.evaluate(() => (window as any).__tramme.undo());
      expect(await settled(page, 'ui.device')).toEqual({ type: 'ui.device' });
      // again (once the picture has been drawn again: what is under the pointer is read from it), then a composition in its place
      await sleep(1200);
      await dropOnPicture(page, 'application/x-tramme-asset', 'pic');
      await settled(page, 'group');
      await sleep(1200);
      await dropOnPicture(page, 'application/x-tramme-comp', 'app');
      await page.waitForFunction(() => { const T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; return Object.values<any>(c.layers).some((l) => l.type === 'comp'); }, { timeout: 10_000 }).catch(() => {});
      expect(await shape(page)).toEqual({ type: 'group', parts: ['ui.device', 'shape.rect', 'group', 'ui.device'], fill: ['comp:app'] });
    } finally { await p.close(); }
  }, 180_000);
});
