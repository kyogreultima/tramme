// Two versions compared in the editor (plan S8.2): a version and the film now side by side and under a curtain, at the
// same instant, a frame at a time; a layer taken out since taken back with one press. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('comparing versions', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('shows a version beside the film, frame by frame, and takes a layer back', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 4 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('Two squares', [
          { op: 'add', path: `/compositions/${c}/layers/teal`, value: { type: 'shape.rect', name: 'Teal', in: 0, out: 4, transform: { position: [400, 360] }, props: { size: [300, 300], fill: '#2EC4B6' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'teal' },
          { op: 'add', path: `/compositions/${c}/layers/gold`, value: { type: 'shape.rect', name: 'Gold', in: 0, out: 4, transform: { position: [880, 360] }, props: { size: [300, 300], fill: '#FF9F1C' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'gold' },
        ]);
      });
      // a version of the two squares, then the gold one taken out and the teal one painted red
      await page.click('[data-tour="versions"]');
      await page.waitForSelector('.versions-pop');
      await page.click('.versions-pop > .btn');
      await page.waitForSelector('.versions-row [data-version-compare-open]', { timeout: 20_000 });
      await page.keyboard.press('Escape');
      const changed = await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        return T.commit('Changes', [{ op: 'remove', path: `/compositions/${c}/order/1` }, { op: 'remove', path: `/compositions/${c}/layers/gold` }, { op: 'replace', path: `/compositions/${c}/layers/teal/props/fill`, value: '#E71D36' }]);
      });
      expect(changed).toBe(true);
      await sleep(300);

      await page.click('[data-tour="versions"]');
      await page.waitForSelector('.versions-row [data-version-compare-open]');
      await page.click('.versions-row [data-version-compare-open]');
      await page.waitForSelector('[data-version-compare]');
      // side by side: the version and the film now, two pictures that differ
      await page.waitForFunction(() => [...document.querySelectorAll('[data-version-compare] img')].filter((i) => (i as HTMLImageElement).naturalWidth > 0).length === 2, { timeout: 30_000 });
      const [left, right] = await page.$$eval('[data-version-compare] img', (els) => els.map((e) => (e as HTMLImageElement).src));
      expect(left).not.toBe(right);
      // a frame further, the same instant on both sides
      const t0 = await page.$eval('[data-compare-time]', (e) => e.textContent);
      await page.click('[data-compare-step="1"]');
      await page.waitForFunction((was) => document.querySelector('[data-compare-time]')?.textContent !== was, {}, t0);
      // under a curtain: both pictures stacked, the older one cut at the curtain
      await page.click('[data-version-compare] .seg button:nth-child(2)');
      await page.waitForFunction(() => document.querySelectorAll('.version-curtain img').length === 2, { timeout: 20_000 });
      expect(await page.$eval('.version-curtain img[data-compare-left]', (e) => (e as HTMLElement).style.clipPath)).toContain('50%');

      // the layers that differ: the gold one gone, the teal one changed; the gold one taken back
      expect(await page.$$eval('[data-diff-layer]', (els) => els.map((e) => e.getAttribute('data-diff-layer')))).toEqual(['teal', 'gold']);
      await page.click('[data-take-layer="gold"]');
      await page.waitForFunction(() => document.querySelectorAll('[data-diff-layer]').length === 1);
      const back = await page.evaluate(() => { const T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()]; return { order: c.order, fill: c.layers.gold?.props.fill, teal: c.layers.teal.props.fill }; });
      expect(back).toEqual({ order: ['teal', 'gold'], fill: '#FF9F1C', teal: '#E71D36' });
    } finally {
      await p.close();
    }
  }, 240_000);
});
