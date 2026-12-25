import { describe, expect, it } from 'vitest';
import { analyseAudio, audioReader, logBands, reactSignal, Evaluator, type AudioAnalysis, type TrammeDoc } from '../src/index.ts';
import { builtinRegistry } from '@tramme/nodes';

const registry = builtinRegistry();

const RATE = 22050;

/** 20 s at 120 bpm: a kick on every beat (louder on the first of four), hats between, twice as loud from 10 s */
function groove(): Float32Array {
  const out = new Float32Array(RATE * 20);
  let seed = 7;
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let b = 0; b < 40; b++) {
    const t0 = 0.25 + b * 0.5, gain = (t0 >= 10 ? 1 : 0.45) * (b % 4 === 0 ? 1 : 0.6);
    for (let i = 0; i < RATE * 0.15; i++) {
      const k = Math.floor(t0 * RATE) + i;
      if (k < out.length) out[k] += gain * Math.sin(2 * Math.PI * 60 * (i / RATE)) * Math.exp(-i / (RATE * 0.04));
    }
    for (let i = 0; i < RATE * 0.03; i++) {
      const k = Math.floor((t0 + 0.25) * RATE) + i;
      if (k < out.length) out[k] += gain * 0.3 * noise() * Math.exp(-i / (RATE * 0.008));
    }
  }
  return out;
}

describe('audio analysis', () => {
  it('the 32 log bands light the band that holds the tone', () => {
    // a 1 kHz tone for 4 s
    const tone = new Float32Array(RATE * 4);
    for (let i = 0; i < tone.length; i++) tone[i] = 0.5 * Math.sin((2 * Math.PI * 1000 * i) / RATE);
    const a = analyseAudio(tone, RATE), bands = a.bands!;
    expect(bands).toHaveLength(32);
    expect(a.bandsRate).toBe(12.5);
    // the band whose edges bracket 1000 Hz
    const lo = 40, hi = Math.min(16000, RATE / 2 - 1);
    const held = Array.from({ length: 32 }, (_, b) => [lo * Math.pow(hi / lo, b / 32), lo * Math.pow(hi / lo, (b + 1) / 32)] as [number, number])
      .findIndex(([f0, f1]) => f0 <= 1000 && 1000 < f1);
    const loudest = bands.reduce((best, band, i) => (band.reduce((x, y) => x + y, 0) > bands[best].reduce((x, y) => x + y, 0) ? i : best), 0);
    expect(loudest).toBe(held);
  });

  it('the bands stay low in a silence: a quiet frame is not lifted to the top', () => {
    // a second of tone, then a second of silence
    const s = new Float32Array(RATE * 2);
    for (let i = 0; i < RATE; i++) s[i] = 0.5 * Math.sin((2 * Math.PI * 1000 * i) / RATE);
    const bands = analyseAudio(s, RATE).bands!;
    const late = bands.map((band) => band[band.length - 2]);
    expect(Math.max(...late)).toBeLessThan(0.05);
    expect(Math.max(...bands.map((band) => Math.max(...band)))).toBeCloseTo(1, 1);
  });

  const a = analyseAudio(groove(), RATE);

  it('finds the tempo, the beats and the bars', () => {
    expect(a.tempo).toBeGreaterThan(117);
    expect(a.tempo).toBeLessThan(123);
    expect(a.beats.length).toBeGreaterThanOrEqual(38);
    const gaps = a.beats.slice(1).map((t, i) => t - a.beats[i]);
    expect(Math.max(...gaps.map((g) => Math.abs(g - 0.5)))).toBeLessThan(0.05);
    // beats land on the kicks (0.25 + k/2), bars on the accented ones (every 2 s)
    const near = (t: number) => { const d = (((t - 0.25) % 0.5) + 0.5) % 0.5; return Math.min(d, 0.5 - d); };
    expect(Math.max(...a.beats.map(near))).toBeLessThan(0.04);
    const bars = a.downbeats.slice(1).map((t, i) => t - a.downbeats[i]);
    expect(bars.every((g) => Math.abs(g - 2) < 0.06)).toBe(true);
    const off = (((a.downbeats[0] - 0.25) % 2) + 2) % 2;
    expect(Math.min(off, 2 - off)).toBeLessThan(0.06);
  });

  it('finds the hits, the bands and the moment it gets louder', () => {
    expect(a.onsets.length).toBeGreaterThanOrEqual(60);
    expect(a.envelope.low.length).toBe(a.duration * a.rate);
    expect(Math.max(...a.envelope.rms)).toBe(1);
    expect(a.sections.some((s) => Math.abs(s.t - 10.25) < 1.1 && s.level > 0.2)).toBe(true);
  });

  it('says nothing of a pulse in silence', () => {
    const quiet = analyseAudio(new Float32Array(RATE * 6), RATE);
    expect(quiet.tempo).toBeNull();
    expect(quiet.beats).toEqual([]);
  });

  it('is read at any time as a pure function', () => {
    const at = audioReader(a, a.beats[4]);
    expect(at.pulse()).toBeCloseTo(1);
    expect(at.beat).toBe(4);
    expect(at.phase).toBeCloseTo(0);
    const later = audioReader(a, a.beats[4] + 0.2);
    expect(later.pulse(0.2)).toBeCloseTo(Math.exp(-1), 2);
    expect(later.phase).toBeGreaterThan(0.3);
    expect(audioReader(a, 15).section).toBeGreaterThanOrEqual(1);
    expect(audioReader(null, 3).pulse()).toBe(0);
  });
});

