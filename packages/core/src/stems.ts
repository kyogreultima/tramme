// The spectra around a stem separator (TIGER, Divide and Remaster: dialogue,
// music, effects). The network takes the short-time spectrum of a mono
// segment and gives back one spectrum per stem; the transform on both sides
// is done here, as the model's export expects it: a window of 2048 samples
// (Hann, periodic), a hop of 512, centred with the signal reflected at its
// ends, unnormalised. A sound longer than a segment is cut in segments that
// start every third of a segment, from two thirds before its start, so every
// sample lies in three of them; their stems are added and divided by three.
// Pure: the editor runs the network (onnxruntime-web) between these.

import { fft } from './spectrum.ts';

export const STEM_FFT = 2048;
export const STEM_HOP = 512;
export const STEM_BINS = STEM_FFT / 2 + 1;
/** the stems, in the order the network gives them */
export const STEMS = ['dialogue', 'music', 'effects'] as const;
export type Stem = (typeof STEMS)[number];

const hann = (() => {
  const w = new Float64Array(STEM_FFT);
  for (let i = 0; i < STEM_FFT; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / STEM_FFT);
  return w;
})();

/** the frames of a segment of n samples, centred */
export const stemFrames = (n: number) => Math.floor(n / STEM_HOP) + 1;

/** the reflected sample at i of x (centred padding) */
const reflect = (x: Float32Array, i: number) => {
  const n = x.length;
  if (n === 1) return x[0];
  while (i < 0 || i >= n) i = i < 0 ? -i : 2 * (n - 1) - i;
  return x[i];
};

/**
 * The spectrum of x as the network reads it: [re, im] × bins × frames, one
 * Float32Array laid channel, bin, frame (the [2, 1025, frames] of the model's input).
 */
export function stemSpectrum(x: Float32Array): Float32Array {
  const frames = stemFrames(x.length), out = new Float32Array(2 * STEM_BINS * frames);
  const re = new Float64Array(STEM_FFT), im = new Float64Array(STEM_FFT);
  for (let f = 0; f < frames; f++) {
    const start = f * STEM_HOP - STEM_FFT / 2;
    for (let i = 0; i < STEM_FFT; i++) { re[i] = reflect(x, start + i) * hann[i]; im[i] = 0; }
    fft(re, im);
    for (let b = 0; b < STEM_BINS; b++) { out[b * frames + f] = re[b]; out[(STEM_BINS + b) * frames + f] = im[b]; }
  }
  return out;
}

/**
 * The samples of one spectrum ([re, im] × bins × frames from `at`, as the
 * network's output lays each stem), n samples long: the inverse transform,
 * overlap-added and divided by the window's summed square.
 */
export function stemSignal(spec: Float32Array, frames: number, n: number, at = 0): Float32Array {
  const len = (frames - 1) * STEM_HOP + STEM_FFT, acc = new Float64Array(len), norm = new Float64Array(len);
  const re = new Float64Array(STEM_FFT), im = new Float64Array(STEM_FFT);
  for (let f = 0; f < frames; f++) {
    for (let b = 0; b < STEM_BINS; b++) { re[b] = spec[at + b * frames + f]; im[b] = -spec[at + (STEM_BINS + b) * frames + f]; }
    // the other half mirrored (a real signal): conjugated, then the inverse as a forward transform of the conjugate
    for (let b = 1; b < STEM_FFT / 2; b++) { re[STEM_FFT - b] = re[b]; im[STEM_FFT - b] = -im[b]; }
    fft(re, im);
    const o = f * STEM_HOP;
    for (let i = 0; i < STEM_FFT; i++) { acc[o + i] += (re[i] / STEM_FFT) * hann[i]; norm[o + i] += hann[i] * hann[i]; }
  }
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) { const j = i + STEM_FFT / 2; out[i] = norm[j] > 1e-8 ? acc[j] / norm[j] : 0; }
  return out;
}

/** where each segment of `size` samples starts, for a sound of n samples: every third of a segment, from two thirds before 0 */
export function stemSegments(n: number, size: number): number[] {
  const step = Math.round(size / 3), out: number[] = [];
  for (let s = -2 * step; s < n; s += step) out.push(s);
  return out;
}

/** the samples of x from `start`, `size` long, zeros outside it */
export function stemSlice(x: Float32Array, start: number, size: number): Float32Array {
  const out = new Float32Array(size);
  const from = Math.max(0, start), to = Math.min(x.length, start + size);
  if (to > from) out.set(x.subarray(from, to), from - start);
  return out;
}

/** a segment's stems added into the sound's at `start`, each already divided by three */
export function addStems(into: Float32Array[], stems: Float32Array[], start: number): void {
  for (let k = 0; k < into.length; k++) {
    const dst = into[k], src = stems[k];
    for (let i = 0; i < src.length; i++) { const j = start + i; if (j >= 0 && j < dst.length) dst[j] += src[i] / 3; }
  }
}

export const rms = (x: Float32Array) => { let s = 0; for (const v of x) s += v * v; return Math.sqrt(s / Math.max(1, x.length)); };
