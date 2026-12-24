// One film, the same wherever it is made (plan B7): the render profiles are written once
// (packages/render/src/profiles.ts), the command line's frames follow them, and its render page
// draws each example exactly as the editor's renderer does. Contributors without Chrome skip the
// pictures (CHROME_PATH points to one).

import fs from 'node:fs';
import path from 'node:path';
import type { Page } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_RENDER_PROFILE, isRenderProfile, profileFrameOptions, RENDER_PROFILES } from '@tramme/render/src/profiles.ts';
import { captureOptions } from '../src/jobs.ts';
import { CHROME, launch, openDoc } from '../src/browser.ts';
import { readConfig, Server } from '../src/server.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const EXAMPLES = fs.readdirSync(path.join(ROOT, 'examples')).filter((d) => fs.existsSync(path.join(ROOT, 'examples', d, 'document.tramme.json')));

describe('the render profiles', () => {
  it('give each path the same frame options', () => {
    expect(isRenderProfile(DEFAULT_RENDER_PROFILE)).toBe(true);
    expect(isRenderProfile('master')).toBe(false);
    expect(captureOptions({})).toEqual(profileFrameOptions());
    expect(captureOptions({ profile: 'fast' })).toEqual({ motionBlur: 'velocity' });
    expect(captureOptions({ profile: 'faithful' })).toEqual({});
    // a count asked by hand wins
    expect(captureOptions({ profile: 'fast', samples: 4 })).toEqual({ samples: 4 });
    // the profiles differ by their blur only
    expect(RENDER_PROFILES.fast.raster).toBe(RENDER_PROFILES.faithful.raster);
  });
});

describe.skipIf(!CHROME)('the command line\'s render page', () => {
  let audit: AuditPage, page: Page, close: () => Promise<void>;
  beforeAll(async () => {
    audit = await (await import('../../../scripts/audit/units.ts')).openAuditPage();
    const launched = await launch();
    page = launched.page;
    close = async () => { await launched.browser.close(); };
  }, 120_000);
  afterAll(async () => { await audit?.close(); await close?.(); });

  for (const ex of EXAMPLES) {
    it(`draws ${ex} as the editor does, frame for frame`, async () => {
      const file = path.join(ROOT, 'examples', ex, 'document.tramme.json');
      const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
      const server = new Server(readConfig(file));
      const port = await server.start();
      try {
        const info = await openDoc(page, port, '/project/document.tramme.json');
        await page.evaluate(() => (window as any).TRAMME.watermark(false));
        // the editor's renderer: its raster, the profile's frame options (sub-frames, the default)
        await audit.call('open', doc, { raster: RENDER_PROFILES[DEFAULT_RENDER_PROFILE].raster, base: `/examples/${ex}/document.tramme.json` });
        for (let i = 0; i < 6; i++) {
          const t = Math.min(info.duration - 0.05, (info.duration * (i + 0.5)) / 6);
          const cli: string = await page.evaluate((x) => (window as any).TRAMME.still(x.t, x.o), { t, o: captureOptions({}) });
          const ed = await audit.call('still', t, profileFrameOptions());
          const [a, b] = [await audit.pixels(cli, info.width, info.height), await audit.pixels(ed.url, info.width, info.height)];
          let off = 0;
          for (let k = 0; k < a.length; k++) off += Math.abs(a[k] - b[k]);
          expect(off / a.length, `${ex} at ${t.toFixed(2)} s`).toBeLessThan(0.05);
        }
      } finally { server.close(); }
    }, 300_000);
  }
});
