// A preview to send (plan D18): the film in 540p, with the fast blur and a light rate, the project's
// name and the time burned in along the bottom; without the burn-in, the bottom is the film's own.
// Contributors without Chrome skip it.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { expect, it } from 'vitest';
import { newProject } from '@tramme/project';
import { CHROME, launch } from '../../../packages/cli/src/browser.ts';
import { readConfig, Server } from '../../../packages/cli/src/server.ts';

it.skipIf(!CHROME)('a preview to send is small, quick and carries its name and time', async () => {
  const { doc } = newProject({ name: 'Review', width: 1920, height: 1080, fps: 30, duration: 2 });
  const comp = doc.compositions[doc.root];
  comp.background = '#2050A0';
  comp.motionBlur = { samples: 16, shutter: 180 } as never;
  comp.layers = { dot: { type: 'shape.ellipse', transform: { position: { $k: [{ t: 0, v: [200, 400] }, { t: 2, v: [1700, 400] }] } }, props: { size: [200, 200], fill: '#F59E0B' } } } as never;
  comp.order = ['dot'];
  const files = await mkdtemp(path.join(tmpdir(), 'tramme-review-export-'));
  const server = new Server(readConfig(path.join(files, 'document.tramme.json')));
  let browser: Awaited<ReturnType<typeof launch>>['browser'] | undefined;
  try {
    const bundle = await build({
      stdin: { resolveDir: path.resolve(import.meta.dirname, '../src'), contents: `
        import { exportInBrowser } from './webexport.ts';
        import { builtinRegistry } from '@tramme/nodes';
        import { ALL_FORMATS, BlobSource, Input, VideoSampleSink } from 'mediabunny';
        globalThis.previewOf = async (doc, extra) => {
          const t0 = performance.now();
          const r = await exportInBrowser(doc, location.href, 'mp4', { compId: doc.root, registry: builtinRegistry(), watermark: false, ...extra });
          const seconds = (performance.now() - t0) / 1000;
          const input = new Input({ source: new BlobSource(r.blob), formats: ALL_FORMATS });
          const track = await input.getPrimaryVideoTrack();
          const sample = await new VideoSampleSink(track).getSample(1);
          const w = track.displayWidth, h = track.displayHeight;
          const c = new OffscreenCanvas(w, h), ctx = c.getContext('2d');
          sample.draw(ctx, 0, 0);
          // the band: the bottom 6 % of the picture, dark with white letters at both ends
          const band = ctx.getImageData(0, h - 20, w, 12).data;
          let dark = 0, light = 0, leftLight = 0, rightLight = 0;
          for (let i = 0; i < band.length; i += 4) {
            const x = (i / 4) % w, v = band[i] + band[i + 1] + band[i + 2];
            if (v < 150) dark++;
            if (v > 600) { light++; if (x < w / 3) leftLight++; else if (x > (2 * w) / 3) rightLight++; }
          }
          sample.close(); input.dispose();
          return { w, h, bytes: r.blob.size, seconds, dark: dark / (band.length / 4), light, leftLight, rightLight };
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
    await launched.page.waitForFunction(() => 'previewOf' in globalThis);
    type Shot = { w: number; h: number; bytes: number; seconds: number; dark: number; light: number; leftLight: number; rightLight: number };
    const run = (extra: unknown) => launched.page.evaluate((x) => (globalThis as unknown as { previewOf: (...a: unknown[]) => Promise<Shot> }).previewOf(...x), [doc, extra] as unknown[]);
    const full = await run({});
    const preview = await run({ scale: 0.5, level: 'light', profile: 'fast', review: { name: 'Review', timecode: true } });
    expect([preview.w, preview.h]).toEqual([960, 540]);
    expect(preview.bytes).toBeLessThan(full.bytes);
    expect(preview.seconds).toBeLessThan(full.seconds);
    expect(preview.dark).toBeGreaterThan(0.5);
    expect(preview.leftLight).toBeGreaterThan(5);
    expect(preview.rightLight).toBeGreaterThan(5);
    // without the burn-in: the composition's blue to the bottom
    const plain = await run({ scale: 0.5, level: 'light', profile: 'fast' });
    expect(plain.dark).toBe(0);
    expect(plain.light).toBe(0);
    console.log(`full ${full.seconds.toFixed(1)} s ${(full.bytes / 1e6).toFixed(2)} MB; preview ${preview.seconds.toFixed(1)} s ${(preview.bytes / 1e6).toFixed(2)} MB`);
  } finally {
    await browser?.close();
    server.close();
    await rm(files, { recursive: true, force: true });
  }
}, 300_000);
