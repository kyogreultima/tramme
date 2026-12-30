// An export at a quality and a size (plan D3): a 1080p film exported in 720p at the light quality has
// the right size, a weight within 25 % of the estimate, and the document has not moved. Its file is
// written to the browser's private storage as it is made (plan D4).
// Contributors without Chrome skip it (CHROME_PATH points to one).
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import sharp from 'sharp';
import { expect, it } from 'vitest';
import { newProject } from '@tramme/project';
import { CHROME, launch } from '../../../packages/cli/src/browser.ts';
import { readConfig, Server } from '../../../packages/cli/src/server.ts';

it.skipIf(!CHROME)('a 1080p film in 720p at the light quality: its size, its weight as estimated, the document unchanged', async () => {
  const { doc } = newProject({ name: 'Quality', width: 1920, height: 1080, fps: 30, duration: 4 });
  const comp = doc.compositions[doc.root];
  comp.background = '#1E2A38';
  // a picture that moves everywhere, with grain: what a film asks of an encoder
  comp.effects = [{ id: 'g', type: 'look.grain', props: { amount: 0.15 } }];
  const hue = (i: number) => `#${(((i * 2654435761) >>> 0) & 0xffffff).toString(16).padStart(6, '0')}`;
  comp.layers = Object.fromEntries(Array.from({ length: 24 }, (_, i) => [`d${i}`, {
    type: 'shape.ellipse',
    transform: { position: { $k: [{ t: 0, v: [80 * i, 45 * i] }, { t: 4, v: [1920 - 70 * i, 1080 - 40 * i] }] }, rotation: { $k: [{ t: 0, v: 0 }, { t: 4, v: 360 }] } },
    props: { size: [160 + 9 * i, 120 + 5 * i], fill: { type: 'linear', from: [-80, 0], to: [80, 0], stops: [[0, hue(i + 1)], [1, hue(i + 40)]] } },
  }]));
  comp.order = Object.keys(comp.layers);
  const before = structuredClone(doc);

  const files = await mkdtemp(path.join(tmpdir(), 'tramme-quality-export-'));
  const server = new Server(readConfig(path.join(files, 'document.tramme.json')));
  let browser: Awaited<ReturnType<typeof launch>>['browser'] | undefined;
  try {
    const bundle = await build({
      stdin: { resolveDir: path.resolve(import.meta.dirname, '../src'), contents: `
        import { exportInBrowser } from './webexport.ts';
        import { builtinRegistry } from '@tramme/nodes';
        import { exportSizeOf } from '@tramme/core';
        import { ALL_FORMATS, BlobSource, Input } from 'mediabunny';
        globalThis.runExport = async (doc) => {
          const c = doc.compositions[doc.root], size = exportSizeOf(c.width, c.height, '720p');
          let weight = null;
          const r = await exportInBrowser(doc, location.href, 'mp4', { compId: doc.root, registry: builtinRegistry(), watermark: false, level: 'light', scale: size.scale, onProgress: (d, t, w) => { if (w) weight = w; } });
          const input = new Input({ source: new BlobSource(r.blob), formats: ALL_FORMATS });
          try {
            const v = await input.getPrimaryVideoTrack();
            return { onDisk: r.blob instanceof File, width: v.displayWidth, height: v.displayHeight, bytes: r.blob.size, estimate: r.estimate, corrected: weight && weight.estimate, after: JSON.stringify(doc) };
          } finally { input.dispose(); }
        };
        // the picture shown, or a contact sheet (plan D6)
        globalThis.runImage = async (doc, image, scale) => {
          const r = await exportInBrowser(doc, location.href, 'image', { compId: doc.root, registry: builtinRegistry(), watermark: false, t: 1.5, scale, image });
          const bmp = await createImageBitmap(r.blob);
          return { type: r.blob.type, ext: r.ext, width: bmp.width, height: bmp.height, warnings: r.warnings, size: r.blob.size };
        };
        // a GIF under a weight (plan D5): made in the page here (no GIF thread on this test page), lighter by steps
        globalThis.runGif = async (doc, maxBytes) => {
          const r = await exportInBrowser(doc, location.href, 'gif', { compId: doc.root, registry: builtinRegistry(), watermark: false, scale: 1 / 6, fps: 10, maxBytes, dither: 'bayer' });
          const b = new Uint8Array(await r.blob.arrayBuffer());
          let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
          return { base64: btoa(s), warnings: r.warnings };
        };
      ` },
      bundle: true, write: false, format: 'iife',
      loader: { '.svg': 'text', '.md': 'text', '.css': 'empty' },
      jsx: 'automatic', jsxImportSource: 'preact',
    });
    server.use((_req, res, url) => {
      if (url.pathname === '/project/document.tramme.json') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end('<!doctype html><script defer src="/fixture-export.js"></script>'); return true; }
      if (url.pathname === '/fixture-export.js') { res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' }); res.end(bundle.outputFiles[0].text); return true; }
      return false;
    });
    const port = await server.start();
    const launched = await launch();
    browser = launched.browser;
    await launched.page.goto(`http://127.0.0.1:${port}/project/document.tramme.json`);
    await launched.page.waitForFunction(() => 'runExport' in globalThis);
    const r = await launched.page.evaluate((d) => (globalThis as unknown as { runExport: (d: unknown) => Promise<{ onDisk: boolean; width: number; height: number; bytes: number; estimate: number; corrected: number | null; after: string }> }).runExport(d), doc);
    console.log(`720p light: ${(r.bytes / 1e6).toFixed(2)} MB, estimated ${(r.estimate / 1e6).toFixed(2)} MB, corrected ${((r.corrected ?? 0) / 1e6).toFixed(2)} MB`);
    expect([r.width, r.height]).toEqual([1280, 720]);
    // written to the browser's private storage as it was made, read back from disk (plan D4)
    expect(r.onDisk).toBe(true);
    // 4 s at 4 Mb/s × (1280 × 720 / 1920 × 1080)^0.75: about 1.1 MB
    expect(r.estimate / 1e6).toBeCloseTo(1.1, 1);
    expect(Math.abs(r.bytes - r.estimate) / r.estimate).toBeLessThan(0.25);
    expect(JSON.parse(r.after)).toEqual(before);
    expect(doc).toEqual(before);
    const free = await launched.page.evaluate((d) => (globalThis as unknown as { runGif: (d: unknown, m?: number) => Promise<{ base64: string; warnings: string[] }> }).runGif(d), doc);
    const freeBytes = Buffer.from(free.base64, 'base64');
    const meta = await sharp(freeBytes, { pages: -1 }).metadata();
    expect([meta.width, meta.pageHeight]).toEqual([320, 180]);
    const max = Math.round(freeBytes.length * 0.6);
    const light = await launched.page.evaluate((a) => (globalThis as unknown as { runGif: (d: unknown, m?: number) => Promise<{ base64: string; warnings: string[] }> }).runGif(a.d, a.m), { d: doc, m: max });
    console.log(`GIF: ${freeBytes.length} bytes free, ${Buffer.from(light.base64, 'base64').length} under ${max}: ${light.warnings.join(' | ')}`);
    expect(Buffer.from(light.base64, 'base64').length).toBeLessThanOrEqual(max);
    expect(light.warnings.some((w) => /colours|couleurs/.test(w))).toBe(true);
    type Pic = { type: string; ext: string; width: number; height: number; warnings: string[]; size: number };
    const image = (a: { image: unknown; scale?: number }) => launched.page.evaluate((x) => (globalThis as unknown as { runImage: (d: unknown, i: unknown, s?: number) => Promise<Pic> }).runImage(x.d, x.image, x.scale), { d: doc, ...a });
    // ×2 of a 720p size: a PNG at 2560 × 1440
    expect(await image({ image: { type: 'png' }, scale: (2 * 720) / 1080 })).toMatchObject({ type: 'image/png', ext: 'png', width: 2560, height: 1440 });
    expect(await image({ image: { type: 'jpeg', quality: 0.8 }, scale: 0.5 })).toMatchObject({ type: 'image/jpeg', ext: 'jpg', width: 960, height: 540 });
    expect(await image({ image: { type: 'webp' }, scale: 0.5 })).toMatchObject({ type: 'image/webp', ext: 'webp' });
    const sheet = await image({ image: { type: 'png', sheet: 9 }, scale: 0.25 });
    expect(sheet).toMatchObject({ ext: 'sheet.png' });
    expect(sheet.width).toBeGreaterThan(480);
    const avif = await image({ image: { type: 'avif' }, scale: 0.25 });
    // AVIF where the browser writes it, else a PNG said so
    expect(avif.type === 'image/avif' || (avif.ext === 'png' && avif.warnings.length === 1)).toBe(true);
    // a thumbnail under 2 MB (plan S14.4): a grainy PNG made smaller, never under 640 px wide; a JPEG written less finely
    const heavy = await image({ image: { type: 'png' }, scale: (2 * 720) / 1080 });
    expect(heavy.size).toBeGreaterThan(2e6);
    const png = await image({ image: { type: 'png', maxBytes: 2e6, leastWidth: 640 }, scale: (2 * 720) / 1080 });
    expect(png).toMatchObject({ type: 'image/png', ext: 'png' });
    expect(png.size).toBeLessThanOrEqual(2e6);
    expect(png.width).toBeLessThan(2560);
    expect(png.width).toBeGreaterThanOrEqual(640);
    expect(png.warnings.length).toBe(1);
    const jpg = await image({ image: { type: 'jpeg', quality: 1, maxBytes: 4e5, leastWidth: 640 }, scale: (2 * 720) / 1080 });
    expect(jpg.type).toBe('image/jpeg');
    expect(jpg.size).toBeLessThanOrEqual(4e5);
    // under the weight already: left as it is, nothing said
    const fine = await image({ image: { type: 'jpeg', quality: 0.8, maxBytes: 2e6 }, scale: 0.5 });
    expect([fine.width, fine.warnings.length]).toEqual([960, 0]);
  } finally {
    await browser?.close();
    server.close();
    await rm(files, { recursive: true, force: true });
  }
  // two minutes alone; the whole suite runs four browsers on four cores, so its time is given room, not its checks
}, 600_000);
