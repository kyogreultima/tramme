import { describe, expect, it } from 'vitest';
import { addStems, rms, stemFrames, stemSegments, stemSignal, stemSlice, stemSpectrum, STEM_BINS } from '../src/stems.ts';

const tone = (n: number) => Float32Array.from({ length: n }, (_, i) => 0.4 * Math.sin((2 * Math.PI * 440 * i) / 44100) + 0.2 * Math.sin((2 * Math.PI * 1234 * i) / 44100));

describe('the spectra around a stem separator', () => {
  it('lays the spectrum as the network reads it: re then im, bin by bin, frame by frame', () => {
    const x = tone(44100);
    const frames = stemFrames(x.length);
    expect(stemSpectrum(x).length).toBe(2 * STEM_BINS * frames);
  });

  it('gives back the sound it was given (the transform and its inverse)', () => {
    const x = tone(44100);
    const y = stemSignal(stemSpectrum(x), stemFrames(x.length), x.length);
    let err = 0;
    for (let i = 0; i < x.length; i++) err = Math.max(err, Math.abs(x[i] - y[i]));
    expect(err).toBeLessThan(1e-4);
  });

  it('puts every sample in three segments, whose stems added and divided by three give it back', () => {
    const n = 10_000, size = 3000, x = tone(n);
    const starts = stemSegments(n, size);
    const cover = new Array(n).fill(0);
    for (const s of starts) for (let i = Math.max(0, s); i < Math.min(n, s + size); i++) cover[i]++;
    expect(new Set(cover)).toEqual(new Set([3]));
    const out = [new Float32Array(n)];
    for (const s of starts) addStems(out, [stemSlice(x, s, size)], s);
    expect(rms(out[0].map((v, i) => v - x[i]))).toBeLessThan(1e-6);
  });
});
