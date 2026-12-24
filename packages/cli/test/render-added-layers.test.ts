// Every entry of the « Add a layer » menu shows something in a new project's preview (plan C6): its
// own example, the data file a pack's node reads copied in as the menu does, or a hint that names the
// setting it waits for. Three entries draw nothing by nature: a group (its children are its picture),
// an adjustment layer (it changes what is under it) and a sound. Contributors without Chrome skip it
// (CHROME_PATH points to one).

import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newProject } from '@tramme/project';
import { CHROME } from '../src/browser.ts';
import { units, type AuditPage } from '../../../scripts/audit/units.ts';
import { newLayer } from '../../../apps/editor/src/model.ts';
import { packFilesFor, type PackEntry } from '../../../apps/editor/src/packs.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const NOTHING_BY_NATURE = new Set(['group', 'adjust', 'audio']);
const W = 480, H = 270;

describe.skipIf(!CHROME)('a layer added from the menu', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });

  it('shows something in a new project, whatever it is', async () => {
    const packs = JSON.parse(fs.readFileSync(path.join(ROOT, 'plugins/index.json'), 'utf8')) as PackEntry[];
    const empty: string[] = [];
    for (const u of units.filter((x) => x.kind === 'node' && !NOTHING_BY_NATURE.has(x.name))) {
      const doc = newProject({ name: 'Menu', width: 1920, height: 1080, fps: 30, duration: 6 }).doc as never as { root: string; assets: Record<string, unknown>; plugins?: string[]; compositions: Record<string, { layers: Record<string, unknown>; order: string[] }> };
      if (u.pack) { doc.assets.pack = { type: 'module', src: `plugins/${u.pack}` }; doc.plugins = ['pack']; }
      const layer = newLayer(doc as never, doc.root, u.def) as { props?: Record<string, unknown> };
      // the menu's copy of a pack's data file, into the folder the page serves the project from
      const { props, ops } = await packFilesFor(doc as never, u.def, packs,
        async (pack, file) => fs.readFileSync(path.join(ROOT, 'plugins', pack.file.replace(/\.m?js$/, ''), file), 'utf8'),
        async (to, text) => { fs.mkdirSync(path.dirname(path.join(page.dir, to)), { recursive: true }); fs.writeFileSync(path.join(page.dir, to), text); return to; });
      for (const op of ops as { path: string; value: unknown }[]) doc.assets[op.path.split('/').pop()!] = op.value;
      layer.props = { ...layer.props, ...props };
      const comp = doc.compositions[doc.root];
      comp.layers.a = layer; comp.order.push('a');
      await page.call('open', doc, { raster: 'cpu', scale: W / 1920 });
      let most = 0;
      for (const t of [0.5, 2]) {
        const r = await page.call('still', t, { scale: W / 1920 });
        const px = await page.pixels(r.url, W, H);
        let n = 0;
        for (let i = 0; i < px.length; i += 3) if (Math.abs(px[i] - px[0]) + Math.abs(px[i + 1] - px[1]) + Math.abs(px[i + 2] - px[2]) > 30) n++;
        most = Math.max(most, n);
      }
      if (most < 20) empty.push(`${u.name}${u.pack ? ` (${u.pack})` : ''}: ${most} pixels`);
    }
    expect(empty).toEqual([]);
  }, 900_000);
});
