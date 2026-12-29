import { describe, expect, it } from 'vitest';
import { activeBands, audioClips, bandResponseDb, bandsOf, biquad, EQ_PRESETS, eqResponseDb, flatBands, freqToX, listenBands, presetBands, xToFreq, type EqBand, type TrammeDoc } from '../src/index.ts';

const bell = (gain: number, frequency = 1000, q = 1): EqBand => ({ type: 'bell', frequency, gain, q, on: true });

/** a sine through a band's difference equation: its level change, dB, once settled */
function measured(b: EqBand, f: number, rate = 48000): number {
  const [b0, b1, b2, a0, a1, a2] = biquad(b, rate);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, inSq = 0, outSq = 0;
  for (let i = 0; i < rate; i++) {
    const x = Math.sin((2 * Math.PI * f * i) / rate), y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    if (i > rate / 2) { inSq += x * x; outSq += y * y; }
  }
  return 10 * Math.log10(outSq / inSq);
}

describe('the graphic equaliser (plan M3)', () => {
  it('is flat with its six bands as they start', () => {
    const flat = flatBands();
    expect(flat.map((b) => b.type)).toEqual(['highpass', 'lowshelf', 'bell', 'bell', 'highshelf', 'lowpass']);
    expect(activeBands(flat)).toEqual([]);
    for (const f of [30, 200, 1000, 5000, 15000]) expect(eqResponseDb(flat, f)).toBeCloseTo(0, 6);
  });

  it('lifts a bell by its gain at its frequency, and leaves the far bands alone', () => {
    expect(bandResponseDb(bell(6), 1000)).toBeCloseTo(6, 4);
    expect(bandResponseDb(bell(-9, 300), 300)).toBeCloseTo(-9, 4);
    expect(Math.abs(bandResponseDb(bell(6), 50))).toBeLessThan(0.3);
    // narrower with a higher Q
    expect(bandResponseDb(bell(6, 1000, 4), 1500)).toBeLessThan(bandResponseDb(bell(6, 1000, 0.7), 1500));
  });

  it('shelves reach their gain away from their corner, half of it at the corner', () => {
    const low: EqBand = { type: 'lowshelf', frequency: 120, gain: 6, q: 0.707, on: true };
    const high: EqBand = { type: 'highshelf', frequency: 8000, gain: -6, q: 0.707, on: true };
    expect(bandResponseDb(low, 20)).toBeCloseTo(6, 0);
    expect(bandResponseDb(low, 120)).toBeCloseTo(3, 1);
    expect(Math.abs(bandResponseDb(low, 5000))).toBeLessThan(0.1);
    expect(bandResponseDb(high, 19000)).toBeLessThan(-5);
    expect(Math.abs(bandResponseDb(high, 200))).toBeLessThan(0.1);
  });

  it('passes: 3 dB down at the corner, steeper beyond', () => {
    const hp: EqBand = { type: 'highpass', frequency: 100, gain: 0, q: 0.707, on: true };
    expect(bandResponseDb(hp, 100)).toBeCloseTo(-3, 1);
    expect(bandResponseDb(hp, 25)).toBeLessThan(-20);
    expect(Math.abs(bandResponseDb(hp, 2000))).toBeLessThan(0.1);
  });

  it('draws the sound the filter makes: the curve and a sine through the same coefficients agree', () => {
    for (const b of [bell(5, 800, 2), { type: 'lowshelf', frequency: 150, gain: -8, q: 0.707, on: true } as EqBand, { type: 'lowpass', frequency: 3000, gain: 0, q: 1.4, on: true } as EqBand])
      for (const f of [100, 800, 3000]) expect(measured(b, f)).toBeCloseTo(bandResponseDb(b, f), 1);
  });

  it('reads the former sliders into the bands, and folds them into the equaliser once it is there', () => {
    const old = bandsOf({ eqLow: 4, eqMid: -3, eqMidFreq: 2000, eqHigh: 2 });
    expect(old[1]).toMatchObject({ type: 'lowshelf', gain: 4 });
    expect(old[2]).toMatchObject({ type: 'bell', gain: -3, frequency: 2000 });
    expect(old[4]).toMatchObject({ type: 'highshelf', gain: 2 });
    const both = bandsOf({ eq: presetBands('warmVoice'), eqLow: 1 });
    expect(both[1].gain).toBeCloseTo(4, 6);
    expect(bandsOf({ eq: [{ type: 'nonsense' }, { type: 'bell', frequency: 99999, gain: 80 }] })).toEqual([{ type: 'bell', frequency: 20000, gain: 12, q: 1, on: true }]);
  });

  it('plays a layer\'s equaliser, the former sliders folded in', () => {
    const doc = (props: Record<string, unknown>) => ({
      version: 1, meta: { title: 't' }, root: 'main', assets: { s: { type: 'audio', src: 's.wav' } },
      compositions: { main: { name: 'main', width: 100, height: 100, fps: 30, duration: 10, order: ['a'], layers: { a: { type: 'audio', in: 0, out: 4, props: { audio: 's', ...props } } } } },
    }) as unknown as TrammeDoc;
    const [old] = audioClips(doc({ eqLow: 3 }), 'main');
    expect(old.eqLow).toBe(3);
    expect(old.eq).toBeUndefined();
    const [graphic] = audioClips(doc({ eq: presetBands('noRumble'), eqLow: 3 }), 'main');
    expect(graphic.eqLow).toBe(0);
    expect(graphic.eq?.map((b) => b.type)).toEqual(['highpass', 'lowshelf']);
    expect(graphic.eq?.[1].gain).toBe(3);
    const [flat] = audioClips(doc({ eq: flatBands() }), 'main');
    expect(flat.eq).toBeUndefined();
  });

  it('has presets that change the sound, and a way to hear each band alone', () => {
    for (const p of EQ_PRESETS) expect(activeBands(presetBands(p)).length).toBeGreaterThan(0);
    expect(eqResponseDb(presetBands('noRumble'), 30)).toBeLessThan(-10);
    expect(eqResponseDb(presetBands('roomForVoice'), 2500)).toBeLessThan(-3);
    // a bell alone: its range kept, the rest far down
    const alone = listenBands(bell(4, 1000, 1));
    expect(Math.abs(eqResponseDb(alone, 1000))).toBeLessThan(2);
    expect(eqResponseDb(alone, 100)).toBeLessThan(-20);
    expect(eqResponseDb(alone, 10000)).toBeLessThan(-20);
    // a high-pass alone: what it takes away
    expect(eqResponseDb(listenBands({ type: 'highpass', frequency: 200, gain: 0, q: 0.707, on: true }), 2000)).toBeLessThan(-30);
  });

  it('places frequencies along a log axis', () => {
    expect(freqToX(20)).toBe(0);
    expect(freqToX(20000)).toBeCloseTo(1, 9);
    expect(xToFreq(freqToX(1000))).toBeCloseTo(1000, 6);
    expect(freqToX(632.46)).toBeCloseTo(0.5, 3);
  });
});
