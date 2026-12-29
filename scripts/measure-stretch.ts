// node scripts/measure-stretch.ts <SignalsmithStretch.mjs>
//
// The measures behind plan M7: Tramme's pitch shifter (packages/render/src/pitch.ts,
// two read heads crossed in a delay line) against Signalsmith Stretch (MIT,
// WebAssembly, `npm pack signalsmith-stretch` gives the .mjs) on a voice, a chord
// and percussion, each shifted +5 and -7 semitones with its length kept. Tramme's
// runs here in Node; Signalsmith's in headless Chrome's OfflineAudioContext. The
// listening that goes with these numbers is the owner's (PLAN-DE-TRAVAIL.md).
//
// Measures, on the middle second of each output:
// - pitch error (cents) of the voice and the chord's lowest note against the shift asked;
// - harmonic purity (dB): the energy on the shifted partials against everything else;
// - level ripple (%): how much a steady chord's loudness wobbles (10 ms windows);
// - click spread (ms): over how long each percussion hit's energy is spread (80 % of it).

import fs from 'node:fs';
import http from 'node:http';
import { createPitchShifter } from '../packages/render/src/pitch.ts';
import { fft } from '../packages/core/src/spectrum.ts';
import { launch } from '../packages/cli/src/browser.ts';

const RATE = 48000, N = RATE * 3, SHIFTS = [5, -7];
const sig = {
  voice: Float32Array.from({ length: N }, (_, i) => {
    const t = i / RATE, f0 = 140 * (1 + 0.02 * Math.sin(2 * Math.PI * 5 * t));
    // the phase of a 140 Hz tone with a 5 Hz vibrato of ±2 % (the integral of its frequency)
    const phase = 2 * Math.PI * (140 * t - ((140 * 0.02) / (2 * Math.PI * 5)) * Math.cos(2 * Math.PI * 5 * t));
    let s = 0;
    for (let h = 1; h * f0 < 5000; h++) { const f = h * f0, env = Math.exp(-(((f - 700) / 300) ** 2)) + 0.6 * Math.exp(-(((f - 1200) / 350) ** 2)) + 0.3 * Math.exp(-(((f - 2600) / 500) ** 2)) + 0.05; s += env * Math.sin(h * phase) / Math.sqrt(h); }
    return 0.15 * s * (0.55 + 0.45 * Math.sin(2 * Math.PI * 4 * t));
  }),
  chord: Float32Array.from({ length: N }, (_, i) => { const t = i / RATE; return [220, 261.63, 329.63].reduce((s, f) => s + [1, 0.5, 0.25].reduce((a, g, h) => a + g * Math.sin(2 * Math.PI * f * (h + 1) * t), 0), 0) * 0.12; }),
  drums: (() => { let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1; return Float32Array.from({ length: N }, (_, i) => { const t = (i / RATE) % 0.25; return t < 0.03 ? 0.6 * rnd() * Math.exp(-t * 180) : 0; }); })(),
};

function tramme(x: Float32Array, semitones: number): Float32Array {
  const out = new Float32Array(x.length), s = createPitchShifter(RATE);
  for (let i = 0; i < x.length; i += 128) s.process(x.subarray(i, i + 128), out.subarray(i, i + 128), Math.pow(2, semitones / 12));
  return out;
}

const mid = (x: Float32Array) => x.subarray(RATE, RATE * 2);
function spectrum(x: Float32Array): Float64Array {
  const size = 16384, re = new Float64Array(size), im = new Float64Array(size);
  for (let i = 0; i < size; i++) re[i] = (x[i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1)));
  fft(re, im);
  return Float64Array.from({ length: size / 2 }, (_, k) => re[k] * re[k] + im[k] * im[k]);
}
const bin = (f: number) => Math.round((f * 16384) / RATE);
/** energy within ±3 bins of the partials against the rest, dB */
function purity(x: Float32Array, partials: number[]): number {
  const p = spectrum(mid(x)), on = new Set<number>();
  for (const f of partials) for (let d = -3; d <= 3; d++) on.add(bin(f) + d);
  let a = 0, b = 0;
  p.forEach((v, k) => { if (k < bin(30)) return; if (on.has(k)) a += v; else b += v; });
  return 10 * Math.log10(a / Math.max(1e-20, b));
}
/** the strongest frequency between lo and hi (Hz), refined between bins */
function peak(x: Float32Array, lo: number, hi: number): number {
  const p = spectrum(mid(x));
  let k0 = bin(lo);
  for (let k = bin(lo); k <= bin(hi); k++) if (p[k] > p[k0]) k0 = k;
  const a = Math.log(p[k0 - 1]), b = Math.log(p[k0]), c = Math.log(p[k0 + 1]), d = (a - c) / (2 * (a - 2 * b + c));
  return ((k0 + d) * RATE) / 16384;
}
const cents = (got: number, want: number) => 1200 * Math.log2(got / want);
function ripple(x: Float32Array): number {
  const w = RATE / 100, e: number[] = [];
  const m = mid(x);
  for (let i = 0; i + w <= m.length; i += w) { let s = 0; for (let j = 0; j < w; j++) s += m[i + j] ** 2; e.push(Math.sqrt(s / w)); }
  const mean = e.reduce((s, v) => s + v, 0) / e.length;
  return (100 * Math.sqrt(e.reduce((s, v) => s + (v - mean) ** 2, 0) / e.length)) / mean;
}
function spread(x: Float32Array): number {
  const hit = RATE / 4, out: number[] = [];
  for (let h = 4; h < 8; h++) {
    const seg = x.subarray(h * hit, (h + 1) * hit), e = Array.from(seg, (v) => v * v), total = e.reduce((s, v) => s + v, 0);
    const sorted = [...e].sort((a, b) => b - a);
    let acc = 0, n = 0;
    while (acc < 0.8 * total && n < sorted.length) acc += sorted[n++];
    out.push((n / RATE) * 1000);
  }
  return out.reduce((s, v) => s + v, 0) / out.length;
}

