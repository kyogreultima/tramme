// The waveform of each sound file, drawn in its clips on the timeline:
// decoded once in the background, kept as peaks (a hundred a second), the
// timeline drawn again when they are ready.

import { signal } from '@preact/signals';
import { fft } from '@tramme/core';

const PER_SECOND = 100;
const peaks = new Map<string, Float32Array | null>();
/** bumped when peaks are ready: the clips that wait for them are drawn again */
export const wavesReady = signal(0);

/** the loudest sample of each hundredth of a second of a file; undefined while it is read, null when it cannot be */
export function peaksOf(url: string): Float32Array | null | undefined {
  if (peaks.has(url)) return peaks.get(url) ?? undefined;
  peaks.set(url, null);
  fetch(url).then((r) => r.arrayBuffer()).then((b) => new OfflineAudioContext(1, 1, 48000).decodeAudioData(b)).then((buf) => {
    const per = Math.max(1, Math.round(buf.sampleRate / PER_SECOND)), n = Math.ceil(buf.length / per), out = new Float32Array(n);
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < n; i++) { let m = out[i]; for (let j = i * per, e = Math.min(d.length, j + per); j < e; j++) { const a = Math.abs(d[j]); if (a > m) m = a; } out[i] = m; }
    }
    peaks.set(url, out);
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
  fetch(url).then((r) => r.arrayBuffer()).then((b) => new OfflineAudioContext(1, 1, 24000).decodeAudioData(b)).then((buf) => {
    const rate = buf.sampleRate, N = 1024, hop = Math.round(rate / SPEC_PER_SECOND), frames = Math.max(1, Math.ceil(buf.length / hop));
    const mono = new Float32Array(buf.length);
    for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) mono[i] += d[i] / buf.numberOfChannels; }
    const edges = Array.from({ length: SPEC_BANDS + 1 }, (_, k) => Math.round((SPEC_LO * Math.pow(SPEC_HI / SPEC_LO, k / SPEC_BANDS) * N) / rate));
    const levels = new Uint8Array(frames * SPEC_BANDS), re = new Float64Array(N), im = new Float64Array(N);
    for (let f = 0; f < frames; f++) {
      const at = f * hop - N / 2;
      for (let i = 0; i < N; i++) { const k = at + i; re[i] = k >= 0 && k < mono.length ? mono[k] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)) : 0; im[i] = 0; }
      fft(re, im);
      for (let b = 0; b < SPEC_BANDS; b++) {
        let s = 0;
        const lo = Math.max(1, edges[b]), hi = Math.max(lo + 1, edges[b + 1]);
        for (let k = lo; k < hi; k++) s += re[k] * re[k] + im[k] * im[k];
        const db = 10 * Math.log10(s / (hi - lo) / (N * N / 16) + 1e-12);
        levels[f * SPEC_BANDS + b] = Math.round(Math.max(0, Math.min(1, (db + 80) / 70)) * 255);
      }
    }
    spectrograms.set(url, { perSecond: SPEC_PER_SECOND, bands: SPEC_BANDS, frames, levels });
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