describe('following the music', () => {
  const analysis: AudioAnalysis = {
    version: 1, kind: 'audio-analysis', duration: 10, rate: 50,
    envelope: { rms: Array(500).fill(0.5), low: Array(500).fill(0.8), mid: Array(500).fill(0.2), high: Array(500).fill(0.1) },
    onsets: [1, 2, 3], tempo: 60, beats: [1, 2, 3, 4], downbeats: [1], sections: [], bands: [],
  };
  function doc(): TrammeDoc {
    return {
      schema: 'tramme/1', meta: { title: 'Music' }, tokens: {}, root: 'main',
      assets: { song: { type: 'audio', src: 'song.mp3' }, 'analysis-song': { type: 'json', src: 'song.json' } },
      compositions: { main: { name: 'Main', width: 100, height: 100, fps: 30, duration: 10, order: ['music', 'dot'], layers: {
        // the song starts at 2 s in the composition, 0.5 s into the file
        music: { type: 'audio', in: 2, props: { audio: 'song', start: 0.5 } },
        dot: { type: 'shape.rect', props: { size: { $v: [10, 10], $mod: [{ type: 'react', source: 'music', signal: 'beat', amount: 10, decay: 0.1 }] } }, transform: { opacity: { $expr: "audio('music').energy('low')" } } },
      } } },
    };
  }
  const data = (id: string) => (id === 'analysis-song' ? analysis : undefined);

  it('in the time of the sound layer, through expressions and the react modifier', () => {
    const ev = new Evaluator(doc(), registry, { data });
    // composition 3.5 s = file 2 s: a beat
    expect(ev.value('dot.size', 3.5)).toEqual([20, 20]);
    expect((ev.value('dot.size', 3.6) as number[])[0]).toBeCloseTo(10 + 10 * Math.exp(-1));
    expect(ev.value('dot.transform.opacity', 3)).toBeCloseTo(0.8);
  });

  it('stays still without the analysis loaded', () => {
    const ev = new Evaluator(doc(), registry);
    expect(ev.value('dot.size', 3.5)).toEqual([10, 10]);
    expect(ev.value('dot.transform.opacity', 3)).toBe(0);
  });
});

describe('the react modifier tuned by ear (plan H14)', () => {
  // a kick every second in the lowest bands, a hat in the highest, at 12.5 band frames a second
  const frames = 125, band = (on: (f: number) => number) => Array.from({ length: frames }, (_, f) => on(f));
  const kick = (f: number) => (f % 12.5 < 1.5 ? 1 : 0.1), hat = (f: number) => ((f + 7.5) % 12.5 < 2.5 ? 0.9 : 0.05);
  const a: AudioAnalysis = {
    version: 1, kind: 'audio-analysis', duration: 10, rate: 50,
    envelope: { rms: Array(500).fill(0.4), low: Array(500).fill(0.4), mid: Array(500).fill(0.4), high: Array(500).fill(0.4) },
    onsets: [], tempo: 60, beats: [0, 1, 2, 3], downbeats: [0], sections: [], bandsRate: 12.5,
    bands: Array.from({ length: 32 }, (_, b) => band(b < 5 ? kick : b > 26 ? hat : () => 0.2)),
  };
  const at = (t: number) => audioReader(a, t);

  it('reads the loudness of a band of frequencies', () => {
    expect(at(2.0).bands(40, 100)).toBeGreaterThan(0.9);
    expect(at(2.5).bands(40, 100)).toBeLessThan(0.2);
    expect(at(2.5).bands(8000, 16000)).toBeGreaterThan(0.8);
    expect(at(2.0).bands(8000, 16000)).toBeLessThan(0.1);
    // with no bands it reads the whole loudness
    expect(audioReader({ ...a, bands: undefined }, 2).bands(40, 100)).toBeCloseTo(0.4);
  });

  it('leaves out what is under the threshold and stretches the rest', () => {
    const p = { signal: 'band', decay: 0.2, low: 40, high: 100, threshold: 0.5 };
    expect(reactSignal(at, p, 2.5)).toBe(0);
    expect(reactSignal(at, p, 2.0)).toBeCloseTo(1, 1);
  });

  it('rises with the attack and falls with the release, the same frame alone or after others', () => {
    const p = { signal: 'band', decay: 0.2, low: 40, high: 100, attack: 0, release: 0.5 };
    // just after the kick ends, a slow release still holds most of it; without, it is gone
    expect(reactSignal(at, p, 2.2)).toBeGreaterThan(0.6);
    expect(reactSignal(at, { ...p, release: 0 }, 2.2)).toBeLessThan(0.2);
    const slow = { ...p, attack: 0.3, release: 0 };
    expect(reactSignal(at, slow, 2.04)).toBeLessThan(0.5);
    expect(reactSignal(at, p, 2.2)).toBe(reactSignal(at, p, 2.2));
  });
});