const mjs = process.argv[2];
if (!mjs || !fs.existsSync(mjs)) { console.error('usage: node scripts/measure-stretch.ts <SignalsmithStretch.mjs>'); process.exit(1); }
const { browser, page } = await launch();
// an AudioWorklet runs only in a secure page: a blank one served on localhost
const server = http.createServer((_, res) => { res.setHeader('content-type', 'text/html'); res.end('<!doctype html><title>stretch</title>'); });
await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
await page.goto(`http://localhost:${(server.address() as { port: number }).port}/`);
await page.addScriptTag({ type: 'module', content: fs.readFileSync(mjs, 'utf8').replace(/export\s+default\s+/, 'window.SignalsmithStretch = ') });
await page.waitForFunction(() => typeof (window as unknown as { SignalsmithStretch?: unknown }).SignalsmithStretch === 'function');
async function signalsmith(x: Float32Array, semitones: number): Promise<Float32Array> {
  const out = await page.evaluate(async (data: number[], semitones: number, rate: number) => {
    const ctx = new OfflineAudioContext(1, data.length, rate);
    const node = await (window as unknown as { SignalsmithStretch: (c: BaseAudioContext, o?: object) => Promise<AudioNode & Record<string, (...a: unknown[]) => unknown>> }).SignalsmithStretch(ctx, { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1] });
    await node.addBuffers([Float32Array.from(data)]);
    node.schedule({ active: true, input: 0, rate: 1, semitones, output: 0 });
    node.connect(ctx.destination);
    const b = await ctx.startRendering();
    return Array.from(b.getChannelData(0));
  }, Array.from(x), semitones, RATE);
  return Float32Array.from(out);
}

const rows: string[] = ['| signal | shift | measure | Tramme | Signalsmith |', '| --- | --- | --- | --- | --- |'];
const add = (s: string, k: number, m: string, a: number, b: number, unit: string) => rows.push(`| ${s} | ${k > 0 ? '+' : ''}${k} | ${m} | ${a.toFixed(1)} ${unit} | ${b.toFixed(1)} ${unit} |`);
for (const k of SHIFTS) {
  const r = Math.pow(2, k / 12);
  for (const name of ['voice', 'chord', 'drums'] as const) {
    const a = tramme(sig[name], k), b = await signalsmith(sig[name], k);
    if (name === 'voice') {
      add(name, k, 'pitch error', Math.abs(cents(peak(a, 120 * r, 165 * r), 140 * r)), Math.abs(cents(peak(b, 120 * r, 165 * r), 140 * r)), 'cents');
      // the voice's partials: its vibrato spreads each over ±2 %, so the purity reads the band around each
      const partials: number[] = []; for (let h = 1; h * 140 * r < 5000; h++) for (let d = -0.02; d <= 0.02; d += 0.004) partials.push(h * 140 * r * (1 + d));
      add(name, k, 'harmonic purity', purity(a, partials), purity(b, partials), 'dB');
    } else if (name === 'chord') {
      add(name, k, 'pitch error', Math.abs(cents(peak(a, 200 * r, 240 * r), 220 * r)), Math.abs(cents(peak(b, 200 * r, 240 * r), 220 * r)), 'cents');
      add(name, k, 'harmonic purity', purity(a, [220, 261.63, 329.63].flatMap((f) => [1, 2, 3].map((h) => f * h * r))), purity(b, [220, 261.63, 329.63].flatMap((f) => [1, 2, 3].map((h) => f * h * r))), 'dB');
      add(name, k, 'level ripple', ripple(a), ripple(b), '%');
    } else add(name, k, 'click spread', spread(a), spread(b), 'ms');
  }
}
add('drums', 0, 'click spread (original)', spread(sig.drums), spread(sig.drums), 'ms');
// the measures on the signals themselves, unshifted: what each method starts from
add('voice', 0, 'pitch error (original)', Math.abs(cents(peak(sig.voice, 120, 165), 140)), Math.abs(cents(peak(sig.voice, 120, 165), 140)), 'cents');
add('chord', 0, 'pitch error (original)', Math.abs(cents(peak(sig.chord, 200, 240), 220)), Math.abs(cents(peak(sig.chord, 200, 240), 220)), 'cents');
add('chord', 0, 'level ripple (original)', ripple(sig.chord), ripple(sig.chord), '%');
await browser.close();
server.close();
console.log(rows.join('\n'));
