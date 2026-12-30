// The Fill panel (plan S2.2): a project made from a template opens on its fields; a text past its advised length is flagged
// as it is typed and written on leaving it; touching a field brings the film to its moment; a picture is replaced by a file
// and framed; a brand colour and the length change; "Full mode" opens the atelier. Contributors without Chrome skip it.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// a small PNG, 8 × 8 red
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGP4b2CAFTEMLQkAfYZXwdKtwEsAAAAASUVORK5CYII=', 'base64');

describe.skipIf(!CHROME)('the Fill panel', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('fills a template in, field by field, in the order of the film', async () => {
    let stage = 'start';
    const p = await openProject(editor.url, { width: 320, height: 180, duration: 2 });
    let made: string | undefined;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fill-'));
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), language: 'en', view: 'studio' })); });
      await page.goto(`${editor.url}/`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      await page.waitForSelector('.template[data-film="property"]', { timeout: 60_000 });
      await page.click('.template[data-film="property"]');
      await page.waitForFunction(() => /\/p\//.test(location.pathname) && (window as any).__tramme?.S.doc.value?.meta?.fields, { timeout: 120_000 });
      made = await page.evaluate(() => location.pathname.split('/p/')[1].split(/[/?#]/)[0]);
      const doc = () => page.evaluate(() => (window as any).__tramme.S.doc.peek());

      // opened on its fields, in the order of the film
      await page.waitForSelector('[data-fill]', { timeout: 30_000 });
      const kinds = await page.$$eval('.fill-row', (l) => l.map((r) => (r as HTMLElement).dataset.fillKind));
      expect(kinds[0]).toBe('text');
      expect(kinds.slice(-1)).toEqual(['duration']);
      expect(kinds.filter((k) => k === 'image')).toHaveLength(3);

      // a text: too long as it is typed, written on leaving it; the film shows its moment
      const first = (await page.$$('[data-fill-text]'))[0];
      await first.click();
      await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control');
      await page.keyboard.type('A very long name for this house, longer than any card can hold');
      expect(await page.$eval('.fill-row', (r) => r.classList.contains('long'))).toBe(true);
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => JSON.stringify((window as any).__tramme.S.doc.peek().compositions).includes('A very long name for this house'), { timeout: 10_000 });
      // a picture's row: the film goes to the moment it shows
      const at = await page.evaluate(() => { (document.querySelectorAll<HTMLElement>('.fill-row[data-fill-kind="image"] .fill-time')[1]).click(); return (window as any).__tramme.S.time.peek(); });
      expect(at).toBeGreaterThan(3);

      // the first picture replaced by a file, then shown whole
      const file = path.join(dir, 'mine.png');
      fs.writeFileSync(file, PNG);
      stage = 'upload';
      const input = await page.$('.fill-row[data-fill-kind="image"] input[type=file]');
      await (input as any).uploadFile(file);
      await page.waitForFunction(() => !JSON.stringify((window as any).__tramme.S.doc.peek().compositions).includes('"picture-house"'), { timeout: 30_000 });
      const swapped = await doc();
      const mine = (swapped.meta.fields as any[]).find((f) => f.kind === 'image' && f.asset !== 'picture-room' && f.asset !== 'picture-garden').asset;
      expect(swapped.assets[mine].type).toBe('image');
      stage = 'frame';
      await page.select('.fill-row[data-fill-kind="image"] .fill-fit', 'contain');
      await page.waitForFunction((id) => Object.values((window as any).__tramme.S.doc.peek().compositions.main.layers).some((l: any) => l.props?.image === id && l.props.fit === 'contain'), { timeout: 10_000 }, mine);

      // a brand colour and the length
      stage = 'colour';
      const hex = await page.$('.fill-row[data-fill-kind="color"] input');
      await hex!.click();
      await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control');
      await page.keyboard.type('#FF0066');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => (window as any).__tramme.S.doc.peek().tokens.accent.value === '#FF0066', { timeout: 10_000 });
      stage = 'length';
      const before = (await doc()).compositions.main.duration;
      await page.click('.fill-seconds');
      await page.$eval('.fill-seconds', (x) => (x as HTMLInputElement).select());
      await page.keyboard.type(String(before + 4));
      await page.keyboard.press('Tab');

      await page.waitForFunction((v) => Math.abs((window as any).__tramme.S.doc.peek().compositions.main.duration - v) < 0.01, { timeout: 10_000 }, before + 4);

      // at 360 px the panel holds in the screen
      await page.setViewport({ width: 360, height: 780 });
      await sleep(400);
      expect(await page.$$eval('[data-fill]', (l) => l.every((el) => el.scrollWidth <= el.clientWidth + 1))).toBe(true);
      // full mode: the atelier, the same fields in its left panel
      await page.setViewport({ width: 1400, height: 900 });
      stage = 'full';
      await page.click('[data-fill-full]');
      await page.waitForSelector('[data-tour="left-tab-fill"]', { timeout: 20_000 });
      await page.waitForSelector('.col.left [data-fill]', { timeout: 20_000 });
      expect(p.errors).toEqual([]);
    } catch (e) { throw new Error(`${stage}: ${(e as Error).message}`); } finally {
      fs.rmSync(dir, { recursive: true, force: true });
      if (made) await fetch(`${editor.url}/api/projects/${made}`, { method: 'DELETE', headers: { origin: editor.url } }).catch(() => {});
      await p.close();
    }
  }, 400_000);
});
