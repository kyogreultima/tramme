// A transparent background (plan D15): a composition with a background exported in WebM without it
// keeps its alpha (clear around the dot, solid in it); the same film with its background is opaque.
// Contributors without Chrome skip it.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { expect, it } from 'vitest';
import { newProject } from '@tramme/project';
import { CHROME, launch } from '../../../packages/cli/src/browser.ts';
import { readConfig, Server } from '../../../packages/cli/src/server.ts';
import { transparentDoc } from '../src/export-settings.ts';

it.skipIf(!CHROME)('a WebM without its background holds its alpha', async () => {
  const { doc } = newProject({ name: 'Clear', width: 320, height: 180, fps: 30, duration: 1 });
  const comp = doc.compositions[doc.root];
  comp.background = '#203040';
  comp.layers = { dot: { type: 'shape.ellipse', transform: { position: [160, 90] }, props: { size: [80, 80], fill: '#F59E0B' } } };
  comp.order = ['dot'];
  const files = await mkdtemp(path.join(tmpdir(), 'tramme-transparent-export-'));
  const server = new Server(readConfig(path.join(files, 'document.tramme.json')));
  let browser: Awaited<ReturnType<typeof launch>>['browser'] | undefined;
  try {
    const bundle = await build({
      stdin: { resolveDir: path.resolve(import.meta.dirname, '../src'), contents: `
        import { exportInBrowser } from './webexport.ts';
        import { builtinRegistry } from '@tramme/nodes';
        import { ALL_FORMATS, BlobSource, Input, VideoSampleSink } from 'mediabunny';
        globalThis.alphaOf = async (doc) => {
          const r = await exportInBrowser(doc, location.href, 'webm', { compId: doc.root, registry: builtinRegistry(), watermark: false });
          const input = new Input({ source: new BlobSource(r.blob), formats: ALL_FORMATS });
          const track = await input.getPrimaryVideoTrack();
          const sample = await new VideoSampleSink(track).getSample(0.5);
          const c = new OffscreenCanvas(320, 180), ctx = c.getContext('2d');
          sample.draw(ctx, 0, 0);
          const out = { corner: ctx.getImageData(5, 5, 1, 1).data[3], middle: ctx.getImageData(160, 90, 1, 1).data[3], check: r.check?.ok };
          sample.close(); input.dispose();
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
    await launched.page.waitForFunction(() => 'alphaOf' in globalThis);
    const run = (d: unknown) => launched.page.evaluate((x) => (globalThis as unknown as { alphaOf: (d: unknown) => Promise<{ corner: number; middle: number; check: boolean }> }).alphaOf(x), d);
    const clear = await run(transparentDoc(doc, doc.root));
    expect(clear.corner).toBeLessThan(8);
    expect(clear.middle).toBeGreaterThan(247);
    expect(clear.check).toBe(true);
    const opaque = await run(doc);
    expect(opaque.corner).toBe(255);
    expect(comp.background).toBe('#203040');
  } finally {
    await browser?.close();
    server.close();
    await rm(files, { recursive: true, force: true });
  }
}, 180_000);
