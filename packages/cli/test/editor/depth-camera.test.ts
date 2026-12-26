// Camera and depth (plan K17), with the mouse: the depth views, a layer dragged further away there, the camera moved
// and zoomed with its tool, a click focusing it on a layer, and a camera move from the panel. Contributors without
// Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('camera and depth', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('shows the depth views and drives the camera', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/camera`, value: { blur: 8 } },
          { op: 'add', path: `/compositions/${c}/layers/back`, value: { type: 'shape.rect', name: 'Back', transform: { position: [640, 360], depth: 800 }, props: { size: [600, 300], fill: '#2EC4B6' } } },
          { op: 'add', path: `/compositions/${c}/layers/front`, value: { type: 'shape.rect', name: 'Front', transform: { position: [300, 500] }, props: { size: [200, 100], fill: '#FF4F79' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'back' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'front' }]);
      });
      await sleep(400);
      const doc = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()]; });
      // the depth views
      await page.click('.toolbar .depth-toggle');
      await page.waitForSelector('.depth-panel [data-depth-layer="front"]');
      expect(await page.$$eval('.depth-x .depth-layer', (x) => x.length)).toBe(2);
      // the front layer dragged further away in the view from above
      const fl = await page.$eval('.depth-x [data-depth-layer="front"]', (x) => { const r = x.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
      await page.mouse.move(fl.x, fl.y); await page.mouse.down(); await page.mouse.move(fl.x, fl.y - 30, { steps: 5 }); await page.mouse.up();
      await sleep(150);
      expect((await doc()).layers.front.transform.depth).toBeGreaterThan(100);
      await page.evaluate(() => (window as any).__tramme.undo());
      // the camera tool, the views put away: a drag moves the camera, the picture following the pointer
      await page.click('.toolbar .depth-toggle');
      await page.keyboard.press('c');
      expect(await page.evaluate(() => (window as any).__tramme.S.tool.peek())).toBe('camera');
      const onPage = (x: number, y: number) => page.evaluate((x, y) => { const r = document.querySelector('.stage svg.overlay')!.getBoundingClientRect(), T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; return { x: r.x + (x / c.width) * r.width, y: r.y + (y / c.height) * r.height }; }, x, y);
      const a = await onPage(150, 120), b = await onPage(250, 120);
      await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 5 }); await page.mouse.up();
      await sleep(150);
      const pan = (await doc()).camera.pan;
      expect(Math.round(pan[0])).toBeLessThan(-90);
      // the wheel zooms it
      await page.mouse.move(a.x, a.y);
      await page.mouse.wheel({ deltaY: -200 });
      await sleep(150);
      expect((await doc()).camera.zoom).toBeGreaterThan(1.2);
      // a click on the back layer focuses there
      await page.evaluate(() => { const T = (window as any).__tramme, c = T.S.compId.peek(); T.commit('reset', [{ op: 'replace', path: `/compositions/${c}/camera`, value: { blur: 8 } }]); });
      await sleep(200);
      const back = await onPage(600, 300);
      await page.mouse.click(back.x, back.y);
      await sleep(150);
      expect((await doc()).camera.focus).toBe(800);
      // a camera move from the panel, on a picture chosen
      await page.keyboard.press('Escape');
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        const src = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="36"><rect width="64" height="36" fill="#c8642d"/></svg>');
        T.commit('pic', [{ op: 'add', path: '/assets/pic', value: { type: 'image', src } }, { op: 'add', path: `/compositions/${c}/layers/pic`, value: { type: 'image', name: 'Pic', transform: { position: [640, 360] }, props: { image: 'pic', size: [1280, 720] } } }, { op: 'add', path: `/compositions/${c}/order/0`, value: 'pic' }]);
        T.select(['pic']);
      });
      await page.click('.toolbar .depth-toggle');
      await page.waitForSelector('.depth-panel');
      await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.depth-panel .btn')].find((x) => x.textContent?.includes('Camera moves'))!).click());
      await page.waitForFunction(() => document.querySelectorAll('.menu-item').length >= 8, { timeout: 5_000 });
      const before = JSON.stringify((await doc()).layers.pic.transform);
      await page.evaluate(() => (document.querySelectorAll<HTMLElement>('.menu-item')[0]).click());
      await sleep(200);
      expect(JSON.stringify((await doc()).layers.pic.transform)).not.toBe(before);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
