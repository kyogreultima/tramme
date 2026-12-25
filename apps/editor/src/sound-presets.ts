// Sounds written as code, for what the recorded library lacks in motion
// design: whooshes, risers, booms, swells. The same form as the synth tool's
// code (the body of an async function (ctx, kit), see renderSynth in
// @tramme/render), so the assistant reads them as examples to start from.

import type { SoundEntry } from '@tramme/core';

const preset = (id: string, title: string, kind: string, tags: string[], duration: number, peakAt: number, code: string): SoundEntry =>
  ({ id: `synth-${id}`, title, kind, tags: ['synth', ...tags], source: 'preset', code: code.trim(), duration, peakAt, license: 'CC0', author: 'tramme' });

const SHORT_PRESETS: SoundEntry[] = [
  preset('whoosh', 'Whoosh', 'whoosh', ['transition', 'pass', 'air', 'smooth'], 0.9, 0.5, `
const d = kit.duration, n = kit.noise('pink');
const band = ctx.createBiquadFilter(); band.type = 'bandpass'; band.Q.value = 1.3;
kit.env(band.frequency, [[0, 280], [d * 0.55, 2400], [d, 450]], 'exp');
const g = ctx.createGain(); kit.env(g.gain, [[0, 0.001], [d * 0.55, 1], [d, 0.001]], 'exp');
const pan = ctx.createStereoPanner(); kit.env(pan.pan, [[0, -0.7], [d, 0.7]]);
n.connect(band).connect(g).connect(pan).connect(ctx.destination); n.start(0);`),

  preset('swoosh', 'Swoosh, short', 'whoosh', ['transition', 'fast', 'swipe', 'air'], 0.4, 0.2, `
const d = kit.duration, n = kit.noise('white');
const band = ctx.createBiquadFilter(); band.type = 'bandpass'; band.Q.value = 2;
kit.env(band.frequency, [[0, 900], [d * 0.5, 5200], [d, 1500]], 'exp');
const g = ctx.createGain(); kit.env(g.gain, [[0, 0.001], [d * 0.5, 1], [d, 0.001]], 'exp');
const pan = ctx.createStereoPanner(); kit.env(pan.pan, [[0, 0.6], [d, -0.6]]);
n.connect(band).connect(g).connect(pan).connect(ctx.destination); n.start(0);`),

  preset('riser', 'Riser', 'riser', ['build', 'tension', 'reveal', 'before'], 2.5, 2.45, `
const d = kit.duration;
const n = kit.noise('white'), hp = ctx.createBiquadFilter(); hp.type = 'highpass';
kit.env(hp.frequency, [[0, 200], [d, 7000]], 'exp');
const saw = ctx.createOscillator(); saw.type = 'sawtooth'; kit.env(saw.frequency, [[0, 110], [d, 880]], 'exp');
const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; kit.env(lp.frequency, [[0, 400], [d, 6000]], 'exp');
const tone = ctx.createGain(); tone.gain.value = 0.25;
const g = ctx.createGain(); kit.env(g.gain, [[0, 0.001], [d * 0.97, 1], [d, 0.001]], 'exp');
n.connect(hp).connect(g); saw.connect(lp).connect(tone).connect(g); g.connect(ctx.destination);
n.start(0); saw.start(0); saw.stop(d);`),

  preset('swell', 'Reverse swell', 'riser', ['reverse', 'cymbal', 'suck', 'build', 'transition'], 1.6, 1.55, `
const d = kit.duration, n = kit.noise('pink');
const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; kit.env(lp.frequency, [[0, 700], [d, 9000]], 'exp');
const g = ctx.createGain(); kit.env(g.gain, [[0, 0.001], [d * 0.96, 1], [d, 0.001]], 'exp');
n.connect(lp).connect(g).connect(ctx.destination); n.start(0);`),

  preset('boom', 'Sub boom', 'boom', ['sub', 'bass', 'drop', 'impact', 'cinematic', 'deep'], 1.6, 0.02, `
const d = kit.duration, sine = ctx.createOscillator(); sine.type = 'sine';
kit.env(sine.frequency, [[0, 110], [d * 0.7, 32]], 'exp');
const g = ctx.createGain(); kit.env(g.gain, [[0, 0.001], [0.01, 1], [d, 0.001]], 'exp');
const click = kit.noise('white', 0.03), cg = ctx.createGain(); kit.env(cg.gain, [[0, 0.6], [0.03, 0.001]], 'exp');
sine.connect(g).connect(ctx.destination); click.connect(cg).connect(ctx.destination);
sine.start(0); sine.stop(d); click.start(0);`),

  preset('impact', 'Cinematic impact', 'impact', ['cinematic', 'heavy', 'trailer', 'title', 'big', 'hit'], 2, 0.02, `
const d = kit.duration, sine = ctx.createOscillator(); kit.env(sine.frequency, [[0, 90], [0.6, 38]], 'exp');
const sg = ctx.createGain(); kit.env(sg.gain, [[0, 0.001], [0.008, 1], [d, 0.001]], 'exp');
const n = kit.noise('pink'), lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; kit.env(lp.frequency, [[0, 6000], [0.5, 300]], 'exp');
const ng = ctx.createGain(); kit.env(ng.gain, [[0, 0.001], [0.005, 0.8], [1.2, 0.001]], 'exp');
sine.connect(sg).connect(ctx.destination); n.connect(lp).connect(ng).connect(ctx.destination);
sine.start(0); sine.stop(d); n.start(0);`),

  preset('thump', 'Soft thump', 'impact', ['soft', 'low', 'body', 'kick', 'beat'], 0.5, 0.01, `
const d = kit.duration, o = ctx.createOscillator(); kit.env(o.frequency, [[0, 140], [0.15, 50]], 'exp');
const g = ctx.createGain(); kit.env(g.gain, [[0, 0.001], [0.005, 1], [d, 0.001]], 'exp');
o.connect(g).connect(ctx.destination); o.start(0); o.stop(d);`),

  preset('pop', 'Pop', 'pop', ['bubble', 'appear', 'light', 'playful'], 0.15, 0.03, `
const d = kit.duration, o = ctx.createOscillator(); o.type = 'sine';
kit.env(o.frequency, [[0, 420], [0.06, 1300]], 'exp');
const g = ctx.createGain(); kit.env(g.gain, [[0, 0.001], [0.012, 1], [d, 0.001]], 'exp');
o.connect(g).connect(ctx.destination); o.start(0); o.stop(d);`),

  preset('tick', 'Tick', 'click', ['tick', 'clock', 'counter', 'light', 'dry'], 0.05, 0.002, `
const n = kit.noise('white', 0.05), hp = ctx.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 3500; hp.Q.value = 4;
const g = ctx.createGain(); kit.env(g.gain, [[0, 1], [0.04, 0.001]], 'exp');
n.connect(hp).connect(g).connect(ctx.destination); n.start(0);`),

  preset('glitch', 'Glitch burst', 'glitch', ['digital', 'error', 'stutter', 'data', 'tech'], 0.5, 0.05, `
const d = kit.duration, o = ctx.createOscillator(); o.type = 'square';
const g = ctx.createGain(); g.gain.value = 0;
for (let t = 0; t < d; t += 0.03) {
  o.frequency.setValueAtTime(80 + kit.random() * 1800, t);
  g.gain.setValueAtTime(kit.random() < 0.7 ? 0.5 + kit.random() * 0.5 : 0, t);
}
g.gain.setValueAtTime(0, d - 0.01);
const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5000;
o.connect(lp).connect(g).connect(ctx.destination); o.start(0); o.stop(d);`),

  preset('sparkle', 'Sparkle', 'chime', ['magic', 'shine', 'shimmer', 'reveal', 'bright', 'positive'], 1.2, 0.1, `
const d = kit.duration;
for (let i = 0; i < 14; i++) {
  const t = kit.random() * d * 0.6, f = 2000 + kit.random() * 4000;
  const o = ctx.createOscillator(); o.frequency.value = f;
  const g = ctx.createGain(); kit.env(g.gain, [[t, 0.001], [t + 0.005, 0.3], [t + 0.35, 0.001]], 'exp');
  const p = ctx.createStereoPanner(); p.pan.value = kit.random() * 1.6 - 0.8;
  o.connect(g).connect(p).connect(ctx.destination); o.start(t); o.stop(t + 0.4);
}`),

  preset('power-down', 'Power down', 'fall', ['tape stop', 'shutdown', 'end', 'slow', 'down'], 1, 0.05, `
const d = kit.duration, o = ctx.createOscillator(); o.type = 'sawtooth';
kit.env(o.frequency, [[0, 260], [d, 25]], 'exp');
const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; kit.env(lp.frequency, [[0, 4000], [d, 150]], 'exp');
const g = ctx.createGain(); kit.env(g.gain, [[0, 0.8], [d, 0.001]], 'exp');
o.connect(lp).connect(g).connect(ctx.destination); o.start(0); o.stop(d);`),

  preset('ambience', 'Room tone', 'ambience', ['room', 'air', 'bed', 'background', 'texture', 'calm'], 8, 4, `
const d = kit.duration, n = kit.noise('brown');
const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
const g = ctx.createGain(); kit.env(g.gain, [[0, 0.001], [1, 0.5], [d - 1, 0.5], [d, 0.001]]);
n.connect(lp).connect(g).connect(ctx.destination); n.start(0);`),
];


