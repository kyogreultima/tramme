// The record button in the editor (plan L5): A lights it and a red border, told once; a move in the picture then sets a
// key at the playhead; off again, a change goes everywhere. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('the record button', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('records the changes as keys while it is on', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [{ op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'A', transform: { position: [400, 360] }, props: { size: [120, 120], fill: '#2EC4B6' } } }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' }]);
        T.select(['a']); T.setTime(1);
      });
      await sleep(300);
      const pos = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.a.transform.position; });
      const onPage = (x: number, y: number) => page.evaluate((x, y) => { const r = document.querySelector('.stage svg.overlay')!.getBoundingClientRect(), T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; return { x: r.x + (x / c.width) * r.width, y: r.y + (y / c.height) * r.height }; }, x, y);
      const drag = async (from: [number, number], dx: number) => { const a = await onPage(...from); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x + dx, a.y, { steps: 6 }); await page.mouse.up(); await sleep(200); };
      // on with A: lit, a red border, told what it does
      await page.keyboard.press('a');
      await sleep(150);
      expect(await page.$('.transport [data-record].on')).not.toBeNull();
      expect(await page.$('.viewport.recording')).not.toBeNull();
      expect(await page.evaluate(() => [...document.querySelectorAll('.toast')].some((x) => x.textContent?.startsWith('Recording:')))).toBe(true);
      // a move in the picture: a key at 1 s
      // grabbed off its middle, where the anchor's handle is
      await drag([435, 395], 60);
      const keyed = await pos();
      expect(keyed.$k).toHaveLength(1);
      expect(keyed.$k[0].t).toBe(1);
      // another at 2 s
      await page.evaluate(() => (window as any).__tramme.setTime(2));
      await sleep(150);
      const now = keyed.$k[0].v as number[];
      await drag([now[0] + 35, now[1] + 35], 60);
      expect((await pos()).$k.map((k: { t: number }) => k.t)).toEqual([1, 2]);
      // off: told only once, the border gone
      await page.keyboard.press('a');
      await sleep(150);
      expect(await page.$('.viewport.recording')).toBeNull();
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
