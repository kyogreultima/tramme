// The opening, measured (plan S13.1): a project with fonts and thirty sounds (the launch film) shows its shell, then
// its first picture, then what waits for that picture (the editor's packs, the storyboard). Measured in this browser
// without a graphics card, the shell comes in under a second and the picture within two seconds more (about one of them
// the WebGL context, drawn in software here). Contributors without Chrome skip it.

import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME, launch } from '../../src/browser.ts';
import { startEditor, type Editor } from './editor.ts';

const EXAMPLE = path.resolve('examples/launch-film');
const filesOf = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesOf(path.join(dir, e.name)) : [path.join(dir, e.name)]));

describe.skipIf(!CHROME)('opening a project', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('shows the shell, then the picture, then the rest', async () => {
    const url = editor.url, headers = { origin: url };
    const made = await fetch(`${url}/api/projects`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Launch', fps: 30, duration: 4, width: 1920, height: 1080 }) });
    const { id } = await made.json() as { id: string };
    for (const file of filesOf(EXAMPLE).filter((f) => !f.endsWith('tramme.json') || f.endsWith('document.tramme.json'))) {
      const rel = path.relative(EXAMPLE, file).split(path.sep).join('/');
      const r = await fetch(`${url}/api/projects/${id}/files/${rel}`, { method: 'PUT', headers, body: fs.readFileSync(file) });
      expect(r.ok, rel).toBe(true);
    }
    const { browser, page } = await launch({ quiet: true });
    try {
      await page.evaluateOnNewDocument(() => { try { localStorage.setItem('tramme.tours', JSON.stringify({ seen: {}, auto: false })); localStorage.setItem('tramme.preferences', JSON.stringify({ view: 'studio', language: 'en' })); } catch { /* a sandboxed frame */ } });
      await page.setViewport({ width: 1440, height: 900 });
      const times: Record<string, number>[] = [];
      // the first opening warms the browser's cache of the editor's own code, as a second visit does
      for (let i = 0; i < 3; i++) {
        await page.goto(`${url}/p/${id}`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => performance.getEntriesByName('tramme:packs').length > 0, { timeout: 60_000 });
        times.push(await page.evaluate(() => {
          const at = (n: string) => Math.round(performance.getEntriesByName(n)[0]?.startTime ?? -1);
          return { shell: at('tramme:shell'), frame: at('tramme:frame'), packs: at('tramme:packs') };
        }));
      }
      const best = times.slice(1).reduce((a, b) => (b.frame < a.frame ? b : a));
      expect(best.shell).toBeLessThan(1000);
      expect(best.frame - best.shell).toBeLessThan(2000);
      expect(best.packs).toBeGreaterThan(best.frame);
    } finally {
      await browser.close();
      await fetch(`${url}/api/projects/${id}`, { method: 'DELETE', headers }).catch(() => {});
    }
  }, 240_000);
});
