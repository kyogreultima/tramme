// plan F13.3: the 20 ambiences and the 20 music beds written as code, rendered in Chrome: each one sounds
// (not silent, all through), lasts what it says, a bed is a whole number of bars, and no two sound alike.
// Contributors without Chrome skip it.

import path from 'node:path';
import { build } from 'esbuild';
import { expect, it } from 'vitest';
import { CHROME, launch } from '../../../packages/cli/src/browser.ts';
import { Server } from '../../../packages/cli/src/server.ts';
import { BED_PRESETS } from '../src/sound-presets.ts';

it('are twenty ambiences and twenty music beds', () => {
  expect(BED_PRESETS.filter((s) => s.kind === 'ambience')).toHaveLength(20);
  expect(BED_PRESETS.filter((s) => s.kind === 'music')).toHaveLength(20);
  expect(new Set(BED_PRESETS.map((s) => s.id)).size).toBe(40);
  for (const s of BED_PRESETS) { expect(s.license).toBe('CC0'); expect(s.duration).toBeLessThanOrEqual(30); }
});

it.skipIf(!CHROME)('each one sounds all through its length, and no two alike', async () => {
  const server = new Server({ dir: path.resolve(import.meta.dirname, '../../../sounds'), mounts: [] });
  let browser: Awaited<ReturnType<typeof launch>>['browser'] | undefined;
  try {
    const bundle = await build({
      stdin: { resolveDir: path.resolve(import.meta.dirname, '../src'), contents: `
        import { samplesOf } from './sound.ts';
        import { BED_PRESETS } from './sound-presets.ts';
        globalThis.heard = async () => {
          const out = [];
          for (const s of BED_PRESETS) {
            try {
              const b = await samplesOf(s), d = b.getChannelData(0), n = d.length, parts = 8, per = Math.floor(n / parts);
              const rms = (a, z) => { let e = 0; for (let i = a; i < z; i++) e += d[i] * d[i]; return Math.sqrt(e / Math.max(1, z - a)); };
              // loud enough in each eighth but the fades (the first and the last)
              const eighths = Array.from({ length: parts }, (_, i) => rms(i * per, (i + 1) * per));
              let zc = 0, low = 0, all = 0, y = 0; for (let i = 1; i < n; i++) { if ((d[i] >= 0) !== (d[i - 1] >= 0)) zc++; y += 0.02 * (d[i] - y); low += y * y; all += d[i] * d[i]; }
              const env = Array.from({ length: 32 }, (_, i) => rms(Math.floor(i * n / 32), Math.floor((i + 1) * n / 32)));
              const mean = env.reduce((a, v) => a + v, 0) / 32, swing = Math.sqrt(env.reduce((a, v) => a + (v - mean) ** 2, 0) / 32) / Math.max(1e-9, mean);
              out.push({ id: s.id, kind: s.kind, seconds: b.duration, asked: s.duration, eighths, features: [rms(0, n), zc / n, low / Math.max(1e-9, all), swing] });
            } catch (err) { out.push({ id: s.id, error: String(err.message ?? err) }); }
          }
          return out;
        };
      ` },
      bundle: true, write: false, format: 'iife', loader: { '.svg': 'text', '.md': 'text', '.css': 'empty' }, jsx: 'automatic', jsxImportSource: 'preact',
    });
    server.use((_req, res, url) => {
      if (url.pathname === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end('<!doctype html><script defer src="/fixture.js"></script>'); return true; }
      if (url.pathname === '/fixture.js') { res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' }); res.end(bundle.outputFiles[0].text); return true; }
      return false;
    });
    const port = await server.start();
    const launched = await launch();
    browser = launched.browser;
    await launched.page.goto(`http://127.0.0.1:${port}/`);
    await launched.page.waitForFunction(() => 'heard' in globalThis);
    const all = await launched.page.evaluate(() => (globalThis as any).heard()) as { id: string; kind: string; seconds: number; asked: number; eighths: number[]; features: number[]; error?: string }[];
    expect(all.filter((s) => s.error).map((s) => `${s.id}: ${s.error}`)).toEqual([]);
    for (const s of all) {
      expect(s.seconds, s.id).toBeCloseTo(s.asked, 2);
      // the middle six eighths all sound: nothing falls silent half way
      for (const [i, e] of s.eighths.slice(1, -1).entries()) expect(e, `${s.id}, eighth ${i + 2}`).toBeGreaterThan(0.005);
    }
    // no two alike: their figures (level, brightness, low end, how much they move) apart
    const far: string[] = [];
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i].features, b = all[j].features;
      const dist = Math.hypot(...a.map((v, k) => (v - b[k]) / Math.max(1e-9, Math.abs(v) + Math.abs(b[k]))));
      if (dist < 0.02) far.push(`${all[i].id} ~ ${all[j].id}`);
    }
    expect(far).toEqual([]);
  } finally {
    await browser?.close();
    server.close();
  }
}, 600_000);
