// The waveform of each sound file, drawn in its clips on the timeline:
// decoded once in the background, a piece at a time (plan N13.2), kept as
// peaks (a hundred a second), the timeline drawn again when they are ready.

import { signal } from '@preact/signals';
import { fft } from '@tramme/core';
import { soundPieces } from '@tramme/render';

const PER_SECOND = 100;
const peaks = new Map<string, Float32Array | null>();
/** bumped when peaks are ready: the clips that wait for them are drawn again */
export const wavesReady = signal(0);

/** a file read again (changed elsewhere, plan N14): its waveform and spectrogram made anew when next asked */
export function forgetWaves(url: string) { peaks.delete(url); spectrograms.delete(url); }

/** a file's whole sound decoded at once: for a container the piece-by-piece reader does not take */
const wholeSound = (url: string, rate: number) => fetch(url).then((r) => r.arrayBuffer()).then((b) => new OfflineAudioContext(1, 1, rate).decodeAudioData(b));

/**
 * A file's sound handed over piece by piece (plan N13.2): by ranges and a piece decoded at a time, so an hour of film
 * never sits whole in memory; a container that reader does not take decoded whole, as one piece. `at` in seconds.
 */
async function eachPiece(url: string, rate: number, use: (at: number, channels: Float32Array[], rate: number) => void): Promise<{ rate: number; duration: number }> {
  const s = await soundPieces(url).catch(() => null);
  if (s) {
    for await (const { at, buffer } of s.pieces) use(at, Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c)), buffer.sampleRate);
    return { rate: s.rate, duration: s.duration };
  }
  const buf = await wholeSound(url, rate);
  use(0, Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c)), buf.sampleRate);
  return { rate: buf.sampleRate, duration: buf.duration };
}

/** the loudest sample of each hundredth of a second of a file; undefined while it is read, null when it cannot be */
export function peaksOf(url: string): Float32Array | null | undefined {
  if (peaks.has(url)) return peaks.get(url) ?? undefined;
  peaks.set(url, null);
  let out = new Float32Array(PER_SECOND * 60);
  eachPiece(url, 48000, (at, channels, rate) => {
    const per = rate / PER_SECOND, first = Math.round(at * rate), n = channels[0].length;
    const need = Math.ceil((first + n) / per);
    if (need > out.length) { const grown = new Float32Array(Math.max(need, out.length * 2)); grown.set(out); out = grown; }
    for (const d of channels) for (let j = 0; j < n; j++) {
      const i = Math.floor((first + j) / per), a = Math.abs(d[j]);
      if (i >= 0 && a > out[i]) out[i] = a;
    }
  }).then(({ duration }) => {
    peaks.set(url, out.slice(0, Math.max(1, Math.ceil(duration * PER_SECOND))));
    wavesReady.value++;
  }).catch(() => { /* not a sound the browser reads: no waveform */ });
  return undefined;
}

/**
 * The outline of a clip's waveform in a box of `width` × 100: the file from
 * `offset` seconds, `seconds` of the timeline long, played at `rate`.
 * Mirrored around the middle, at most one point every two pixels.
 */
export function wavePath(p: Float32Array, offset: number, seconds: number, rate: number, width: number, scale: 'linear' | 'log' = 'linear'): string {
  const step = Math.max(2, width / 600), top: string[] = [], bottom: string[] = [];
  // in decibels (plan M10), the quiet parts show: 60 dB from the bottom of the clip to its top
  const height = (a: number) => (scale === 'log' ? Math.max(0, Math.min(1, (20 * Math.log10(Math.max(1e-6, a)) + 60) / 60)) : Math.min(1, a));
  for (let x = 0; x <= width; x += step) {
    const at = Math.floor((offset + (x / width) * seconds * rate) * PER_SECOND), v = height(p[at] ?? 0) * 48;
    top.push(`${x.toFixed(1)},${(50 - v).toFixed(1)}`);
    bottom.push(`${x.toFixed(1)},${(50 + v).toFixed(1)}`);
  }
  return `M${top.join('L')}L${bottom.reverse().join('L')}Z`;
}

/** where a clip's file clips (a peak at full scale, plan M10): the x ranges in a box of `width`, merged */
export function clipMarks(p: Float32Array, offset: number, seconds: number, rate: number, width: number): [number, number][] {
  const out: [number, number][] = [], from = Math.floor(offset * PER_SECOND), to = Math.ceil((offset + seconds * rate) * PER_SECOND);
  const x = (i: number) => ((i / PER_SECOND - offset) / (seconds * rate)) * width;
  for (let i = Math.max(0, from); i < Math.min(p.length, to); i++) {
    if (p[i] < 0.995) continue;
    const a = x(i), b = x(i + 1), last = out.at(-1);
    if (last && a - last[1] < 2) last[1] = b; else out.push([a, Math.max(b, a + 1.5)]);
  }
  return out;
}