// ── ambiences and music beds (plan F13.3) ────────────────────
// Long sounds to put under a film, written as code like the ones above so no licence has to be followed:
// 20 ambiences (bands of filtered noise that breathe, a hum, and events scattered in time: drops,
// chirps, crickets, crackles, rumbles) and 20 music beds (chords, a bass, an arpeggio and drums on
// a 16-step grid, a whole number of bars so they loop). Each one's code carries its own settings,
// so the assistant reads every one as an example to start from.

interface NoiseBand { color: 'white' | 'pink' | 'brown'; type: BiquadFilterType; freq: number; q?: number; gain: number; lfo?: number; depth?: number }
interface AmbienceEvent { kind: 'drop' | 'chirp' | 'cricket' | 'crackle' | 'rumble' | 'drip' | 'murmur' | 'horn'; rate: number; gain: number; freq?: number }
interface AmbienceSpec { bands: NoiseBand[]; hum?: { freq: number; harmonics: number[]; gain: number }; events?: AmbienceEvent[] }

/** the code of an ambience: its settings, then the same few lines that play them */
const ambienceCode = (spec: AmbienceSpec) => `
const P = ${JSON.stringify(spec)};
const d = kit.duration, out = ctx.createGain();
kit.env(out.gain, [[0, 0.001], [1.5, 1], [d - 1.5, 1], [d, 0.001]], 'exp');
out.connect(ctx.destination);
// bands of noise, each breathing slowly
for (const b of P.bands) {
  const n = kit.noise(b.color), f = ctx.createBiquadFilter(); f.type = b.type; f.frequency.value = b.freq; f.Q.value = b.q ?? 0.7;
  const g = ctx.createGain(); g.gain.value = b.gain;
  if (b.lfo) { const o = ctx.createOscillator(); o.frequency.value = b.lfo; const og = ctx.createGain(); og.gain.value = b.gain * (b.depth ?? 0.5); o.connect(og).connect(g.gain); o.start(0); }
  n.connect(f).connect(g).connect(out); n.start(0);
}
// a hum and its harmonics
if (P.hum) P.hum.harmonics.forEach((h, i) => { const o = ctx.createOscillator(); o.frequency.value = P.hum.freq * (i + 1); const g = ctx.createGain(); g.gain.value = P.hum.gain * h; o.connect(g).connect(out); o.start(0); });
// events scattered in time
for (const e of P.events ?? []) {
  for (let i = 0, n = Math.round(e.rate * d); i < n; i++) {
    const t = 0.3 + kit.random() * (d - 1.2), g = ctx.createGain(), pan = ctx.createStereoPanner(); pan.pan.value = kit.random() * 1.6 - 0.8;
    g.connect(pan).connect(out);
    if (e.kind === 'drop' || e.kind === 'drip' || e.kind === 'crackle') {
      const len = e.kind === 'crackle' ? 0.012 : e.kind === 'drip' ? 0.09 : 0.03, src = kit.noise('white', len), f = ctx.createBiquadFilter();
      f.type = 'bandpass'; f.frequency.value = (e.freq ?? 3000) * (0.6 + kit.random() * 0.8); f.Q.value = e.kind === 'drip' ? 12 : 2;
      kit.env(g.gain, [[t, e.gain * (0.3 + kit.random() * 0.7)], [t + len, 0.0001]], 'exp');
      src.connect(f).connect(g); src.start(t);
    } else if (e.kind === 'chirp' || e.kind === 'cricket') {
      const o = ctx.createOscillator(), f0 = (e.freq ?? 3500) * (0.8 + kit.random() * 0.4), notes = e.kind === 'cricket' ? 3 : 2 + Math.floor(kit.random() * 4);
      for (let k = 0; k < notes; k++) {
        const a = t + k * (e.kind === 'cricket' ? 0.045 : 0.12), len = e.kind === 'cricket' ? 0.03 : 0.08;
        o.frequency.setValueAtTime(f0, a); if (e.kind === 'chirp') o.frequency.exponentialRampToValueAtTime(f0 * 1.5, a + len);
        g.gain.setValueAtTime(0.0001, a); g.gain.exponentialRampToValueAtTime(e.gain, a + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, a + len);
      }
      o.connect(g); o.start(t); o.stop(t + notes * 0.15 + 0.1);
    } else if (e.kind === 'rumble') {
      const src = kit.noise('brown', 3), f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = e.freq ?? 120;
      kit.env(g.gain, [[t, 0.0001], [t + 0.4, e.gain], [t + 2.8, 0.0001]], 'exp'); src.connect(f).connect(g); src.start(t);
    } else if (e.kind === 'murmur') {
      const src = kit.noise('pink', 1.6), f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = (e.freq ?? 500) * (0.7 + kit.random() * 0.6); f.Q.value = 3;
      kit.env(g.gain, [[t, 0.0001], [t + 0.3, e.gain], [t + 1.5, 0.0001]], 'exp'); src.connect(f).connect(g); src.start(t);
    } else if (e.kind === 'horn') {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = (e.freq ?? 330) * (0.9 + kit.random() * 0.2);
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1200;
      kit.env(g.gain, [[t, 0.0001], [t + 0.05, e.gain], [t + 0.5, e.gain * 0.8], [t + 0.7, 0.0001]], 'exp'); o.connect(f).connect(g); o.start(t); o.stop(t + 0.75);
    }
  }
}`;

