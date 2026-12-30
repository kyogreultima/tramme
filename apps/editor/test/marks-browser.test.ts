// The marks that act on the picture (plan F7.2), drawn in Chrome: under the magnifying glass the picture is bigger
// (fewer stripes cross the lens), the spotlight darkens the corners and leaves the middle. Contributors without
// Chrome skip it (CHROME_PATH points to one).
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import sharp from 'sharp';
import { expect, it } from 'vitest';
import { applyOps, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import { CHROME, launch } from '../../../packages/cli/src/browser.ts';
import { readConfig, Server } from '../../../packages/cli/src/server.ts';
import { markOps } from '../src/marks.ts';
import { editorRegistry } from '../src/vocabulary.ts';

it.skipIf(!CHROME)('a magnifying glass makes the picture under it bigger, a spotlight darkens all but the middle', async () => {
  const { doc } = newProject({ name: 'Marks', width: 640, height: 360, fps: 30, duration: 4 });
  const comp = doc.compositions[doc.root];
  comp.background = '#202020';
  // upright stripes, 8 px wide, across the frame
  comp.layers = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`s${i}`, { type: 'shape.rect', transform: { position: [8 + i * 16, 180] }, props: { size: [8, 360], fill: '#E0E0E0' } }]));
  comp.order = Object.keys(comp.layers);
  const reg = editorRegistry();
  const withMark = (id: string) => applyOps(doc, markOps(doc, doc.root, reg, id, 0, 4).ops).doc;

  const files = await mkdtemp(path.join(tmpdir(), 'tramme-marks-'));
  const server = new Server(readConfig(path.join(files, 'document.tramme.json')));
  let browser: Awaited<ReturnType<typeof launch>>['browser'] | undefined;
  try {
    const bundle = await build({
      stdin: { resolveDir: path.resolve(import.meta.dirname, '../src'), contents: `
        import { exportInBrowser } from './webexport.ts';
        import { builtinRegistry } from '@tramme/nodes';
        globalThis.picture = async (doc) => {
          const r = await exportInBrowser(doc, location.href, 'image', { compId: doc.root, registry: builtinRegistry(), watermark: false, t: 2, image: { type: 'png' } });
          const b = new Uint8Array(await r.blob.arrayBuffer());
          let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
          return btoa(s);
        };
      ` },
      bundle: true, write: false, format: 'iife',
      loader: { '.svg': 'text', '.md': 'text', '.css': 'empty' },
      jsx: 'automatic', jsxImportSource: 'preact',
    });
    server.use((_req, res, url) => {
      if (url.pathname === '/project/document.tramme.json') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end('<!doctype html><script defer src="/fixture-marks.js"></script>'); return true; }
      if (url.pathname === '/fixture-marks.js') { res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' }); res.end(bundle.outputFiles[0].text); return true; }
      return false;
    });
    const port = await server.start();
    const launched = await launch();
    browser = launched.browser;
    await launched.page.goto(`http://127.0.0.1:${port}/project/document.tramme.json`);
    await launched.page.waitForFunction(() => 'picture' in globalThis);
    const grey = async (d: TrammeDoc) => {
      const b64 = await launched.page.evaluate((x) => (globalThis as unknown as { picture: (d: unknown) => Promise<string> }).picture(x), d);
      if (process.env.MARKS_DUMP) await sharp(Buffer.from(b64, 'base64')).toFile(`/tmp/mark-${Object.keys(d.compositions[d.root].layers).filter((k) => k.startsWith('mark-')).join('_') || 'plain'}.png`);
      const { data, info } = await sharp(Buffer.from(b64, 'base64')).greyscale().raw().toBuffer({ resolveWithObject: true });
      return (x: number, y: number) => data[(Math.round(y) * info.width + Math.round(x)) * info.channels];
    };
    // the stripes crossing the middle row, within the lens (radius 360 × 0.13 ≈ 47 px)
    const crossings = (g: (x: number, y: number) => number) => { let n = 0, was = g(320 - 40, 180) > 128; for (let x = 320 - 40; x <= 320 + 40; x++) { const now = g(x, 180) > 128; if (now !== was) n++; was = now; } return n; };
    const plain = await grey(doc), lens = await grey(withMark('magnifier')), dim = await grey(withMark('spotlight-dim'));
    expect(crossings(plain)).toBeGreaterThanOrEqual(9);
    expect(crossings(lens)).toBeLessThan(crossings(plain) * 0.85);
    // far from the lens: the picture as it was
    expect(crossings((x, y) => lens(x - 250, y))).toBe(crossings((x, y) => plain(x - 250, y)));
    // the spotlight: corners darker, the middle as bright
    const mean = (g: (x: number, y: number) => number, x0: number, y0: number) => { let s = 0; for (let x = x0; x < x0 + 32; x++) for (let y = y0; y < y0 + 32; y++) s += g(x, y); return s / 1024; };
    expect(mean(dim, 8, 8)).toBeLessThan(mean(plain, 8, 8) * 0.55);
    expect(mean(dim, 304, 164)).toBeGreaterThan(mean(plain, 304, 164) * 0.9);
    // the labels drawn where they stand: the ribbon over the upper right corner, the banner across the middle
    const ribbon = await grey(withMark('ribbon-new')), banner = await grey(withMark('banner'));
    const differs = (a: (x: number, y: number) => number, x0: number, y0: number) => { let n = 0; for (let x = x0; x < x0 + 32; x++) for (let y = y0; y < y0 + 16; y++) if (Math.abs(a(x, y) - plain(x, y)) > 40) n++; return n / 512; };
    expect(differs(ribbon, 560, 50)).toBeGreaterThan(0.5);
    expect(differs(ribbon, 40, 300)).toBe(0);
    expect(differs(banner, 304, 172)).toBeGreaterThan(0.5);
    for (const id of ['bubble', 'badge', 'stars']) await grey(withMark(id));
    // half way through its 4 s, the progress bar is filled to its middle (the line runs from 212 to 428 px): the
    // accent's even grey over the first half, the stripes still showing through the track over the second
    const bar = await grey(withMark('progress-bar'));
    const even = (x0: number, x1: number) => { for (let x = x0; x <= x1; x++) if (bar(x, 180) < 110 || bar(x, 180) > 190) return false; return true; };
    expect(even(225, 310)).toBe(true);
    expect(even(335, 420)).toBe(false);
    for (const id of ['countdown', 'countdown-flap', 'countdown-ring', 'timer', 'gauge']) await grey(withMark(id));
  } finally {
    await browser?.close();
    server.close();
    await rm(files, { recursive: true, force: true });
  }
}, 300_000);
