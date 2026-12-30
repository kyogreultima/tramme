// An hour of 4K (plan N13): the file opened by the preview, its first picture, a jump to the 59th minute, the
// decision to make a light copy, its waveform, and the sound of a five-second excerpt mixed for an export. The work
// is measured in what the browser holds (the memory of all its processes, sampled), never in milliseconds: the
// machine that runs the tests has no graphics card (E13). The file, made by FFmpeg, is ten seconds copied 360 times.
// Contributors without Chrome skip it.

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { expect, it } from 'vitest';
import { CHROME, launch } from '../../../packages/cli/src/browser.ts';
import { FFMPEG } from '../../../packages/cli/src/media.ts';
import { readConfig, Server } from '../../../packages/cli/src/server.ts';

/** the memory (MB) of a process and all it started */
function treeMb(pid: number): number {
  const rows = execFileSync('ps', ['-e', '-o', 'pid=,ppid=,rss=']).toString().trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number));
  const kids = new Map<number, number[]>();
  for (const [p, pp] of rows) kids.set(pp, [...(kids.get(pp) ?? []), p]);
  const rss = new Map(rows.map(([p, , r]) => [p, r]));
  let kb = 0;
  const walk = (p: number) => { kb += rss.get(p) ?? 0; for (const k of kids.get(p) ?? []) walk(k); };
  walk(pid);
  return kb / 1024;
}

/** what a step adds to the browser's memory at its most, in MB, sampled as it runs */
async function peakOf<T>(pid: number, step: () => Promise<T>): Promise<{ value: T; addedMb: number }> {
  const before = treeMb(pid);
  let most = before;
  const timer = setInterval(() => { most = Math.max(most, treeMb(pid)); }, 100);
  try { const value = await step(); most = Math.max(most, treeMb(pid)); return { value, addedMb: Math.round(most - before) }; } finally { clearInterval(timer); }
}

export interface LongMeasures { [step: string]: { addedMb: number; [k: string]: unknown } }

it.skipIf(!CHROME)('opens, jumps through, draws and mixes an hour of 4K within its memory', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'tramme-long-'));
  const server = new Server(readConfig(path.join(dir, 'document.tramme.json')));
  let browser: Awaited<ReturnType<typeof launch>>['browser'] | undefined;
  try {
    const ff = (...args: string[]) => { const r = spawnSync(FFMPEG, ['-v', 'error', '-y', ...args]); expect(r.status, String(r.stderr)).toBe(0); };
    ff('-f', 'lavfi', '-i', 'color=c=0x305070:s=3840x2160:d=10:r=25[g];color=c=white:s=200x200:d=10:r=25[b];[g][b]overlay=x=t*300:y=900',
      '-f', 'lavfi', '-i', 'sine=f=440:d=10:sample_rate=48000', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '35', '-g', '50', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '64k', '-ac', '2', path.join(dir, 'piece.mp4'));
    await writeFile(path.join(dir, 'list.txt'), Array.from({ length: 360 }, () => "file 'piece.mp4'").join('\n'));
    ff('-f', 'concat', '-safe', '0', '-i', path.join(dir, 'list.txt'), '-c', 'copy', '-movflags', '+faststart', path.join(dir, 'hour.mp4'));
    const bundle = await build({
      stdin: { resolveDir: path.resolve(import.meta.dirname, '../src'), contents: `
        import { VideoFrames, mixComposition } from '@tramme/render';
        import { decodeRate } from './proxy.ts';
        import { peaksOf, wavesReady } from './waveforms.ts';
        const url = '/project/hour.mp4';
        globalThis.steps = {
          open: async () => { const v = await VideoFrames.open(url); globalThis.v = v; return { width: v.width, duration: v.duration }; },
          first: async () => { await v.request(0.2); return { shown: !!v.frameAt(0.2).image }; },
          jump: async () => { await v.request(3540.2); return { shown: !!v.frameAt(3540.2).image, seeks: v.seeks }; },
          light: async () => { const r = await decodeRate(url); return { fileFps: r?.fileFps }; },
          wave: async () => {
            const at = wavesReady.peek();
            peaksOf(url);
            await new Promise((done) => { const t = setInterval(() => { if (wavesReady.peek() !== at) { clearInterval(t); done(); } }, 100); setTimeout(() => { clearInterval(t); done(); }, 240000); });
            const p = peaksOf(url); return { peaks: p ? p.length : 0 };
          },
          mix: async () => {
            const doc = { schema: 'tramme/1', meta: { title: 'l' }, tokens: {}, root: 'main', assets: { v: { type: 'video', src: url } },
              compositions: { main: { name: 'main', width: 320, height: 180, fps: 25, duration: 5, background: '#000000', order: ['v'], layers: { v: { type: 'video', in: 0, out: 5, startOffset: 1800, transform: { position: [160, 90] }, props: { video: 'v', size: [320, 180] } } } } } };
            const b = await mixComposition(doc, 'main', () => url);
            let loud = 0; if (b) for (const x of b.getChannelData(0)) loud = Math.max(loud, Math.abs(x));
            return { seconds: b ? b.duration : 0, loud };
          },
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
    const pid = browser.process()!.pid!;
    await launched.page.goto(`http://127.0.0.1:${port}/project/document.tramme.json`);
    await launched.page.waitForFunction(() => 'steps' in globalThis);
    const measures: LongMeasures = {};
    for (const step of ['open', 'first', 'jump', 'light', 'wave', 'mix']) {
      const { value, addedMb } = await peakOf(pid, () => launched.page.evaluate((s) => (globalThis as unknown as { steps: Record<string, () => Promise<object>> }).steps[s](), step));
      measures[step] = { addedMb, ...value };
    }
    await writeFile(path.join(tmpdir(), 'tramme-long-measures.json'), JSON.stringify(measures, null, 1));
    expect(measures.open.duration).toBeCloseTo(3600, 0);
    expect(measures.first.shown && measures.jump.shown).toBe(true);
    expect(measures.wave.peaks).toBeGreaterThan(359_000);
    expect(measures.mix.loud).toBeGreaterThan(0.1);
    // the budget: a few seconds' worth of 4K pictures (a decoded 4K picture is 33 MB), never the hour
    for (const step of ['open', 'first', 'jump', 'light']) expect(measures[step].addedMb, `${step} ${JSON.stringify(measures)}`).toBeLessThan(800);
  } finally {
    await browser?.close();
    server.close();
    await rm(dir, { recursive: true, force: true });
  }
}, 600_000);
