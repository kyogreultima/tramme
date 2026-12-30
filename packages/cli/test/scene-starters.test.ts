// The starters of a web scene (plan N17.3), in Chrome: each page loads without an error and draws something at its
// start and at its middle, seeked as an export seeks it. Contributors without Chrome skip it.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHROME, launch } from '../src/browser.ts';
import { serveScene } from '../src/webscene.ts';
import { STARTERS, starterFiles } from '../../../apps/editor/src/scene-starters.ts';

describe.skipIf(!CHROME)('the starters of a web scene', () => {
  it('each load cleanly and draw at their start and their middle', async () => {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'tramme-starters-'));
    const { browser, page } = await launch();
    try {
      await page.setViewport({ width: 320, height: 180, deviceScaleFactor: 1 });
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      for (const s of STARTERS) {
        const dir = path.join(work, s.id);
        fs.mkdirSync(dir, { recursive: true });
        for (const f of starterFiles(s, 320, 180, 2)) fs.writeFileSync(path.join(dir, f.path), f.content);
        const served = await serveScene(dir, '', work);
        try {
          await page.goto(served.url);
          await page.waitForFunction(() => !!(window as unknown as { __hf?: unknown }).__hf, { timeout: 10_000 });
          for (const t of [0.6, 1]) {
            await page.evaluate((x) => (window as unknown as { __hf: { seek(t: number): void } }).__hf.seek(x), t);
            const shot = await page.screenshot({ omitBackground: true, encoding: 'base64' });
            const drawn = await page.evaluate(async (b64) => {
              const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob()), c = new OffscreenCanvas(img.width, img.height), g = c.getContext('2d')!;
              g.drawImage(img, 0, 0);
              const d = g.getImageData(0, 0, img.width, img.height).data;
              let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
              return n;
            }, shot as string);
            expect(drawn, `${s.id} at ${t} s`).toBeGreaterThan(50);
          }
        } finally {
          // the page let go first: an open connection would keep the server from closing
          await page.goto('about:blank');
          await served.close();
        }
      }
      expect(errors).toEqual([]);
    } finally { await browser.close(); fs.rmSync(work, { recursive: true, force: true }); }
  }, 180_000);
});