const ambience = (id: string, title: string, tags: string[], spec: AmbienceSpec, duration = 20): SoundEntry =>
  preset(`amb-${id}`, title, 'ambience', ['ambience', 'bed', 'loop', 'background', ...tags], duration, duration / 2, ambienceCode(spec));

const AMBIENCES: SoundEntry[] = [
  ambience('rain', 'Rain', ['rain', 'weather', 'calm', 'wet'], { bands: [{ color: 'pink', type: 'highpass', freq: 900, gain: 0.5, lfo: 0.13, depth: 0.2 }, { color: 'brown', type: 'lowpass', freq: 400, gain: 0.3 }], events: [{ kind: 'drop', rate: 30, gain: 0.25, freq: 4000 }] }),
  ambience('downpour', 'Downpour', ['rain', 'heavy', 'storm', 'weather'], { bands: [{ color: 'white', type: 'bandpass', freq: 2500, q: 0.4, gain: 0.6, lfo: 0.2, depth: 0.3 }, { color: 'brown', type: 'lowpass', freq: 250, gain: 0.5 }], events: [{ kind: 'drop', rate: 60, gain: 0.3, freq: 3000 }] }),
  ambience('storm', 'Thunderstorm', ['storm', 'thunder', 'rain', 'dark', 'weather'], { bands: [{ color: 'pink', type: 'highpass', freq: 700, gain: 0.5, lfo: 0.1, depth: 0.3 }], events: [{ kind: 'drop', rate: 35, gain: 0.25 }, { kind: 'rumble', rate: 0.2, gain: 1, freq: 90 }] }),
  ambience('wind', 'Wind', ['wind', 'air', 'outdoor', 'cold'], { bands: [{ color: 'pink', type: 'bandpass', freq: 500, q: 1.5, gain: 0.8, lfo: 0.08, depth: 0.8 }, { color: 'brown', type: 'lowpass', freq: 200, gain: 0.4, lfo: 0.05, depth: 0.6 }] }),
  ambience('desert-wind', 'Desert wind', ['wind', 'desert', 'empty', 'dry', 'sand'], { bands: [{ color: 'white', type: 'bandpass', freq: 1800, q: 3, gain: 0.35, lfo: 0.11, depth: 0.9 }, { color: 'pink', type: 'bandpass', freq: 350, q: 1, gain: 0.5, lfo: 0.06, depth: 0.7 }] }),
  ambience('ocean', 'Ocean waves', ['sea', 'waves', 'beach', 'water', 'calm'], { bands: [{ color: 'pink', type: 'lowpass', freq: 1200, gain: 0.9, lfo: 0.09, depth: 0.95 }, { color: 'white', type: 'highpass', freq: 3000, gain: 0.15, lfo: 0.09, depth: 0.9 }] }),
  ambience('stream', 'Stream', ['water', 'river', 'nature', 'flow'], { bands: [{ color: 'white', type: 'bandpass', freq: 1500, q: 1.2, gain: 0.4, lfo: 0.4, depth: 0.2 }], events: [{ kind: 'drip', rate: 12, gain: 0.25, freq: 1200 }] }),
  ambience('fire', 'Campfire', ['fire', 'warm', 'crackle', 'cosy'], { bands: [{ color: 'brown', type: 'lowpass', freq: 500, gain: 0.6, lfo: 0.3, depth: 0.3 }], events: [{ kind: 'crackle', rate: 25, gain: 0.8, freq: 2500 }] }),
  ambience('forest', 'Forest', ['forest', 'birds', 'nature', 'morning', 'green'], { bands: [{ color: 'pink', type: 'bandpass', freq: 600, q: 0.8, gain: 0.3, lfo: 0.07, depth: 0.5 }], events: [{ kind: 'chirp', rate: 0.8, gain: 0.25, freq: 3800 }] }),
  ambience('night', 'Summer night', ['night', 'crickets', 'insects', 'calm', 'warm'], { bands: [{ color: 'brown', type: 'lowpass', freq: 300, gain: 0.3 }], events: [{ kind: 'cricket', rate: 4, gain: 0.18, freq: 4500 }] }),
  ambience('city', 'City street', ['city', 'street', 'urban', 'busy', 'traffic'], { bands: [{ color: 'brown', type: 'lowpass', freq: 350, gain: 0.7, lfo: 0.06, depth: 0.4 }, { color: 'pink', type: 'bandpass', freq: 1000, q: 0.5, gain: 0.25 }], events: [{ kind: 'horn', rate: 0.15, gain: 0.25 }, { kind: 'murmur', rate: 1.5, gain: 0.2, freq: 450 }] }),
  ambience('traffic', 'Distant traffic', ['traffic', 'highway', 'road', 'city', 'hum'], { bands: [{ color: 'brown', type: 'lowpass', freq: 220, gain: 0.8, lfo: 0.04, depth: 0.5 }, { color: 'pink', type: 'bandpass', freq: 700, q: 1, gain: 0.2, lfo: 0.12, depth: 0.7 }] }),
  ambience('cafe', 'Café murmur', ['cafe', 'people', 'crowd', 'talk', 'indoor'], { bands: [{ color: 'pink', type: 'bandpass', freq: 600, q: 0.8, gain: 0.4 }], events: [{ kind: 'murmur', rate: 4, gain: 0.25, freq: 550 }, { kind: 'drip', rate: 0.5, gain: 0.15, freq: 3500 }] }),
  ambience('office', 'Office', ['office', 'work', 'indoor', 'quiet', 'hum'], { bands: [{ color: 'pink', type: 'lowpass', freq: 600, gain: 0.25 }], hum: { freq: 60, harmonics: [0.6, 0.3, 0.15], gain: 0.15 }, events: [{ kind: 'crackle', rate: 1.5, gain: 0.3, freq: 2000 }, { kind: 'murmur', rate: 0.6, gain: 0.12 }] }),
  ambience('air-con', 'Air conditioning', ['air', 'hvac', 'fan', 'indoor', 'room'], { bands: [{ color: 'pink', type: 'bandpass', freq: 400, q: 0.6, gain: 0.6 }, { color: 'white', type: 'highpass', freq: 5000, gain: 0.05 }], hum: { freq: 50, harmonics: [0.5, 0.25], gain: 0.2 } }),
  ambience('machine-room', 'Machine room', ['machine', 'industrial', 'factory', 'hum', 'tech'], { bands: [{ color: 'brown', type: 'lowpass', freq: 180, gain: 0.5 }], hum: { freq: 55, harmonics: [1, 0.5, 0.4, 0.2, 0.1], gain: 0.25 }, events: [{ kind: 'crackle', rate: 3, gain: 0.25, freq: 1200 }] }),
  ambience('cave', 'Cave', ['cave', 'drips', 'dark', 'underground', 'echo'], { bands: [{ color: 'brown', type: 'lowpass', freq: 150, gain: 0.5 }], events: [{ kind: 'drip', rate: 1.2, gain: 0.5, freq: 1800 }] }),
  ambience('underground', 'Underground rumble', ['subway', 'rumble', 'tunnel', 'low', 'tension'], { bands: [{ color: 'brown', type: 'lowpass', freq: 90, gain: 0.9, lfo: 0.03, depth: 0.6 }], events: [{ kind: 'rumble', rate: 0.25, gain: 0.7, freq: 70 }] }),
  ambience('space', 'Space drone', ['space', 'drone', 'sci-fi', 'deep', 'calm'], { bands: [{ color: 'pink', type: 'bandpass', freq: 200, q: 6, gain: 0.5, lfo: 0.05, depth: 0.6 }], hum: { freq: 41.2, harmonics: [0.6, 0, 0.35, 0, 0.2], gain: 0.25 } }),
  ambience('room-tone-warm', 'Warm room', ['room', 'tone', 'quiet', 'interior', 'warm'], { bands: [{ color: 'brown', type: 'lowpass', freq: 500, gain: 0.5 }, { color: 'pink', type: 'bandpass', freq: 1200, q: 0.5, gain: 0.08 }] }),
];

