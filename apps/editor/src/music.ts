// Music made for a film template (plan S1.1): a score drawn from a seed, in one of a few moods (tempo, key,
// chords, how busy the drums and the melody are), then played by a small synthesiser in the browser, away from
// real time, into a WAV the new project keeps. Nothing is downloaded and no recording ships with the app: the
// same mood and seed always give the same piece, and it ends on its home chord, faded, at the film's length.

import { encodeWav } from '@tramme/render';

export type Mood = 'bright' | 'calm' | 'drive' | 'warm' | 'tense' | 'festive';
export const MOODS: Mood[] = ['bright', 'calm', 'drive', 'warm', 'tense', 'festive'];

export type Voice = 'pad' | 'bass' | 'lead' | 'kick' | 'snare' | 'hat';
/** one note of the score: when (s), how long (s), which pitch (MIDI), how loud (0 to 1), played by which voice */
export interface Note { t: number; dur: number; midi: number; vel: number; voice: Voice }
export interface Score { mood: Mood; bpm: number; seconds: number; root: number; scale: number[]; notes: Note[] }

interface MoodSpec {
  bpm: number;
  /** the key's home note (MIDI) */
  root: number;
  /** the scale's steps from the home note */
  scale: number[];
  /** the chords, as degrees of the scale (0 the home chord), one a bar */
  chords: number[];
  /** drums: none, soft (kick and hat), full (kick, snare, hats) */
  drums: 'none' | 'soft' | 'full';
  /** how many of a bar's eighths carry a melody note, 0 to 1 */
  melody: number;
  /** the bass: one note a bar, on each beat, or on eighths */
  bass: 'whole' | 'beats' | 'eighths';
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11], MINOR = [0, 2, 3, 5, 7, 8, 10], DORIAN = [0, 2, 3, 5, 7, 9, 10];
const SPECS: Record<Mood, MoodSpec> = {
  bright: { bpm: 112, root: 60, scale: MAJOR, chords: [0, 4, 5, 3], drums: 'full', melody: 0.45, bass: 'beats' },
  calm: { bpm: 76, root: 57, scale: MAJOR, chords: [0, 3, 5, 4], drums: 'none', melody: 0.22, bass: 'whole' },
  drive: { bpm: 124, root: 55, scale: MINOR, chords: [0, 5, 2, 6], drums: 'full', melody: 0.35, bass: 'eighths' },
  warm: { bpm: 92, root: 58, scale: MAJOR, chords: [0, 5, 3, 4], drums: 'soft', melody: 0.3, bass: 'beats' },
  tense: { bpm: 100, root: 50, scale: MINOR, chords: [0, 0, 5, 4], drums: 'soft', melody: 0.18, bass: 'eighths' },
  festive: { bpm: 120, root: 62, scale: DORIAN, chords: [0, 3, 4, 3], drums: 'full', melody: 0.55, bass: 'beats' },
};