const SPEC_PER_SECOND = 20, SPEC_BANDS = 48, SPEC_LO = 50, SPEC_HI = 12000;
export interface Spectrogram { perSecond: number; bands: number; frames: number; levels: Uint8Array }
const spectrograms = new Map<string, Spectrogram | null>();
/**
 * The spectrogram of a file (plan M10): 20 columns a second, 48 bands on a
 * log scale from 50 Hz to 12 kHz, each level 0 to 255 over 70 dB; read in
 * the background like the peaks, undefined until ready.
 */
export function spectrogramOf(url: string): Spectrogram | null | undefined {
  if (spectrograms.has(url)) return spectrograms.get(url) ?? undefined;
  spectrograms.set(url, null);
  // the file's sound made mono and cut into windows as it comes, at its own rate: a window as long as 1024 samples
  // at 24 kHz, only the samples still to be windowed kept
  let N = 0, hop = 0, edges: number[] = [], re = new Float64Array(0), im = new Float64Array(0);
  let kept = new Float32Array(0), base = 0, filled = 0, next = 0;
  const parts: Uint8Array[] = [];
  const frame = (f: number) => {
    const at = f * hop - N / 2;
    for (let i = 0; i < N; i++) { const k = at + i - base; re[i] = k >= 0 && k < filled ? kept[k] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)) : 0; im[i] = 0; }
    fft(re, im);
    const row = new Uint8Array(SPEC_BANDS);
    for (let b = 0; b < SPEC_BANDS; b++) {
      let s = 0;
      const lo = Math.max(1, edges[b]), hi = Math.max(lo + 1, edges[b + 1]);
      for (let k = lo; k < hi; k++) s += re[k] * re[k] + im[k] * im[k];
      const db = 10 * Math.log10(s / (hi - lo) / (N * N / 16) + 1e-12);
      row[b] = Math.round(Math.max(0, Math.min(1, (db + 80) / 70)) * 255);
    }
    parts.push(row);
  };
  eachPiece(url, 24000, (at, channels, rate) => {
    if (!N) {
      N = 2 ** Math.round(Math.log2((1024 * rate) / 24000)); hop = Math.round(rate / SPEC_PER_SECOND);
      edges = Array.from({ length: SPEC_BANDS + 1 }, (_, k) => Math.round((SPEC_LO * Math.pow(SPEC_HI / SPEC_LO, k / SPEC_BANDS) * N) / rate));
      re = new Float64Array(N); im = new Float64Array(N);
    }
    const first = Math.round(at * rate) - base, n = channels[0].length;
    if (first + n > kept.length) { const grown = new Float32Array(Math.max(first + n, kept.length * 2, N * 2)); grown.set(kept.subarray(0, filled)); kept = grown; }
    for (const d of channels) for (let j = 0; j < n; j++) if (first + j >= 0) kept[first + j] += d[j] / channels.length;
    filled = Math.max(filled, first + n);
    // every window whose samples have all come
    while (next * hop + N / 2 <= base + filled) frame(next++);
    // the samples no window needs any more let go
    const drop = Math.max(0, Math.min(filled, next * hop - N / 2 - base));
    if (drop > 0) { kept.copyWithin(0, drop, filled); kept.fill(0, filled - drop, filled); filled -= drop; base += drop; }
  }).then(({ rate, duration }) => {
    const frames = Math.max(1, Math.ceil((duration * rate) / Math.max(1, hop)));
    while (N && next < frames) frame(next++);
    const levels = new Uint8Array(parts.length * SPEC_BANDS);
    parts.forEach((row, f) => levels.set(row, f * SPEC_BANDS));
    spectrograms.set(url, { perSecond: SPEC_PER_SECOND, bands: SPEC_BANDS, frames: parts.length, levels });
    wavesReady.value++;
  }).catch(() => { /* not a sound the browser reads: no spectrogram */ });
  return undefined;
}

/** a spectrogram's part drawn into a canvas of `width` × `height`: the file from `offset` s, `seconds` long at `rate`; low notes at the bottom */
export function drawSpectrogram(g: CanvasRenderingContext2D, sp: Spectrogram, offset: number, seconds: number, rate: number, width: number, height: number) {
  const img = g.createImageData(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)));
  const W = img.width, H = img.height;
  for (let x = 0; x < W; x++) {
    const f = Math.floor((offset + (x / W) * seconds * rate) * sp.perSecond);
    if (f < 0 || f >= sp.frames) continue;
    for (let y = 0; y < H; y++) {
      const b = Math.min(sp.bands - 1, Math.floor(((H - 1 - y) / H) * sp.bands)), v = sp.levels[f * sp.bands + b];
      const i = (y * W + x) * 4;
      // dark blue to orange to yellow with the level
      img.data[i] = Math.min(255, v * 1.6); img.data[i + 1] = Math.max(0, Math.min(255, (v - 90) * 1.5)); img.data[i + 2] = Math.max(0, 140 - v); img.data[i + 3] = Math.min(255, 60 + v);
    }
  }
  g.putImageData(img, 0, 0);
}
