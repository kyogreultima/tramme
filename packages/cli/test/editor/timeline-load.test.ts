// A big timeline (plan L19): 300 clips and 5 000 keys. What it costs is counted, not timed (the machine of the checks
// has no graphics card, plan E13): the clips, keys and rows the page holds once zoomed in stay near what the view shows,
// and a drag of a clip changes a bounded number of elements. Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('a big timeline', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('holds only what is near the view', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 600 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      // 300 clips over three tracks, 2 s each; then a motion layer with 5 000 keys
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        const ops: unknown[] = [{ op: 'add', path: `/compositions/${c}/tracks`, value: [{ id: 'v1', kind: 'video' }, { id: 'v2', kind: 'video' }, { id: 'v3', kind: 'video' }] }];
        for (let i = 0; i < 300; i++) {
          ops.push({ op: 'add', path: `/compositions/${c}/layers/c${i}`, value: { type: 'shape.rect', name: `C${i}`, track: `v${(i % 3) + 1}`, in: Math.floor(i / 3) * 2, out: Math.floor(i / 3) * 2 + 2, props: { size: [50, 50] } } });
          ops.push({ op: 'add', path: `/compositions/${c}/order/-`, value: `c${i}` });
        }
        const keys = Array.from({ length: 5000 }, (_, i) => ({ t: +(i * 0.1).toFixed(2), v: i % 2 }));
        ops.push({ op: 'add', path: `/compositions/${c}/layers/m`, value: { type: 'shape.rect', name: 'M', props: { size: [50, 50] }, transform: { opacity: { $k: keys } } } });
        ops.push({ op: 'add', path: `/compositions/${c}/order/-`, value: 'm' });
        T.commit('setup', ops);
      });
      await sleep(600);
      await page.click('.tl-name[data-row="m"] .twist');
      await sleep(400);
      const count = () => page.evaluate(() => ({ clips: document.querySelectorAll('.tl-content .clip').length, keys: document.querySelectorAll('.tl-content .kf').length, rows: document.querySelectorAll('.tl-content .tl-row').length }));
      // the whole film in view: every clip is seen, the keys thinned to a few pixels apart
      const fit = await count();
      expect(fit.clips).toBe(301);
      const width = await page.$eval('.tl-tracks', (e) => e.clientWidth);
      // the summary row and the property row, each a key every 3 px at most
      expect(fit.keys).toBeLessThan((2 * width) / 3 + 10);
      // zoomed in on 20 s: about 30 clips and 200 keys near the view, not 300 and 5 000
      await page.evaluate(() => { const T = (window as any).__tramme; T.setTime(100); });
      await page.$eval('.tl-tracks', (e) => e.dispatchEvent(new Event('scroll')));
      await page.keyboard.press('Escape');
      await page.evaluate(() => { const T = (window as any).__tramme; T.select(['c150']); });
      await page.keyboard.down('Shift'); await page.keyboard.press('s'); await page.keyboard.up('Shift');
      await sleep(500);
      const near = await count();
      expect(near.clips).toBeLessThan(60);
      expect(near.keys).toBeLessThan(600);
      // a drag of a clip: a bounded number of elements change
      const box = (await (await page.$('.clip[data-layer="c150"]'))!.boundingBox())!;
      const changed = await page.evaluate(() => {
        const w = window as any;
        w.__mutations = 0;
        w.__observer = new MutationObserver((list) => { for (const m of list) w.__mutations += m.addedNodes.length + m.removedNodes.length; });
        w.__observer.observe(document.querySelector('.tl-content')!, { childList: true, subtree: true });
        return 0;
      });
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      for (let i = 1; i <= 20; i++) await page.mouse.move(box.x + box.width / 2 + i * 4, box.y + box.height / 2);
      await page.mouse.up();
      await sleep(300);
      const mutations = await page.evaluate(() => { const w = window as any; w.__observer.disconnect(); return w.__mutations as number; });
      expect(changed).toBe(0);
      expect(mutations).toBeLessThan(2000);
    } finally { await p.close(); }
  }, 180_000);

  it('draws the rows near the view of a composition of 300 layers', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 10 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        const ops: unknown[] = [];
        for (let i = 0; i < 300; i++) {
          ops.push({ op: 'add', path: `/compositions/${c}/layers/l${i}`, value: { type: 'shape.rect', name: `L${i}`, props: { size: [20, 20] } } });
          ops.push({ op: 'add', path: `/compositions/${c}/order/-`, value: `l${i}` });
        }
        T.commit('setup', ops);
      });
      await sleep(600);
      const rows = () => page.evaluate(() => ({ names: document.querySelectorAll('.tl-names .tl-name').length, tracks: document.querySelectorAll('.tl-content .tl-row').length }));
      const top = await rows();
      expect(top.tracks).toBeLessThan(80);
      expect(top.names).toBe(top.tracks);
      // scrolled to the bottom: the last layers are drawn, the names still beside their rows
      await page.$eval('.tl-tracks', (e) => { e.scrollTop = e.scrollHeight; });
      await sleep(300);
      const ids = await page.evaluate(() => [...document.querySelectorAll('.tl-names .tl-name[data-row]')].map((e) => e.getAttribute('data-row')));
      expect(ids).toContain('l0');
      const aligned = await page.evaluate(() => {
        const name = document.querySelector('.tl-names .tl-name[data-row="l0"]')!.getBoundingClientRect();
        const clip = document.querySelector('.tl-content .clip[data-layer="l0"]')!.getBoundingClientRect();
        return Math.abs(name.top + name.height / 2 - (clip.top + clip.height / 2));
      });
      expect(aligned).toBeLessThan(4);
    } finally { await p.close(); }
  }, 180_000);
});