/** the same random numbers for the same seed */
function rand(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** a degree of the scale as a pitch, the octave carried (degree 7 is the home note an octave up) */
export const pitchOf = (spec: { root: number; scale: number[] }, degree: number) => {
  const n = spec.scale.length, o = Math.floor(degree / n), d = ((degree % n) + n) % n;
  return spec.root + 12 * o + spec.scale[d];
};

/**
 * The score of a piece in a mood, `seconds` long: a chord a bar (a pad holding it), the bass, the drums and a
 * melody on the chord's notes and the steps between them. The last bar goes back to the home chord, so the piece
 * ends at rest wherever the film stops; nothing sounds past `seconds`.
 */
export function score(mood: Mood, seconds: number, seed = 1): Score {
  const spec = SPECS[mood] ?? SPECS.bright;
  const r = rand(seed * 7919 + MOODS.indexOf(mood) * 104729);
  const beat = 60 / spec.bpm, bar = beat * 4, eighth = beat / 2;
  const bars = Math.max(1, Math.ceil(seconds / bar));
  const notes: Note[] = [];
  const push = (n: Note) => { if (n.t < seconds - 0.02) notes.push({ ...n, dur: Math.min(n.dur, seconds - n.t) }); };
  let melodyAt = 4; // the melody's place on the scale, wandering by steps
  for (let b = 0; b < bars; b++) {
    const t0 = b * bar, last = b === bars - 1;
    const degree = last ? 0 : spec.chords[b % spec.chords.length];
    const chord = [degree, degree + 2, degree + 4].map((d) => pitchOf(spec, d));
    // the pad: the chord held for the bar
    for (const m of chord) push({ t: t0, dur: bar * 1.02, midi: m, vel: 0.32, voice: 'pad' });
    // the bass: the chord's root an octave or two down
    const low = pitchOf(spec, degree) - 24;
    if (spec.bass === 'whole') push({ t: t0, dur: bar * 0.95, midi: low, vel: 0.6, voice: 'bass' });
    else {
      const step = spec.bass === 'beats' ? beat : eighth;
      for (let k = 0; k < bar / step - 1e-6; k++) push({ t: t0 + k * step, dur: step * 0.8, midi: low + (spec.bass === 'eighths' && k % 2 ? 12 : 0), vel: k === 0 ? 0.7 : 0.52, voice: 'bass' });
    }
    // the drums
    if (spec.drums !== 'none') for (let k = 0; k < 8; k++) {
      const t = t0 + k * eighth;
      if (k % 4 === 0 || (spec.drums === 'full' && k === 6 && r() < 0.4)) push({ t, dur: 0.3, midi: 36, vel: 0.85, voice: 'kick' });
      if (spec.drums === 'full' && (k === 2 || k === 6)) push({ t, dur: 0.2, midi: 38, vel: 0.55, voice: 'snare' });
      push({ t, dur: 0.06, midi: 42, vel: k % 2 ? 0.18 : 0.28, voice: 'hat' });
    }
    // the melody: on the eighths it chooses, near the chord, an octave above the pad; the last bar rests on the home note
    if (last) { push({ t: t0, dur: bar, midi: pitchOf(spec, 7), vel: 0.5, voice: 'lead' }); continue; }
    for (let k = 0; k < 8; k++) {
      if (r() > spec.melody) continue;
      melodyAt += r() < 0.5 ? -1 : 1;
      // pulled toward the chord's notes, kept within an octave and a half
      const tones = [degree, degree + 2, degree + 4, degree + 7].map((d) => d % 7);
      if (k % 2 === 0 && !tones.includes(((melodyAt % 7) + 7) % 7)) melodyAt += 1;
      melodyAt = Math.max(2, Math.min(12, melodyAt));
      push({ t: t0 + k * eighth, dur: eighth * (r() < 0.3 ? 2 : 0.9), midi: pitchOf(spec, melodyAt) + 12, vel: 0.35 + r() * 0.2, voice: 'lead' });
    }
  }
  notes.sort((a, b) => a.t - b.t || a.midi - b.midi);
  return { mood, bpm: spec.bpm, seconds, root: spec.root, scale: spec.scale, notes };
}

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/**
 * The score played, away from real time, by a small synthesiser: a soft pad (two detuned saws, filtered), a
 * round bass, a plucked lead, a kick, a snare and a hat made of noise; compressed, faded in and out. Mono.
 */
export async function renderScore(sc: Score, sampleRate = 24000): Promise<AudioBuffer> {
  const length = Math.max(1, Math.ceil(sc.seconds * sampleRate));
  const ctx = new OfflineAudioContext(1, length, sampleRate);
  const master = ctx.createGain(), comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.2;
  master.connect(comp).connect(ctx.destination);
  // the whole piece faded in at its start and out over its last second and a half
  const fade = Math.min(1.5, sc.seconds / 3);
  master.gain.setValueAtTime(0, 0);
  master.gain.linearRampToValueAtTime(0.8, Math.min(0.3, sc.seconds / 4));
  master.gain.setValueAtTime(0.8, Math.max(0.3, sc.seconds - fade));
  master.gain.linearRampToValueAtTime(0, sc.seconds);
  const noise = ctx.createBuffer(1, sampleRate, sampleRate);
  const data = noise.getChannelData(0), r = rand(9);
  for (let i = 0; i < data.length; i++) data[i] = r() * 2 - 1;
  const env = (g: GainNode, t: number, dur: number, peak: number, attack: number, release: number) => {
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.setValueAtTime(peak, Math.max(t + attack, t + dur - release));
    g.gain.linearRampToValueAtTime(0, t + dur);
  };
  for (const n of sc.notes) {
    const g = ctx.createGain();
    g.connect(master);
    const end = n.t + n.dur + 0.05;
    if (n.voice === 'pad' || n.voice === 'lead') {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = n.voice === 'pad' ? 1400 : 2600; f.Q.value = 0.5;
      f.connect(g);
      const detunes = n.voice === 'pad' ? [-7, 7] : [0];
      for (const d of detunes) {
        const o = ctx.createOscillator();
        o.type = n.voice === 'pad' ? 'sawtooth' : 'triangle'; o.frequency.value = hz(n.midi); o.detune.value = d;
        o.connect(f); o.start(n.t); o.stop(end);
      }
      if (n.voice === 'pad') env(g, n.t, n.dur, n.vel * 0.16, 0.4, 0.5);
      else env(g, n.t, n.dur, n.vel * 0.3, 0.008, Math.min(0.25, n.dur * 0.6));
    } else if (n.voice === 'bass') {
      const o = ctx.createOscillator();
      o.type = 'triangle'; o.frequency.value = hz(n.midi);
      o.connect(g); o.start(n.t); o.stop(end);
      env(g, n.t, n.dur, n.vel * 0.45, 0.01, Math.min(0.12, n.dur / 2));
    } else if (n.voice === 'kick') {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(130, n.t); o.frequency.exponentialRampToValueAtTime(42, n.t + 0.12);
      o.connect(g); o.start(n.t); o.stop(n.t + 0.35);
      g.gain.setValueAtTime(n.vel * 0.9, n.t); g.gain.exponentialRampToValueAtTime(0.001, n.t + 0.3);
    } else {
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter();
      src.buffer = noise;
      f.type = n.voice === 'snare' ? 'bandpass' : 'highpass'; f.frequency.value = n.voice === 'snare' ? 1800 : 7000;
      src.connect(f).connect(g); src.start(n.t, (n.t * 0.37) % 0.5); src.stop(n.t + (n.voice === 'snare' ? 0.2 : 0.06));
      g.gain.setValueAtTime(n.vel * (n.voice === 'snare' ? 0.5 : 0.25), n.t);
      g.gain.exponentialRampToValueAtTime(0.001, n.t + (n.voice === 'snare' ? 0.18 : 0.05));
    }
  }
  return ctx.startRendering();
}

/** a piece in a mood as the WAV file a project keeps */
export async function musicWav(mood: Mood, seconds: number, seed = 1): Promise<Uint8Array> {
  return encodeWav(await renderScore(score(mood, seconds, seed)));
}
