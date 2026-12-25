// The sound checked as the picture is (plan E9): reference mixes of a few seconds, made by the
// export's own mixer, compared with what they must be, worked out here from their sources: the
// loudness (LUFS), the true peak, the length, the instants the clips start, and clicks at every
// edge of a clip (a jump from one sample to the next larger than the signal's own slope around it).
// Contributors without Chrome skip it.

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { expect, it } from 'vitest';
import { integratedLoudness, truePeak } from '@tramme/core';
import { CHROME, launch } from '../../../packages/cli/src/browser.ts';
import { readConfig, Server } from '../../../packages/cli/src/server.ts';

const RATE = 48_000;
/** a tone of `seconds` at `hz`, amplitude `a`, as samples and as a 32-bit float WAV */
function tone(seconds: number, hz: number, a: number): Float32Array {
  const out = new Float32Array(Math.round(seconds * RATE));
  for (let i = 0; i < out.length; i++) out[i] = a * Math.sin((2 * Math.PI * hz * i) / RATE);
  return out;
}
function wav(samples: Float32Array): Buffer {
  const out = Buffer.alloc(44 + samples.length * 4);
  out.write('RIFF', 0); out.writeUInt32LE(36 + samples.length * 4, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(3, 20); out.writeUInt16LE(1, 22);
  out.writeUInt32LE(RATE, 24); out.writeUInt32LE(RATE * 4, 28); out.writeUInt16LE(4, 32); out.writeUInt16LE(32, 34); out.write('data', 36); out.writeUInt32LE(samples.length * 4, 40);
  samples.forEach((v, i) => out.writeFloatLE(v, 44 + i * 4));
  return out;
}

const SOURCES = { low: tone(3, 220, 0.5), high: tone(3, 1000, 0.3) };
interface Clip { src: keyof typeof SOURCES; in: number; out: number; gain?: number; start?: number; fadeIn?: number; fadeOut?: number }
/** `awaits`: the case of the plan that makes its edges clean; their clicks are measured once it is done */
interface Mix { name: string; duration: number; clips: Clip[]; edges: number[]; master?: boolean; awaits?: string }
const MIXES: Mix[] = [
  { name: 'one tone, quieter', duration: 3, clips: [{ src: 'low', in: 0.5, out: 2.5, gain: -6 }], edges: [] },
  { name: 'two tones overlapping', duration: 3, clips: [{ src: 'low', in: 0, out: 2 }, { src: 'high', in: 1, out: 3, gain: -3 }], edges: [] },
  { name: 'a fade in and out', duration: 3, clips: [{ src: 'low', in: 0.5, out: 2.5, fadeIn: 0.5, fadeOut: 0.5 }], edges: [] },
  // a tone cut in the middle of its wave: its start and its end jump (a micro-fade at each edge is plan M1)
  { name: 'a cut in the middle of a wave', duration: 3, clips: [{ src: 'low', in: 1, out: 2.0011, start: 0.0011 }], edges: [], awaits: 'M1' },
  // the master as a composition finishes it when its sound says nothing: -14 LUFS, the true peak under -1 dB
  { name: 'mastered', duration: 3, clips: [{ src: 'low', in: 0, out: 3 }, { src: 'high', in: 1, out: 2 }], edges: [], master: true },
];

/** the mix as it must be: each clip's source from its start, at its gain, its fades linear in gain, summed */
function expected(m: Mix): Float32Array {
  const out = new Float32Array(Math.round(m.duration * RATE));
  for (const c of m.clips) {
    const src = SOURCES[c.src], g = 10 ** ((c.gain ?? 0) / 20), i0 = Math.round(c.in * RATE), i1 = Math.round(c.out * RATE), s0 = Math.round((c.start ?? 0) * RATE);
    for (let i = i0; i < i1 && i < out.length; i++) {
      const t = (i - i0) / RATE, left = (i1 - i) / RATE;
      const fade = Math.min(1, c.fadeIn ? t / c.fadeIn : 1, c.fadeOut ? left / c.fadeOut : 1);
      out[i] += (src[s0 + i - i0] ?? 0) * g * fade;
    }
  }
  return out;
}
const onsets = (x: Float32Array) => { const out: number[] = []; let quiet = true; for (let i = 0; i < x.length; i++) { const loud = Math.abs(x[i]) > 0.02; if (loud && quiet) out.push(i / RATE); if (loud) quiet = false; else if (i % 480 === 0) { let any = false; for (let j = i; j < Math.min(x.length, i + 480); j++) if (Math.abs(x[j]) > 0.02) any = true; quiet = !any; } } return out; };
/** the worst jump around an edge, against the slope of the source there (the most a tone of its pitch and level moves in a sample) */
function click(x: Float32Array, at: number, slope: number): number {
  const i = Math.round(at * RATE);
  let worst = 0;
  for (let j = Math.max(1, i - 48); j < Math.min(x.length, i + 48); j++) worst = Math.max(worst, Math.abs(x[j] - x[j - 1]));
  return worst / slope;
}
const doc = (m: Mix) => ({
  schema: 'tramme/1', meta: { title: m.name }, tokens: {}, root: 'main',
  assets: Object.fromEntries(Object.keys(SOURCES).map((k) => [k, { type: 'audio', src: `${k}.wav` }])),
  compositions: { main: { name: 'main', width: 64, height: 36, fps: 30, duration: m.duration, background: '#000000', ...(m.master ? {} : { sound: { loudness: null } }),
    order: m.clips.map((_, i) => `c${i}`),
    layers: Object.fromEntries(m.clips.map((c, i) => [`c${i}`, { type: 'audio', in: c.in, out: c.out, props: { audio: c.src, ...(c.gain ? { gain: c.gain } : {}), ...(c.start ? { start: c.start } : {}), ...(c.fadeIn ? { fadeIn: c.fadeIn } : {}), ...(c.fadeOut ? { fadeOut: c.fadeOut } : {}) } }])) } },
});

it.skipIf(!CHROME)('the reference mixes sound as they must', async () => {
  const files = await mkdtemp(path.join(tmpdir(), 'tramme-mixes-'));
  const server = new Server(readConfig(path.join(files, 'document.tramme.json')));
  let browser: Awaited<ReturnType<typeof launch>>['browser'] | undefined;
  try {
    const bundle = await build({
      stdin: { resolveDir: path.resolve(import.meta.dirname, '../src'), contents: `
        import { exportInBrowser } from './webexport.ts';
        import { builtinRegistry } from '@tramme/nodes';
        globalThis.mixOf = async (doc) => {
          const r = await exportInBrowser(doc, location.href, 'wav', { compId: doc.root, registry: builtinRegistry(), watermark: false, sound: { container: 'wav', bits: 32, rate: 48000 } });
          const buf = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await r.blob.arrayBuffer());
          return { rate: buf.sampleRate, ch: Array.from(buf.getChannelData(0)), ch2: buf.numberOfChannels > 1 ? Array.from(buf.getChannelData(1)) : null };
        };
      ` },
      bundle: true, write: false, format: 'iife', loader: { '.svg': 'text', '.md': 'text', '.css': 'empty' }, jsx: 'automatic', jsxImportSource: 'preact',
    });
    server.use((_req, res, url) => {
      if (url.pathname === '/project/document.tramme.json') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end('<!doctype html><script defer src="/fixture.js"></script>'); return true; }
      const src = /^\/project\/(\w+)\.wav$/.exec(url.pathname)?.[1] as keyof typeof SOURCES | undefined;
      if (src && SOURCES[src]) { res.writeHead(200, { 'content-type': 'audio/wav' }); res.end(wav(SOURCES[src])); return true; }
      if (url.pathname === '/fixture.js') { res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' }); res.end(bundle.outputFiles[0].text); return true; }
      return false;
    });
    const port = await server.start();
    const launched = await launch();
    browser = launched.browser;
    await launched.page.goto(`http://127.0.0.1:${port}/project/document.tramme.json`);
    await launched.page.waitForFunction(() => 'mixOf' in globalThis);
    const bad: string[] = [];
    for (const m of MIXES) {
      const got = await launched.page.evaluate((d) => (globalThis as unknown as { mixOf: (d: unknown) => Promise<{ rate: number; ch: number[]; ch2: number[] | null }> }).mixOf(d), doc(m));
      const mix = Float32Array.from(got.ch), want = expected(m);
      if (m.master) {
        const both = [mix, Float32Array.from(got.ch2 ?? got.ch)], lufs = integratedLoudness(both, RATE), peak = 20 * Math.log10(truePeak(both));
        if (Math.abs(lufs + 14) > 0.5) bad.push(`${m.name}: ${lufs.toFixed(2)} LUFS (-14 expected)`);
        if (peak > -0.9) bad.push(`${m.name}: true peak ${peak.toFixed(2)} dB (under -1 expected)`);
        continue;
      }
      if (got.rate !== RATE) bad.push(`${m.name}: ${got.rate} Hz`);
      if (Math.abs(mix.length - want.length) > RATE * 0.002) bad.push(`${m.name}: ${(mix.length / RATE).toFixed(3)} s long (${m.duration} expected)`);
      const lufs = integratedLoudness([mix], RATE), lufsWant = integratedLoudness([want], RATE);
      if (Math.abs(lufs - lufsWant) > 0.5) bad.push(`${m.name}: ${lufs.toFixed(2)} LUFS (${lufsWant.toFixed(2)} expected)`);
      const peak = 20 * Math.log10(truePeak([mix])), peakWant = 20 * Math.log10(truePeak([want]));
      if (Math.abs(peak - peakWant) > 0.5) bad.push(`${m.name}: true peak ${peak.toFixed(2)} dB (${peakWant.toFixed(2)} expected)`);
      const at = onsets(mix), atWant = onsets(want);
      if (at.length !== atWant.length || at.some((t, i) => Math.abs(t - atWant[i]) > 0.005)) bad.push(`${m.name}: clips start at ${at.map((t) => t.toFixed(3))} (${atWant.map((t) => t.toFixed(3))} expected)`);
      // every edge of a clip inside the film: no jump past 1.5 times the slope of the loudest tone there (see M1)
      if (m.awaits) continue;
      const slopeOf = (c: Clip) => ((2 * Math.PI * (c.src === 'low' ? 220 : 1000)) / RATE) * (c.src === 'low' ? 0.5 : 0.3) * 10 ** ((c.gain ?? 0) / 20);
      for (const c of m.clips) for (const edge of [c.in, c.out]) {
        if (edge <= 0 || edge >= m.duration) continue;
        // the most the clips sounding there move in a sample, together
        const slope = m.clips.filter((o) => o.in <= edge + 0.001 && o.out >= edge - 0.001).reduce((n, o) => n + slopeOf(o), 0);
        const k = click(mix, edge, slope);
        if (k > 1.5) bad.push(`${m.name}: a click at ${edge} s (a jump ${k.toFixed(1)} times the signal's slope)`);
      }
    }
    expect(bad).toEqual([]);
  } finally {
    await browser?.close();
    server.close();
    await rm(files, { recursive: true, force: true });
  }
}, 300_000);
