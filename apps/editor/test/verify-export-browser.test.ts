// The file checked after an export in the browser (plan D10): an MP4 read back matches the render
// (frames, length, size, pictures); set beside another render, the check says each difference, keeps
// the file, and the export made again in software says so. Contributors without Chrome skip it.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { expect, it } from 'vitest';
import { newProject } from '@tramme/project';
import { CHROME, launch } from '../../../packages/cli/src/browser.ts';
import { readConfig, Server } from '../../../packages/cli/src/server.ts';

it.skipIf(!CHROME)('the exported film read back and set beside the render', async () => {
  const { doc } = newProject({ name: 'Checked', width: 640, height: 360, fps: 30, duration: 2 });
  const comp = doc.compositions[doc.root];
  comp.background = '#203040';
  comp.layers = { dot: { type: 'shape.ellipse', transform: { position: { $k: [{ t: 0, v: [100, 180] }, { t: 2, v: [540, 180] }] } }, props: { size: [120, 120], fill: '#F5D90A' } } };
  comp.order = ['dot'];
  const files = await mkdtemp(path.join(tmpdir(), 'tramme-verify-export-'));
  const server = new Server(readConfig(path.join(files, 'document.tramme.json')));
  let browser: Awaited<ReturnType<typeof launch>>['browser'] | undefined;
  try {
    const bundle = await build({
      stdin: { resolveDir: path.resolve(import.meta.dirname, '../src'), contents: `
        import { exportInBrowser } from './webexport.ts';
        import { verifyExport } from './verify-export.ts';
        import { builtinRegistry } from '@tramme/nodes';
        globalThis.runChecked = async (doc) => {
          const opts = { compId: doc.root, registry: builtinRegistry(), watermark: false };
          let verifying = false;
          const r = await exportInBrowser(doc, location.href, 'mp4', { ...opts, onVerifying: () => { verifying = true; } });
          // the same file set beside a render it is not: two frames more, white pictures, a sound
          const white = r.check ? [0, 30, 59].map((frame) => ({ frame, rgb: new Uint8ClampedArray(160 * 90 * 4).fill(255) })) : [];
          const wrong = await verifyExport(r.blob, { width: 640, height: 360, fps: 30, frames: 62, sound: true, thumbs: white });
          // a black film set beside a bright render
          const dark = structuredClone(doc); dark.compositions[doc.root].background = '#000000'; dark.compositions[doc.root].order = []; dark.compositions[doc.root].layers = {};
          const d = await exportInBrowser(dark, location.href, 'mp4', opts);
          const black = await verifyExport(d.blob, { width: 640, height: 360, fps: 30, frames: 60, sound: false, thumbs: white });
          const soft = await exportInBrowser(doc, location.href, 'mp4', { ...opts, software: true });
          return { verifying, check: r.check, wrong: wrong.problems, black: black.problems, soft: { ok: soft.check?.ok, warnings: soft.warnings } };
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
    await launched.page.waitForFunction(() => 'runChecked' in globalThis);
    type Check = { ok: boolean; problems: string[]; frames: number; duration: number; width: number; height: number; audio: number | null; psnr: number };
    const r = await launched.page.evaluate((d) => (globalThis as unknown as { runChecked: (d: unknown) => Promise<{ verifying: boolean; check: Check; wrong: string[]; black: string[]; soft: { ok: boolean; warnings: string[] } }> }).runChecked(d), doc);
    console.log(`checked: ${r.check.frames} frames, ${r.check.duration.toFixed(3)} s, lowest likeness ${r.check.psnr.toFixed(1)} dB`);
    expect(r.verifying).toBe(true);
    expect(r.check).toMatchObject({ ok: true, problems: [], frames: 60, width: 640, height: 360, audio: null });
    expect(r.check.duration).toBeCloseTo(2, 1);
    expect(r.check.psnr).toBeGreaterThan(25);
    expect(r.wrong.join('\n')).toMatch(/60 frames in the file, 62 rendered/);
    expect(r.wrong.join('\n')).toMatch(/sound is missing/);
    expect(r.wrong.join('\n')).toMatch(/picture at 0\.00 s differs from the render/);
    expect(r.black.join('\n')).toMatch(/black picture at 1\.00 s/);
    expect(r.soft).toEqual({ ok: true, warnings: ['Encoded in software, as asked.'] });
  } finally {
    await browser?.close();
    server.close();
    await rm(files, { recursive: true, force: true });
  }
}, 180_000);
