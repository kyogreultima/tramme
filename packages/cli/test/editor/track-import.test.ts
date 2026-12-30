// A route brought into the editor (plan P7.3): a GPX picked in the media panel, kept as it came beside the JSON file
// of lines and points a map draws. Contributors without Chrome skip it.

import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../../src/browser.ts';
import { openProject, startEditor, type Editor } from './editor.ts';

const FIXTURES = path.resolve(import.meta.dirname, '../../../project/test/fixtures/tracks');

describe.skipIf(!CHROME)('a route brought into the editor', () => {
  let editor: Editor;
  beforeAll(async () => { editor = await startEditor(); }, 180_000);
  afterAll(async () => { await editor?.stop(); });

  it('reads a GPX into a route and an OpenStreetMap export into a street plan, their originals kept', async () => {
    const p = await openProject(editor.url, { width: 320, height: 180, duration: 2 });
    try {
      const { page } = p;
      await page.evaluate(() => { localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), view: 'atelier', language: 'en' })); });
      await p.open();
      await page.click('[data-tour="left-tab-assets"]');
      const input = await page.waitForSelector('input[type=file][accept*=".gpx"]', { timeout: 10_000 });
      await input!.uploadFile(path.join(FIXTURES, 'ride.gpx'));
      await page.waitForFunction(() => Object.values((window as any).__tramme.S.doc.peek().assets).some((a: any) => a.src === 'assets/data/ride.json'), { timeout: 20_000 });
      const read = await (await fetch(`${editor.url}/api/projects/${p.id}/files/assets/data/ride.json`)).json();
      expect(read).toMatchObject({ format: 'tramme/track', name: 'Paris & Versailles', source: 'assets/data/ride.gpx' });
      expect(read.lines[0]).toHaveLength(3);
      expect((await fetch(`${editor.url}/api/projects/${p.id}/files/assets/data/ride.gpx`)).ok).toBe(true);
      // an OpenStreetMap export: a street plan, its credit kept with it (plan P7.5)
      await input!.uploadFile(path.join(FIXTURES, 'quartier.osm'));
      await page.waitForFunction(() => Object.values((window as any).__tramme.S.doc.peek().assets).some((a: any) => a.src === 'assets/data/quartier.json'), { timeout: 20_000 });
      const plan = await (await fetch(`${editor.url}/api/projects/${p.id}/files/assets/data/quartier.json`)).json();
      expect(plan).toMatchObject({ format: 'tramme/streets', attribution: '© OpenStreetMap contributors', source: 'assets/data/quartier.osm' });
      expect(plan.ways.major).toHaveLength(1);
    } finally { await p.close(); }
  }, 120_000);
});
