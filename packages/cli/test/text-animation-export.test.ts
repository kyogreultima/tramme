// A text animation exported to video is the preview's picture (plan I5.4): the frames of the encoded film,
// mid-entrance and mid-exit, are the ones the preview draws at the same instants. Contributors without Chrome
// skip it (CHROME_PATH points to one).

import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { textAnimators, type TrammeDoc } from '@tramme/core';
import { CHROME, launch } from '../src/browser.ts';
import { renderVideo } from '../src/jobs.ts';
import { FFMPEG } from '../src/media.ts';
import { readConfig, Server } from '../src/server.ts';

const W = 320, H = 176, FPS = 10;

describe.skipIf(!CHROME)('a text animation, exported', () => {
  it('encodes the frames the preview draws', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tramme-text-animation-'));
    let server: Server | undefined, close: (() => Promise<void>) | undefined;
    try {
      const doc = {
        schema: 'tramme/1', meta: { title: 'Text animation' }, tokens: {}, assets: {}, root: 'main',
        compositions: { main: { name: 'Main', width: W, height: H, fps: FPS, duration: 3, background: '#000000', motionBlur: { samples: 1, shutter: 0 }, order: ['t'], layers: {
          t: { type: 'text', in: 0, out: 3, transform: { position: [W / 2, H / 2] }, props: { text: 'Hello', size: 56, color: '#FFFFFF', align: 'center', animators: [...textAnimators('rise-letters', 56), ...textAnimators('scatter-out', 56)] } },
        } } },
      } as unknown as TrammeDoc;
      const input = path.join(dir, 'film.tramme.json'), output = path.join(dir, 'film.mp4');
      fs.writeFileSync(input, JSON.stringify(doc));
      server = new Server(readConfig(input)); await server.start();
      const b = await launch(); close = () => b.browser.close();
      await renderVideo(server, b.page, { docUrl: '/project/film.tramme.json', doc, out: output });
      const picks = [4, 15, 27];
      const raw = execFileSync(FFMPEG, ['-v', 'error', '-i', output, '-vf', `select=${picks.map((n) => `eq(n\\,${n})`).join('+')}`, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1']);
      const page = await (await import('../../../scripts/audit/units.ts')).openAuditPage();
      try {
        const diffs: number[] = [];
        for (let k = 0; k < picks.length; k++) {
          await page.call('open', doc, { raster: 'gpu' });
          const still = await page.call('still', picks[k] / FPS);
          expect(still.errors).toEqual([]);
          const px = await page.pixels(still.url, W, H);
          let sum = 0;
          for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) sum += Math.abs(px[i * 3 + c] - raw[(k * W * H + i) * 3 + c]);
          diffs.push(sum / (W * H * 3));
        }
        // the encoder's loss only: well under what a letter out of place costs
        for (const d of diffs) expect(d).toBeLessThan(1.5);
      } finally { await page.close(); }
      // and the three frames are three different moments
      const frame = (k: number) => raw.subarray(k * W * H * 3, (k + 1) * W * H * 3);
      expect(Buffer.compare(frame(0), frame(1))).not.toBe(0);
      expect(Buffer.compare(frame(1), frame(2))).not.toBe(0);
    } finally { await close?.(); server?.close(); fs.rmSync(dir, { recursive: true, force: true }); }
  }, 180_000);
});
