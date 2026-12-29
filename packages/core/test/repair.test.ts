import { describe, expect, it } from 'vitest';
import { declick, declip, humFrequency, lowerBetween, reduceReverb, reduceWind, removeHum } from '../src/index.ts';

const RATE = 16000;
const gen = (seconds: number, f: (t: number, i: number) => number) => Float32Array.from({ length: Math.round(RATE * seconds) }, (_, i) => f(i / RATE, i));
/** the level of one frequency, dB, over the middle of a sound */
function level(x: Float32Array, f: number): number {
  const part = x.subarray(Math.round(x.length * 0.25), Math.round(x.length * 0.75));
  let re = 0, im = 0;
  for (let i = 0; i < part.length; i++) { const w = (2 * Math.PI * f * i) / RATE; re += part[i] * Math.cos(w); im -= part[i] * Math.sin(w); }
  return 20 * Math.log10((2 * Math.hypot(re, im)) / part.length + 1e-12);
}
const rms = (x: Float32Array, a = 0, b = x.length) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)); };
let seed = 3;
const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;

describe('the repairs of a voice (plan M8)', () => {
  it('finds a mains hum and notches it out with its harmonics, the voice kept', () => {
    const hum50 = gen(3, (t) => 0.2 * Math.sin(2 * Math.PI * 1000 * t) + 0.05 * (Math.sin(2 * Math.PI * 50 * t) + 0.6 * Math.sin(2 * Math.PI * 100 * t) + 0.4 * Math.sin(2 * Math.PI * 150 * t)));
    expect(humFrequency(hum50, RATE)).toBe(50);
    expect(humFrequency(gen(3, (t) => 0.2 * Math.sin(2 * Math.PI * 1000 * t) + 0.05 * Math.sin(2 * Math.PI * 60 * t) + 0.03 * Math.sin(2 * Math.PI * 120 * t)), RATE)).toBe(60);
    expect(humFrequency(gen(3, (t) => 0.2 * Math.sin(2 * Math.PI * 1000 * t)), RATE)).toBeNull();
    const out = removeHum(hum50, RATE, 50);
    for (const f of [50, 100, 150]) expect(level(out, f) - level(hum50, f)).toBeLessThan(-25);
    expect(Math.abs(level(out, 1000) - level(hum50, 1000))).toBeLessThan(0.2);
  });

  it('draws clipped peaks again, closer to the wave they cut', () => {
    const wave = gen(0.5, (t) => 1.6 * Math.sin(2 * Math.PI * 200 * t)), clipped = wave.map((v) => Math.max(-1, Math.min(1, v)));
    const { samples, runs } = declip(clipped);
    expect(runs).toBeGreaterThan(100);
    // against the true wave at the same peak: the error shrinks
    const err = (y: Float32Array) => { let peak = 0; for (const v of y) peak = Math.max(peak, Math.abs(v)); const k = peak / 1.6; return rms(Float32Array.from(y, (v, i) => v - wave[i] * k)); };
    expect(err(samples)).toBeLessThan(err(clipped) * 0.5);
    for (const v of samples) expect(Math.abs(v)).toBeLessThanOrEqual(0.99 + 1e-6);
  });

  it('takes the clicks out and leaves the sound around them', () => {
    const clean = gen(1, (t) => 0.3 * Math.sin(2 * Math.PI * 300 * t) + 0.1 * Math.sin(2 * Math.PI * 1700 * t));
    const dirty = clean.slice();
    for (const at of [1000, 4321, 9000, 12345]) { dirty[at] += 0.8; dirty[at + 1] -= 0.5; }
    const { samples, clicks } = declick(dirty, RATE);
    expect(clicks).toBe(4);
    expect(rms(Float32Array.from(samples, (v, i) => v - clean[i]))).toBeLessThan(rms(Float32Array.from(dirty, (v, i) => v - clean[i])) * 0.15);
    expect(declick(clean, RATE).clicks).toBe(0);
  });

  it('lowers the room\'s tail after each sound and keeps the sound', () => {
    // a burst every half second, each followed by a decaying tail (a room of 0.6 s)
    const dry = gen(3, (t) => ((t % 0.5) < 0.04 ? 0.5 * noise() : 0));
    const wet = Float32Array.from(dry);
    const tail = Math.round(RATE * 0.6);
    for (let i = 0; i < dry.length; i++) if (dry[i]) for (let k = 400; k < tail && i + k < wet.length; k += 7) wet[i + k] += dry[i] * 0.03 * Math.pow(10, (-3 * k) / tail) * noise();
    const out = reduceReverb(wet, RATE, 1);
    const tailRms = (x: Float32Array) => { let s = 0, n = 0; for (let b = 1; b < 5; b++) { const a = Math.round((b * 0.5 + 0.1) * RATE); s += rms(x, a, a + RATE * 0.3) ** 2; n++; } return Math.sqrt(s / n); };
    const headRms = (x: Float32Array) => { let s = 0, n = 0; for (let b = 1; b < 5; b++) { const a = Math.round(b * 0.5 * RATE); s += rms(x, a, a + RATE * 0.04) ** 2; n++; } return Math.sqrt(s / n); };
    expect(20 * Math.log10(tailRms(out) / tailRms(wet))).toBeLessThan(-4);
    expect(Math.abs(20 * Math.log10(headRms(out) / headRms(wet)))).toBeLessThan(2.5);
  });

  it('lowers the wind\'s rumble under a voice', () => {
    // a gusty rumble under 150 Hz, and a tone at 1 kHz
    let lp = 0;
    const windy = gen(3, (t) => { lp += (noise() - lp) * 0.02; return 2.5 * lp * (0.6 + 0.4 * Math.sin(2 * Math.PI * 0.7 * t)) + 0.1 * Math.sin(2 * Math.PI * 1000 * t); });
    const out = reduceWind(windy, RATE);
    const lowRms = (x: Float32Array) => { const y = x.slice(); let a = 0; for (let i = 0; i < y.length; i++) { a += (y[i] - a) * 0.05; y[i] = a; } return rms(y); };
    expect(20 * Math.log10(lowRms(out) / lowRms(windy))).toBeLessThan(-6);
    expect(Math.abs(level(out, 1000) - level(windy, 1000))).toBeLessThan(1);
  });

  it('brings down what lies between the sentences', () => {
    const x = gen(2, () => 0.2);
    const y = lowerBetween(x, RATE, [{ from: 0.5, to: 1.5 }], 12);
    expect(y[Math.round(RATE * 1)]).toBeCloseTo(0.2, 6);
    expect(y[Math.round(RATE * 0.2)]).toBeCloseTo(0.2 * Math.pow(10, -12 / 20), 6);
    expect(y[Math.round(RATE * 1.8)]).toBeCloseTo(0.2 * Math.pow(10, -12 / 20), 6);
  });
});
