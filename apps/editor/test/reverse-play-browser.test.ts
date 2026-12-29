// Playing a video backwards (plan N5), measured at 1080p and 4K: each frame asked just before the last, as a
// backwards play asks them. The readers decode a block ending at the frame asked and keep it (video-pool.ts), so a
// second of backwards play costs a couple of seeks, not one per frame; the times are written for the record, the
// seeks are what is held. Measured here (headless Chrome, VP8, keyframes every 2 s): 1080p 229 ms a frame and 60
// seeks before, 20 ms and 3 after; 4K 429 ms and 60 before, 45 ms and 6 after. Contributors without Chrome skip it.

import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { expect, it } from 'vitest';
import { CHROME, launch } from '../../../packages/cli/src/browser.ts';
import { FFMPEG } from '../../../packages/cli/src/media.ts';
import { readConfig, Server } from '../../../packages/cli/src/server.ts';

type Measure = { frames: number; exact: number; seeks: number; msPerFrame: number };

it.skipIf(!CHROME)('plays 1080p and 4K backwards with a few seeks a second', async () => {
  const files = await mkdtemp(path.join(tmpdir(), 'tramme-reverse-'));
  const server = new Server(readConfig(path.join(files, 'document.tramme.json')));
  let browser: Awaited<ReturnType<typeof launch>>['browser'] | undefined;
  try {
    // 3 s of a moving test picture, a keyframe every 2 s (as a camera writes them)
    for (const [name, size] of [['hd', '1920x1080'], ['uhd', '3840x2160']] as const) {
      const r = spawnSync(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=size=${size}:rate=30`, '-t', '3', '-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '8M', '-g', '60', path.join(files, `${name}.webm`)]);
      expect(r.status, String(r.stderr)).toBe(0);
    }
    const bundle = await build({
      stdin: { resolveDir: path.resolve(import.meta.dirname, '../../../packages/render/src'), contents: `
        import { VideoFrames } from './video.ts';
        globalThis.backwards = async (url, seconds) => {
          const v = await VideoFrames.open(url);
          const from = v.duration - 0.05, n = Math.round(seconds * 30);
          let exact = 0; const t0 = performance.now();
          for (let k = 0; k < n; k++) { const t = from - k / 30; await v.request(t); if (v.frameAt(t).exact) exact++; }
          const out = { frames: n, exact, seeks: v.seeks, msPerFrame: (performance.now() - t0) / n };
          v.dispose();
          return out;
        };
      ` },
      bundle: true, write: false, format: 'iife',
    });
    server.use((_req, res, url) => {
      if (url.pathname === '/project/document.tramme.json') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end('<!doctype html><script defer src="/fixture.js"></script>'); return true; }
      if (url.pathname === '/fixture.js') { res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' }); res.end(bundle.outputFiles[0].text); return true; }
      const m = /^\/project\/(hd|uhd)\.webm$/.exec(url.pathname);
      if (m) { void readFile(path.join(files, `${m[1]}.webm`)).then((b) => { res.writeHead(200, { 'content-type': 'video/webm', 'accept-ranges': 'none' }); res.end(b); }); return true; }
      return false;
    });
    const port = await server.start();
    const launched = await launch();
    browser = launched.browser;
    await launched.page.goto(`http://127.0.0.1:${port}/project/document.tramme.json`);
    await launched.page.waitForFunction(() => 'backwards' in globalThis);
    const measure = (name: string) => launched.page.evaluate((u) => (globalThis as unknown as { backwards: (u: string, s: number) => Promise<Measure> }).backwards(u, 2), `/project/${name}.webm`);
    const hd = await measure('hd'), uhd = await measure('uhd');
    console.log(`[N5] backwards, 2 s: 1080p ${hd.msPerFrame.toFixed(1)} ms a frame, ${hd.seeks} seeks; 4K ${uhd.msPerFrame.toFixed(1)} ms a frame, ${uhd.seeks} seeks`);
    // every frame found, at 30 frames a block in 1080p and 14 in 4K: 60 frames take 2 to 3 blocks, and 4 to 6
    expect(hd.exact).toBe(60);
    expect(uhd.exact).toBe(60);
    expect(hd.seeks).toBeLessThanOrEqual(4);
    expect(uhd.seeks).toBeLessThanOrEqual(7);
  } finally {
    await browser?.close();
    server.close();
    await rm(files, { recursive: true, force: true });
  }
}, 300_000);
