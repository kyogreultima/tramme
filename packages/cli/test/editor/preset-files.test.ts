// Presets as files and their files (plan F3.3), in the real editor: a picture layer kept for every
// project brings its picture, with its licence, into another project; a .tramme-preset file is
// imported after its question and comes under My presets; a file that holds code is refused, and so
// is a preset file whose module is anything but data. Contributors without Chrome skip it.

import sharp from 'sharp';
import { writePluginPackage } from '@tramme/project';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { presetModule } from '../../../../apps/editor/src/preset-module.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const myPresets = async (page: import('puppeteer-core').Page) => {
  await page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.left-head [role=tab]')].at(-1)?.click(); });
  await page.waitForFunction(() => [...document.querySelectorAll('.shelf-tabs [role=tab]')].some((x) => x.textContent?.trim() === 'My presets'), { timeout: 30_000 });
  await page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.shelf-tabs [role=tab]')].find((x) => x.textContent?.trim() === 'My presets')?.click(); });
};

describe.skipIf(!CHROME)('presets as files', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('brings a preset\'s picture and its licence into another project', async () => {
    const a = await openProject(editor.url, { width: 1280, height: 720 });
    try {
      await a.page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await a.open();
      const png = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#E4572E' } }).png().toBuffer();
      const r = await fetch(`${editor.url}/api/projects/${a.id}/files/assets/stamp.png`, { method: 'PUT', body: new Uint8Array(png), headers: { origin: editor.url } });
      expect(r.ok).toBe(true);
      await a.page.evaluate(() => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('media', [
          { op: 'add', path: '/assets/stamp', value: { type: 'image', src: 'assets/stamp.png', licence: 'CC-BY-4.0' } },
          { op: 'add', path: `/compositions/${c}/layers/seal`, value: { type: 'image', name: 'Seal', transform: { position: [640, 360] }, props: { image: 'stamp' } } },
          { op: 'add', path: `/compositions/${c}/order/-`, value: 'seal' },
        ]);
        T.select(['seal']);
      });
      // kept for every project, through the dialog
      await a.page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.left-head [role=tab]')][0]?.click(); });
      await a.page.waitForSelector('.tree-row[data-layer="seal"]');
      await a.page.click('.tree-row[data-layer="seal"]', { button: 'right' });
      await a.page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.menu-item')].find((x) => x.textContent?.includes('Save as preset'))?.click(); });
      await a.page.waitForSelector('.save-preset');
      await a.page.click('.save-preset button[type=submit]');
      await a.page.waitForFunction(() => !document.querySelector('.save-preset'));
      await sleep(1500);
      // another project, in the same browser (the personal library is this device's)
      const made = await fetch(`${editor.url}/api/projects`, { method: 'POST', headers: { 'content-type': 'application/json', origin: editor.url }, body: JSON.stringify({ name: 'Other', fps: 30, duration: 4, width: 1080, height: 1080 }) });
      const other = (await made.json() as { id: string }).id;
      try {
        const page = a.page;
        await page.goto(`${editor.url}/p/${other}`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
        await page.waitForFunction(() => (window as any).__tramme?.S.doc.value && document.querySelector('canvas'), { timeout: 60_000 });
        await sleep(800);
        await myPresets(page);
        await page.waitForFunction(() => [...document.querySelectorAll('.shelf-name')].some((x) => x.textContent === 'Seal'), { timeout: 30_000 });
        await page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.shelf-pick')].find((x) => x.querySelector('.shelf-name')?.textContent === 'Seal')?.click(); });
        await page.waitForFunction(() => { const T = (window as any).__tramme, d = T.S.doc.peek(); return Object.values<any>(d.compositions[d.root].layers).some((l) => l.type === 'image'); }, { timeout: 20_000 });
        const got = await page.evaluate(() => {
          const T = (window as any).__tramme, d = T.S.doc.peek(), l = Object.values<any>(d.compositions[d.root].layers).find((x) => x.type === 'image');
          return { asset: d.assets[l.props.image], at: l.transform.position };
        });
        expect(got.asset).toMatchObject({ type: 'image', licence: 'CC-BY-4.0' });
        expect(got.asset.src).toMatch(/^assets\/.*\.png$/);
        const file = await fetch(`${editor.url}/api/projects/${other}/files/${got.asset.src}`, { headers: { origin: editor.url } });
        expect(file.ok).toBe(true);
        expect(Buffer.from(await file.arrayBuffer()).subarray(1, 4).toString()).toBe('PNG');
        expect(a.errors).toEqual([]);
      } finally { await fetch(`${editor.url}/api/projects/${other}`, { method: 'DELETE', headers: { origin: editor.url } }).catch(() => {}); }
    } finally { await a.close(); }
  }, 300_000);

  it('imports a preset file after its question, and refuses one that holds code', async () => {
    const p = await openProject(editor.url, { width: 1280, height: 720 });
    const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tramme-preset-'));
    try {
      await p.page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      const good = path.join(dir, 'sunset.tramme-preset'), bad = path.join(dir, 'trick.tramme-preset');
      fs.writeFileSync(good, writePluginPackage({ module: presetModule({ name: 'Sunset' }, [{ name: 'my-sunset', title: 'Sunset', kept: true, folder: 'Shared', color: '#FF7A59' }]), files: new Map() }));
      fs.writeFileSync(bad, writePluginPackage({ module: `export const meta = {"name":"Trick","version":"1.0.0","api":1};\nexport const presets = [{"name":"x","color":"#000"}];\nfetch('https://example.com');\n`, files: new Map() }));
      await myPresets(p.page);
      const input = await p.page.$('.shelf-mine-bar input[type=file]');
      // the one with code: refused before any question
      await input!.uploadFile(bad);
      await p.page.waitForFunction(() => [...document.querySelectorAll('.toast')].some((x) => /not a preset file/.test(x.textContent ?? '')), { timeout: 10_000 });
      // the good one: asked, then installed
      await input!.uploadFile(good);
      await p.page.waitForFunction(() => [...document.querySelectorAll('.modal .btn.primary')].some((x) => x.textContent?.trim() === 'Install'), { timeout: 10_000 });
      await p.page.evaluate(() => { [...document.querySelectorAll<HTMLElement>('.modal .btn.primary')].find((x) => x.textContent?.trim() === 'Install')?.click(); });
      await p.page.waitForFunction(() => [...document.querySelectorAll('.shelf-name')].some((x) => x.textContent === 'Sunset'), { timeout: 30_000 });
      const folders = await p.page.$$eval('.shelf-folder', (els) => els.map((e) => e.textContent));
      expect(folders).toContain('Shared');
      expect(p.errors).toEqual([]);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); await p.close(); }
  }, 300_000);
});
