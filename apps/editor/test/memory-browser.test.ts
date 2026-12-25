// Memory (plan E14): a film with a video, a picture, a sound, text and a simulation, opened and closed
// 30 times, exported 30 times, drawn as 200 stills. After each run, what the page keeps alive (WebGL
// contexts, ImageBitmaps, AudioBuffers, object URLs, listeners on the window and the document,
// workers, packages/cli/test/live-objects.ts) comes back to what it was after the first round. The
// preview's playback is tried in the real editor (packages/cli/test/editor/playback-memory.test.ts).
// Contributors without Chrome skip it.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import sharp from 'sharp';
import { expect, it } from 'vitest';
import { CHROME, launch } from '../../../packages/cli/src/browser.ts';
import { FFMPEG } from '../../../packages/cli/src/media.ts';
import { readConfig, Server } from '../../../packages/cli/src/server.ts';
import { GC_ARGS, grew, installLiveObjects, liveObjects, type Live } from '../../../packages/cli/test/live-objects.ts';
import { beepWav, knownFilm } from './known-film.ts';

/** the known film, with a video under it, a picture, a line of text and particles */
function film() {
  const doc = knownFilm() as any;
  const c = doc.compositions.main;
  doc.assets.clip = { type: 'video', src: 'clip.mp4' };
  doc.assets.pic = { type: 'image', src: 'pic.png' };
  Object.assign(c.layers, {
    clip: { type: 'video', props: { video: 'clip', size: [320, 180] } },
    pic: { type: 'image', transform: { position: [60, 40], scale: [0.25, 0.25] }, props: { image: 'pic' } },
    words: { type: 'text', props: { text: 'Mémoire', size: 24 } },
    sparks: { type: 'particles' },
  });
  c.order = ['clip', 'pic', 'sparks', 'words', 'sound', 'sq'];
  return doc;
}

it.skipIf(!CHROME)('open and close, export, stills: what the page keeps comes back', async () => {
  const files = await mkdtemp(path.join(tmpdir(), 'tramme-memory-'));
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30:duration=2', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', path.join(files, 'clip.mp4')]);
  await sharp({ create: { width: 256, height: 256, channels: 3, background: '#3a7' } }).png().toFile(path.join(files, 'pic.png'));
  fs.writeFileSync(path.join(files, 'beep.wav'), beepWav());
  const server = new Server(readConfig(path.join(files, 'document.tramme.json')));
  let browser: Awaited<ReturnType<typeof launch>>['browser'] | undefined;
  try {
    const bundle = await build({
      stdin: { resolveDir: path.resolve(import.meta.dirname, '../src'), contents: `
        import { exportInBrowser } from './webexport.ts';
        import { builtinRegistry } from '@tramme/nodes';
        import { Renderer } from '@tramme/render';
        const reg = builtinRegistry();
        globalThis.openClose = async (doc, times) => {
          for (let i = 0; i < times; i++) {
            const c = document.createElement('canvas'); document.body.replaceChildren(c);
            const r = await Renderer.open(doc, reg, location.href, c, { compId: doc.root });
            await r.renderComplete(0.5 + (i % 3) * 0.4);
            r.dispose(true); c.remove();
          }
        };
        globalThis.exports = async (doc, times) => {
          for (let i = 0; i < times; i++) await exportInBrowser(doc, location.href, 'mp4', { compId: doc.root, registry: reg, watermark: false, range: [0, 0.5] });
        };
        globalThis.stills = async (doc, times) => {
          const c = document.createElement('canvas'); document.body.replaceChildren(c);
          const r = await Renderer.open(doc, reg, location.href, c, { compId: doc.root });
          for (let i = 0; i < times; i++) await r.renderComplete((i * 0.37) % 2);
          r.dispose(true); c.remove();
        };
      ` },
      bundle: true, write: false, format: 'iife', loader: { '.svg': 'text', '.md': 'text', '.css': 'empty' }, jsx: 'automatic', jsxImportSource: 'preact',
    });
    server.use((_req, res, url) => {
      if (url.pathname === '/project/document.tramme.json') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end('<!doctype html><script defer src="/fixture.js"></script>'); return true; }
      if (url.pathname === '/fixture.js') { res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' }); res.end(bundle.outputFiles[0].text); return true; }
      return false;
    });
    const port = await server.start();
    const launched = await launch({ args: GC_ARGS });
    browser = launched.browser;
    const page = launched.page;
    await page.evaluateOnNewDocument(installLiveObjects);
    await page.goto(`http://127.0.0.1:${port}/project/document.tramme.json`);
    await page.waitForFunction(() => 'stills' in globalThis);
    const doc = film();
    const run = (name: string, times: number) => page.evaluate((n, d, k) => (globalThis as any)[n](d, k), name, doc, times);
    const bad: string[] = [];
    for (const [name, times] of [['openClose', 30], ['exports', 30], ['stills', 200]] as const) {
      // one round first: what is made once (a decoder's module, a font) is not a leak
      await run(name, 1);
      const before: Live = await liveObjects(page);
      await run(name, times);
      const after = await liveObjects(page);
      for (const g of grew(before, after)) bad.push(`${name} × ${times}: ${g}`);
    }
    expect(bad).toEqual([]);
  } finally {
    await browser?.close();
    server.close();
    await rm(files, { recursive: true, force: true });
  }
}, 600_000);
