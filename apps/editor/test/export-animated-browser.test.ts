// Animated pictures (plan D9): an animated WebP and an APNG that the browser reads back with every
// frame and their transparency, a sprite sheet with its description, and an animated AVIF where the
// browser encodes AV1. Contributors without Chrome skip it.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { unzipSync } from 'fflate';
import { expect, it } from 'vitest';
import { newProject } from '@tramme/project';
import { CHROME, launch } from '../../../packages/cli/src/browser.ts';
import { readConfig, Server } from '../../../packages/cli/src/server.ts';

it.skipIf(!CHROME)('animated WebP, APNG, sprite sheet and AVIF', async () => {
  const { doc } = newProject({ name: 'Animated', width: 320, height: 180, fps: 30, duration: 1 });
  const comp = doc.compositions[doc.root];
  // no background: the corners stay transparent
  comp.background = null;
  comp.layers = { dot: { type: 'shape.ellipse', transform: { position: { $k: [{ t: 0, v: [60, 90] }, { t: 1, v: [260, 90] }] } }, props: { size: [80, 80], fill: '#F59E0B' } } };
  comp.order = ['dot'];
  const files = await mkdtemp(path.join(tmpdir(), 'tramme-animated-export-'));
  const server = new Server(readConfig(path.join(files, 'document.tramme.json')));
  let browser: Awaited<ReturnType<typeof launch>>['browser'] | undefined;
  try {
    const bundle = await build({
      stdin: { resolveDir: path.resolve(import.meta.dirname, '../src'), contents: `
        import { exportInBrowser, animatedSupported } from './webexport.ts';
        import { builtinRegistry } from '@tramme/nodes';
        globalThis.runAnimated = async (doc, type) => {
          if (!(await animatedSupported(type, 320, 180))) return { skipped: true };
          const r = await exportInBrowser(doc, location.href, 'animated', { compId: doc.root, registry: builtinRegistry(), watermark: false, animated: { type } });
          const b = new Uint8Array(await r.blob.arrayBuffer());
          let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
          const out = { ext: r.ext, type: r.blob.type, base64: btoa(s), frames: 0, corner: -1, middle: -1 };
          if (type === 'sprites') return out;
          const dec = new ImageDecoder({ data: r.blob.stream(), type: r.blob.type });
          await dec.tracks.ready;
          await dec.completed;
          out.frames = dec.tracks.selectedTrack.frameCount;
          const { image } = await dec.decode({ frameIndex: 15 });
          const c = new OffscreenCanvas(image.displayWidth, image.displayHeight), ctx = c.getContext('2d');
          ctx.drawImage(image, 0, 0);
          out.corner = ctx.getImageData(2, 2, 1, 1).data[3];
          out.middle = ctx.getImageData(160, 90, 1, 1).data[3];
          image.close(); dec.close();
          return out;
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
    const launched = await launch();
    browser = launched.browser;
    await launched.page.goto(`http://127.0.0.1:${port}/project/document.tramme.json`);
    await launched.page.waitForFunction(() => 'runAnimated' in globalThis);
    type Out = { skipped?: boolean; ext: string; type: string; base64: string; frames: number; corner: number; middle: number };
    const run = (type: string) => launched.page.evaluate((a) => (globalThis as unknown as { runAnimated: (d: unknown, t: string) => Promise<Out> }).runAnimated(a.d, a.t), { d: doc, t: type });
    for (const type of ['webp', 'apng']) {
      const r = await run(type);
      expect(r).toMatchObject({ ext: type === 'webp' ? 'webp' : 'png', frames: 30, corner: 0, middle: 255 });
    }
    const sprites = await run('sprites');
    const zip = unzipSync(new Uint8Array(Buffer.from(sprites.base64, 'base64')));
    const json = JSON.parse(new TextDecoder().decode(zip['sprites.json']));
    expect(Object.keys(json.frames)).toHaveLength(30);
    // six columns for 30 frames: the eighth is the second of the second row
    expect(json.frames.sprites_0007.frame).toEqual({ x: 320, y: 180, w: 320, h: 180 });
    expect(json.meta.size).toEqual({ w: 6 * 320, h: 5 * 180 });
    const avif = await run('avif');
    console.log(`AVIF: ${avif.skipped ? 'no AV1 encoder here' : `${avif.frames} frames`}`);
    if (!avif.skipped) {
      expect(avif).toMatchObject({ ext: 'avif', frames: 30 });
      // its transparency, from the second film: clear in the corner, solid in the dot (AV1 is lossy)
      expect(avif.corner).toBeLessThan(8);
      expect(avif.middle).toBeGreaterThan(247);
    }
  } finally {
    await browser?.close();
    server.close();
    await rm(files, { recursive: true, force: true });
  }
}, 180_000);
