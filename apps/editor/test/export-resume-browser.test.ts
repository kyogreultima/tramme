// An export in segments (plan D11): a film of three segments joined into one file that reads back as
// the render; a pause ends a segment and the export goes on after it; a page closed during an export
// leaves its segments, and the export taken up again starts after the last one written and gives the
// whole film. Contributors without Chrome skip it.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { expect, it } from 'vitest';
import { newProject } from '@tramme/project';
import { CHROME, launch } from '../../../packages/cli/src/browser.ts';
import { readConfig, Server } from '../../../packages/cli/src/server.ts';

it.skipIf(!CHROME)('a film in segments: joined, paused, taken up again after the page closed', async () => {
  const { doc } = newProject({ name: 'Segments', width: 320, height: 180, fps: 30, duration: 25 });
  const comp = doc.compositions[doc.root];
  comp.background = '#203040';
  comp.layers = { dot: { type: 'shape.ellipse', transform: { position: { $k: [{ t: 0, v: [40, 90] }, { t: 25, v: [280, 90] }] } }, props: { size: [60, 60], fill: '#F5D90A' } } };
  comp.order = ['dot'];
  const files = await mkdtemp(path.join(tmpdir(), 'tramme-export-resume-'));
  const server = new Server(readConfig(path.join(files, 'document.tramme.json')));
  let browser: Awaited<ReturnType<typeof launch>>['browser'] | undefined;
  try {
    const bundle = await build({
      stdin: { resolveDir: path.resolve(import.meta.dirname, '../src'), contents: `
        import { exportInBrowser } from './webexport.ts';
        import { unfinishedExports } from './export-resume.ts';
        import { builtinRegistry } from '@tramme/nodes';
        const opts = (doc, extra) => ({ compId: doc.root, registry: builtinRegistry(), watermark: false, ...extra });
        const summary = (r) => ({ ok: r.check?.ok, problems: r.check?.problems, frames: r.check?.frames, psnr: r.check?.psnr });
        // the whole film, with a pause after frame 100 that lasts a moment
        globalThis.runPaused = async (doc) => {
          let gate = null, pauses = 0, firstDone = null;
          const r = await exportInBrowser(doc, location.href, 'mp4', opts(doc, {
            paused: () => gate,
            onPaused: (on) => { if (on) pauses++; },
            onProgress: (done) => { if (firstDone === null) firstDone = done; if (done === 100 && !gate) { let open; gate = new Promise((ok) => { open = ok; }); setTimeout(() => { gate = null; open(); }, 300); } },
          }));
          return { ...summary(r), pauses, firstDone };
        };
        // a film stopped as a closed page stops it: paused after its first segment, never let go
        globalThis.runUntilPaused = (doc, id) => new Promise((resolve) => {
          let gate = null;
          void exportInBrowser(doc, location.href, 'mp4', opts(doc, {
            resume: { id, job: { label: 'kept' } },
            paused: () => gate,
            onProgress: (done) => { if (done === 10) gate = new Promise(() => {}); },
            onPaused: (on) => { if (on) resolve(true); },
          }));
        });
        globalThis.listUnfinished = async () => (await unfinishedExports()).map((s) => ({ id: s.id, segments: s.segments, job: s.job }));
        globalThis.runResumed = async (doc, id) => {
          let firstDone = null;
          const r = await exportInBrowser(doc, location.href, 'mp4', opts(doc, { resume: { id }, onProgress: (done) => { if (firstDone === null) firstDone = done; } }));
          return { ...summary(r), firstDone, left: (await unfinishedExports()).length };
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
    const page = launched.page, url = `http://127.0.0.1:${port}/project/document.tramme.json`;
    const ready = async () => { await page.goto(url); await page.waitForFunction(() => 'runPaused' in globalThis); };
    type Summary = { ok: boolean; problems: string[]; frames: number; psnr: number };
    const call = <T,>(name: string, ...args: unknown[]) => page.evaluate((n, a) => (globalThis as unknown as Record<string, (...x: unknown[]) => Promise<unknown>>)[n](...a), name, args) as Promise<T>;
    await ready();

    // 750 frames: three segments of ten seconds, and a fourth begun by the pause
    const paused = await call<Summary & { pauses: number; firstDone: number }>('runPaused', doc);
    console.log(`joined: ${paused.frames} frames, lowest likeness ${paused.psnr.toFixed(1)} dB, ${paused.pauses} pause`);
    expect(paused).toMatchObject({ ok: true, problems: [], frames: 750, pauses: 1, firstDone: 1 });

    // the page "closes" after the first segment: its segments stay, with the job they belong to
    expect(await call('runUntilPaused', doc, 'job-a')).toBe(true);
    await ready();
    const left = await call<{ id: string; segments: { from: number; to: number }[]; job: unknown }[]>('listUnfinished');
    expect(left).toEqual([{ id: 'job-a', segments: [{ from: 0, to: 10 }], job: { label: 'kept' } }]);
    // taken up again: from frame 10, the whole film in the end, nothing left behind
    const resumed = await call<Summary & { firstDone: number; left: number }>('runResumed', doc, 'job-a');
    expect(resumed).toMatchObject({ ok: true, problems: [], frames: 750, firstDone: 10, left: 0 });
  } finally {
    await browser?.close();
    server.close();
    await rm(files, { recursive: true, force: true });
  }
}, 300_000);