interface BedSpec {
  bpm: number; root: number; scale: number[]; chords: number[]; pad: OscillatorType; padCut: number;
  bass?: string; arp?: string; kick?: string; snare?: string; hat?: string; gains?: { pad?: number; bass?: number; arp?: number; drums?: number };
}

/** how many bars a bed plays: 8, or fewer at a slow tempo, so it stays under the synth's 30 s */
const barsOf = (bpm: number) => Math.max(2, Math.min(8, Math.floor((30 * bpm) / 240)));

/** the code of a music bed: its settings, then a small sequencer that plays them on a 16-step grid */
const bedCode = (spec: BedSpec) => `
const P = ${JSON.stringify(spec)};
const beat = 60 / P.bpm, step = beat / 4, bar = beat * 4, bars = Math.round(kit.duration / bar);
const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);
const degree = (n) => P.root + P.scale[((n % P.scale.length) + P.scale.length) % P.scale.length] + 12 * Math.floor(n / P.scale.length);
const G = P.gains ?? {}, master = ctx.createGain(); master.gain.value = 0.8; master.connect(ctx.destination);
const tone = (midi, t, len, type, gain, cut) => {
  const o = ctx.createOscillator(); o.type = type; o.frequency.value = hz(midi);
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.03, len / 4)); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(f).connect(g).connect(master); o.start(t); o.stop(t + len + 0.05);
};
const hit = (t, kind) => {
  const g = ctx.createGain(); g.connect(master); const dg = (G.drums ?? 0.6);
  if (kind === 'kick') { const o = ctx.createOscillator(); kit.env(o.frequency, [[t, 140], [t + 0.12, 45]], 'exp'); kit.env(g.gain, [[t, dg], [t + 0.3, 0.0001]], 'exp'); o.connect(g); o.start(t); o.stop(t + 0.32); }
  else { const n = kit.noise('white', kind === 'hat' ? 0.05 : 0.18), f = ctx.createBiquadFilter(); f.type = kind === 'hat' ? 'highpass' : 'bandpass'; f.frequency.value = kind === 'hat' ? 7000 : 1800;
    kit.env(g.gain, [[t, dg * (kind === 'hat' ? 0.25 : 0.5)], [t + (kind === 'hat' ? 0.04 : 0.16), 0.0001]], 'exp'); n.connect(f).connect(g); n.start(t); }
};
const on = (pattern, i) => !!pattern && pattern[i % pattern.length] === 'x';
for (let b = 0; b < bars; b++) {
  const t0 = b * bar, chord = P.chords[b % P.chords.length];
  // the chord, held for the bar
  for (const k of [0, 2, 4]) tone(degree(chord + k) , t0, bar * 0.98, P.pad, (G.pad ?? 0.12), P.padCut);
  for (let i = 0; i < 16; i++) {
    const t = t0 + i * step;
    if (on(P.bass, i)) tone(degree(chord) - 24, t, step * 1.8, 'triangle', G.bass ?? 0.35, 600);
    if (on(P.arp, i)) tone(degree(chord + [0, 2, 4, 7][(i / 2 | 0) % 4]) + 12, t, step * 1.5, 'square', G.arp ?? 0.06, 2500);
    if (on(P.kick, i)) hit(t, 'kick');
    if (on(P.snare, i)) hit(t, 'snare');
    if (on(P.hat, i)) hit(t, 'hat');
  }
}`;

