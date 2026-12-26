// Nested compositions (plan L12): an instance made unique and swapped from its menu, a composition whose duration follows
// its content. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('nested compositions', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('makes an instance unique, swaps it, and follows the content', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 8 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: '/compositions/card', value: { name: 'Card', width: 1280, height: 720, fps: 30, duration: 2, order: [], layers: {} } },
          { op: 'add', path: '/compositions/other', value: { name: 'Other', width: 1280, height: 720, fps: 30, duration: 2, order: [], layers: {} } },
          { op: 'add', path: `/compositions/${c}/layers/i1`, value: { type: 'comp', name: 'First', in: 0, out: 3, props: { comp: 'card' } } },
          { op: 'add', path: `/compositions/${c}/layers/i2`, value: { type: 'comp', name: 'Second', in: 3, out: 5, props: { comp: 'card' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'i1' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'i2' },
        ]);
      });
      await sleep(300);
      const doc = () => page.evaluate(() => { const T = (window as any).__tramme; return { d: T.S.doc.peek(), c: T.S.compId.peek() }; });
      const menuPick = async (label: string) => { await page.waitForSelector('.menu-item'); await page.evaluate((l) => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.trim().startsWith(l))!).click(), label); await sleep(250); };
      await page.click('.tree-row[data-layer="i2"]', { button: 'right' });
      await menuPick('Make unique');
      let { d, c } = await doc();
      expect(d.compositions[c].layers.i2.props.comp).toBe('card-copy');
      expect(d.compositions['card-copy'].name).toBe('Card (copy)');
      await page.click('.tree-row[data-layer="i1"]', { button: 'right' });
      await menuPick('Replace with');
      await menuPick('Other');
      ({ d, c } = await doc());
      expect(d.compositions[c].layers.i1.props.comp).toBe('other');
      // the duration follows the content: 5 s now, then 6 s once the last clip is longer
      await page.click('.tl-ruler', { button: 'right', offset: { x: 30, y: 20 } });
      await menuPick('Duration follows the content');
      ({ d, c } = await doc());
      expect(d.compositions[c].duration).toBe(5);
      await page.evaluate(() => { const T = (window as any).__tramme, c = T.S.compId.peek(); T.commit('longer', [{ op: 'replace', path: `/compositions/${c}/layers/i2/out`, value: 6 }]); });
      ({ d, c } = await doc());
      expect(d.compositions[c].duration).toBe(6);
      // one undo takes back the clip and the duration together
      await page.evaluate(() => (window as any).__tramme.undo());
      ({ d, c } = await doc());
      expect([d.compositions[c].layers.i2.out, d.compositions[c].duration]).toEqual([5, 5]);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);

  it('opens an instance in place, the rest around it, its parent time shown (plan L12.2)', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 8 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      const main = await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: '/compositions/card', value: { name: 'Card', width: 400, height: 300, fps: 30, duration: 4, order: ['dot'], layers: { dot: { type: 'shape.ellipse', props: { size: [80, 80], fill: '#F59E0B' }, transform: { position: [200, 150] } } } } },
          { op: 'add', path: `/compositions/${c}/layers/bg`, value: { type: 'shape.rect', name: 'Back', props: { size: [1280, 720], fill: '#3B82F6' }, transform: { position: [640, 360] } } },
          { op: 'add', path: `/compositions/${c}/layers/i1`, value: { type: 'comp', name: 'Card', in: 2, out: 6, transform: { position: [640, 360] }, props: { comp: 'card' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'bg' }, { op: 'add', path: `/compositions/${c}/order/-`, value: 'i1' },
        ]);
        T.setTime(3);
        return c;
      });
      await sleep(300);
      await page.click('.tree-row[data-layer="i1"]', { button: 'right' });
      await page.waitForSelector('.menu-item');
      await page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.trim().startsWith('Open in place'))!).click());
      await page.waitForFunction(() => (window as any).__tramme.S.compId.peek() === 'card');
      // inside, the playhead is on the same moment: 1 s into the card
      expect(await page.evaluate(() => (window as any).__tramme.S.time.peek())).toBeCloseTo(1, 3);
      await page.waitForSelector('[data-parent-time]');
      expect(await page.$eval('[data-parent-time]', (el) => el.textContent)).toContain('00:03:00');
      // the main picture drawn around the card
      await page.waitForSelector('[data-parent-around] image', { timeout: 20_000 });
      // placed as the instance sits: the main frame (1280 × 720) is 3.2 times the card's width, around it
      const box = await page.evaluate(() => { const i = document.querySelector('[data-parent-around] image')!.getBoundingClientRect(), st = document.querySelector('.viewport .stage')!.getBoundingClientRect(); return { iw: i.width, sw: st.width, il: i.left, sl: st.left, ir: i.right, sr: st.right }; });
      expect(box.iw / box.sw).toBeCloseTo(3.2, 1);
      expect(box.il).toBeLessThan(box.sl);
      expect(box.ir).toBeGreaterThan(box.sr);
      // back to the main composition at that moment
      await page.click('[data-parent-time]');
      await page.waitForFunction((m) => (window as any).__tramme.S.compId.peek() === m, {}, main);
      expect(await page.evaluate(() => (window as any).__tramme.S.time.peek())).toBeCloseTo(3, 3);
      expect(await page.$('[data-parent-time]')).toBeNull();
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);

  it('freezes an instance from the playhead and draws its time curve (plan L12.3)', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 8 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: '/compositions/card', value: { name: 'Card', width: 400, height: 300, fps: 30, duration: 4, order: [], layers: {} } },
          { op: 'add', path: `/compositions/${c}/layers/i1`, value: { type: 'comp', name: 'Card', in: 2, out: 6, props: { comp: 'card' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'i1' },
        ]);
        T.setTime(3);
      });
      await sleep(300);
      await page.click('.tree-row[data-layer="i1"]', { button: 'right' });
      const pick = async (label: string) => { await page.waitForSelector('.menu-item'); await page.evaluate((l) => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.trim() === l)!).click(), label); await sleep(250); };
      await pick('Time');
      await pick('Freeze');
      const remap = await page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].layers.i1.props.remap; });
      expect(remap.$k.map((k: { t: number; v: number }) => [k.t, k.v])).toEqual([[2, 0], [3, 1], [6, 1]]);
      await page.waitForSelector('.clip[data-layer="i1"] .time-curve polyline');
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
