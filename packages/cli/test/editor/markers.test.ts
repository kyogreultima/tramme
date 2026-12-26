// Markers in the timeline (plan L8): renamed by a double click, coloured from their menu, lengthened from their end,
// a clip's own marker, and the list (search, note, CSV in). Contributors without Chrome skip it.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROME)('markers in the timeline', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('renames, colours, lengthens, notes and imports markers', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720, duration: 8 }, { width: 1400, height: 900, touch: false });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.addStyleTag({ content: '.toast { display: none !important; }' });
      await page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('setup', [
          { op: 'add', path: `/compositions/${c}/markers`, value: [{ id: 'm1', t: 2, label: 'Intro' }] },
          { op: 'add', path: `/compositions/${c}/layers/a`, value: { type: 'shape.rect', name: 'A', in: 1, out: 5, props: { size: [100, 100], fill: '#2EC4B6' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'a' },
        ]);
      });
      await sleep(300);
      const comp = () => page.evaluate(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()]; });
      // a marker is a line: its diamond sits 22 px down
      const diamond = async () => page.evaluate(() => { const r = document.querySelector<HTMLElement>('[data-marker="m1"]')!.getBoundingClientRect(); return { x: r.left, y: r.top + 22 }; });
      const menuPick = async (label: string) => { await page.waitForSelector('.menu-item'); await page.evaluate((l) => ([...document.querySelectorAll<HTMLElement>('.menu-item')].find((b) => b.textContent?.trim() === l)!).click(), label); await sleep(250); };

      // renamed in place
      let at = await diamond();
      await page.mouse.click(at.x, at.y, { count: 2 });
      await page.waitForSelector('.mk-rename');
      await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control');
      await page.keyboard.type('Opening'); await page.keyboard.press('Enter');
      await sleep(250);
      expect((await comp()).markers[0].label).toBe('Opening');
      // coloured from its menu
      at = await diamond();
      await page.mouse.click(at.x, at.y, { button: 'right' });
      await menuPick('Green');
      expect((await comp()).markers[0].color).toBe('#22C55E');
      // lengthened from its end: one second further right
      const end = (await page.$('[data-marker="m1"] .mk-end'))!, box = (await end.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down();
      for (let i = 1; i <= 6; i++) await page.mouse.move(box.x + box.width / 2 + i * 20, box.y + box.height / 2);
      await page.mouse.up(); await sleep(250);
      expect((await comp()).markers[0].duration).toBeGreaterThan(0);
      // a marker on the clip, at the playhead
      await page.evaluate(() => { (window as any).__tramme.setTime(3); (window as any).__tramme.select(['a']); });
      await sleep(200);
      await page.click('.clip[data-layer="a"]', { button: 'right' });
      await menuPick('Add a clip marker here');
      expect((await comp()).layers.a.markers).toEqual([{ id: 'marker', t: 2, label: 'Marker 1' }]);
      expect(await page.$('[data-clip-marker="a|marker"]')).not.toBeNull();
      // the list: both markers, a note written, then a CSV taken in
      await page.click('.marker-list-btn');
      await page.waitForSelector('.marker-row');
      expect(await page.$$eval('.marker-row', (xs) => xs.length)).toBe(2);
      await page.type('.marker-list input[type=search]', 'open');
      await sleep(150);
      expect(await page.$$eval('.marker-row', (xs) => xs.length)).toBe(1);
      await page.type('.marker-row .mk-note', 'louder here'); await page.keyboard.press('Tab');
      await sleep(250);
      expect((await comp()).markers[0].note).toBe('louder here');
      const dir = await import('node:fs').then((fs) => fs.mkdtempSync('/tmp/mk-'));
      const csv = `${dir}/markers.csv`;
      (await import('node:fs')).writeFileSync(csv, 'time,label\n6,Outro\n');
      const input = (await page.$('.marker-actions input[type=file]'))!;
      await input.uploadFile(csv);
      await page.waitForFunction(() => { const T = (window as any).__tramme; return T.S.doc.peek().compositions[T.S.compId.peek()].markers.length === 2; }, { timeout: 5000 });
      expect((await comp()).markers.map((m: { label: string }) => m.label)).toEqual(['Opening', 'Outro']);
      expect(p.errors).toEqual([]);
    } finally { await p.close(); }
  }, 180_000);
});