const MAJOR = [0, 2, 4, 5, 7, 9, 11], MINOR = [0, 2, 3, 5, 7, 8, 10], DORIAN = [0, 2, 3, 5, 7, 9, 10], PENTA = [0, 2, 4, 7, 9];
const bed = (id: string, title: string, tags: string[], spec: BedSpec): SoundEntry => {
  const duration = +((barsOf(spec.bpm) * 240) / spec.bpm).toFixed(3);
  return preset(`bed-${id}`, title, 'music', ['music', 'bed', 'loop', ...tags], duration, 0, bedCode(spec));
};
const FOUR = 'x...x...x...x...', BACK = '....x.......x...', EIGHTS = 'x.x.x.x.x.x.x.x.', OFF = '..x...x...x...x.';

const BEDS: SoundEntry[] = [
  bed('corporate', 'Upbeat corporate', ['corporate', 'positive', 'business', 'bright'], { bpm: 118, root: 60, scale: MAJOR, chords: [0, 4, 5, 3], pad: 'triangle', padCut: 2200, bass: 'x..x..x.x..x..x.', arp: EIGHTS, kick: FOUR, snare: BACK, hat: OFF }),
  bed('lofi', 'Lo-fi', ['lofi', 'chill', 'study', 'relaxed', 'warm'], { bpm: 78, root: 57, scale: DORIAN, chords: [0, 3, 1, 4], pad: 'sine', padCut: 1200, bass: 'x.......x..x....', kick: 'x......x..x.....', snare: BACK, hat: EIGHTS, gains: { drums: 0.45 } }),
  bed('ambient', 'Ambient pad', ['ambient', 'calm', 'meditation', 'slow', 'soft'], { bpm: 60, root: 52, scale: MAJOR, chords: [0, 5, 3, 4], pad: 'sine', padCut: 900, gains: { pad: 0.18 } }),
  bed('tech', 'Tech pulse', ['tech', 'digital', 'startup', 'modern', 'product'], { bpm: 124, root: 57, scale: MINOR, chords: [0, 5, 2, 6], pad: 'sawtooth', padCut: 1400, bass: EIGHTS, arp: 'xxxxxxxxxxxxxxxx', kick: FOUR, hat: OFF, gains: { arp: 0.04 } }),
  bed('cinematic', 'Cinematic build', ['cinematic', 'epic', 'trailer', 'dramatic'], { bpm: 90, root: 50, scale: MINOR, chords: [0, 5, 3, 4], pad: 'sawtooth', padCut: 1600, bass: 'x...............', kick: 'x.......x.......', snare: '............x...', gains: { pad: 0.14, drums: 0.8 } }),
  bed('happy', 'Happy ukulele-like', ['happy', 'kids', 'playful', 'light', 'sunny'], { bpm: 112, root: 65, scale: MAJOR, chords: [0, 3, 4, 0], pad: 'triangle', padCut: 3000, arp: 'x.xx.xx.x.xx.xx.', bass: 'x...x...x...x...', hat: OFF, gains: { arp: 0.08 } }),
  bed('suspense', 'Suspense', ['suspense', 'tension', 'mystery', 'dark', 'thriller'], { bpm: 70, root: 45, scale: MINOR, chords: [0, 1, 0, 6], pad: 'sawtooth', padCut: 700, bass: 'x.....x.........', hat: 'x...............', gains: { pad: 0.16 } }),
  bed('news', 'News theme', ['news', 'serious', 'information', 'report'], { bpm: 100, root: 55, scale: MINOR, chords: [0, 5, 6, 4], pad: 'square', padCut: 1500, bass: 'x.x.....x.x.....', arp: 'x...x...x...x...', kick: FOUR, snare: BACK, gains: { pad: 0.08 } }),
  bed('synthwave', 'Synthwave', ['synthwave', 'retro', '80s', 'night', 'drive'], { bpm: 100, root: 52, scale: MINOR, chords: [0, 5, 2, 6], pad: 'sawtooth', padCut: 2000, bass: EIGHTS, arp: 'x.x.x.x.x.x.x.x.', kick: FOUR, snare: BACK, gains: { bass: 0.3 } }),
  bed('hiphop', 'Hip-hop beat', ['hiphop', 'urban', 'beat', 'groove', 'street'], { bpm: 88, root: 53, scale: MINOR, chords: [0, 3], pad: 'triangle', padCut: 1000, bass: 'x......x..x.....', kick: 'x......x..x.....', snare: BACK, hat: 'x.xxx.x.x.xxx.x.', gains: { drums: 0.7 } }),
  bed('house', 'House groove', ['house', 'dance', 'club', 'energy', 'party'], { bpm: 124, root: 57, scale: DORIAN, chords: [0, 3], pad: 'square', padCut: 1800, bass: OFF, kick: FOUR, snare: BACK, hat: OFF, gains: { pad: 0.07 } }),
  bed('acoustic', 'Acoustic warmth', ['acoustic', 'warm', 'folk', 'gentle', 'story'], { bpm: 96, root: 55, scale: MAJOR, chords: [0, 4, 5, 3], pad: 'triangle', padCut: 1800, arp: 'x..x..x.x..x..x.', bass: 'x.......x.......', gains: { arp: 0.07 } }),
  bed('inspiring', 'Inspiring piano-like', ['inspiring', 'hope', 'emotional', 'uplifting'], { bpm: 84, root: 60, scale: MAJOR, chords: [5, 3, 0, 4], pad: 'sine', padCut: 2500, arp: EIGHTS, bass: 'x.......x.......', gains: { arp: 0.05, pad: 0.14 } }),
  bed('minimal', 'Minimal tick', ['minimal', 'clean', 'tutorial', 'explainer', 'light'], { bpm: 110, root: 62, scale: PENTA, chords: [0, 3], pad: 'sine', padCut: 1500, arp: 'x...x...x...x...', hat: EIGHTS, gains: { drums: 0.35, arp: 0.05 } }),
  bed('dark-tech', 'Dark techno', ['techno', 'dark', 'club', 'hypnotic', 'industrial'], { bpm: 128, root: 45, scale: MINOR, chords: [0], pad: 'sawtooth', padCut: 500, bass: OFF, kick: FOUR, hat: 'xxxxxxxxxxxxxxxx', gains: { pad: 0.08, drums: 0.7 } }),
  bed('funk', 'Funk', ['funk', 'groove', 'fun', 'bass'], { bpm: 105, root: 52, scale: DORIAN, chords: [0, 3], pad: 'square', padCut: 1300, bass: 'x..x.xx...x.x.x.', kick: 'x..x....x.x.....', snare: BACK, hat: EIGHTS, gains: { pad: 0.06, bass: 0.4 } }),
  bed('dreamy', 'Dreamy', ['dream', 'soft', 'float', 'romantic', 'gentle'], { bpm: 72, root: 64, scale: MAJOR, chords: [0, 5, 3, 1], pad: 'sine', padCut: 1600, arp: 'x...x...x...x...', gains: { pad: 0.16, arp: 0.05 } }),
  bed('sport', 'Sport drive', ['sport', 'action', 'energy', 'fast', 'motivation'], { bpm: 140, root: 52, scale: MINOR, chords: [0, 5, 6, 4], pad: 'sawtooth', padCut: 2500, bass: EIGHTS, kick: FOUR, snare: BACK, hat: 'xxxxxxxxxxxxxxxx', gains: { drums: 0.75 } }),
  bed('jazzy', 'Jazzy lounge', ['jazz', 'lounge', 'elegant', 'evening', 'smooth'], { bpm: 92, root: 53, scale: DORIAN, chords: [1, 4, 0, 5], pad: 'triangle', padCut: 1400, bass: 'x...x...x...x...', hat: 'x..xx..xx..xx..x', gains: { drums: 0.4 } }),
  bed('world', 'Pentatonic travel', ['world', 'travel', 'journey', 'bright', 'adventure'], { bpm: 98, root: 62, scale: PENTA, chords: [0, 2, 3, 1], pad: 'triangle', padCut: 2000, arp: 'x.x.xx.x.x.xx.x.', bass: 'x.....x...x.....', kick: 'x.......x.......', hat: OFF, gains: { arp: 0.06 } }),
];

/** the ambiences and the music beds, apart from the short sounds (plan F13.3) */
export const BED_PRESETS: SoundEntry[] = [...AMBIENCES, ...BEDS];

/** every sound written as code: the short ones, then the ambiences and the music beds */
export const SOUND_PRESETS: SoundEntry[] = [...SHORT_PRESETS, ...BED_PRESETS];
