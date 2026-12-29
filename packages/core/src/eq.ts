// The graphic equaliser of a sound (plan M3): six bands — a high-pass, a low
// shelf, two bells, a high shelf, a low-pass — kept in a layer's `eq` prop,
// their response computed as Web Audio's biquads compute it (the curve the
// panel draws is the sound the mixer makes), and a few presets.

/** what a band does: removes under or over its frequency, lifts or lowers a shelf or a bell */
export const EQ_BAND_TYPES = ['highpass', 'lowshelf', 'bell', 'highshelf', 'lowpass'] as const;
export type EqBandType = (typeof EQ_BAND_TYPES)[number];

export interface EqBand {
  type: EqBandType;
  /** Hz */
  frequency: number;
  /** dB (shelves and bells) */
  gain: number;
  /** how narrow a bell is, or how sharp a pass filter's corner (0.707: none) */
  q: number;
  /** off, the band changes nothing */
  on: boolean;
}

export const EQ_MIN_FREQ = 20, EQ_MAX_FREQ = 20000, EQ_MIN_GAIN = -24, EQ_MAX_GAIN = 12;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** the six bands, flat: the pass filters off, the rest at 0 dB */
export function flatBands(): EqBand[] {
  return [
    { type: 'highpass', frequency: 40, gain: 0, q: 0.707, on: false },
    { type: 'lowshelf', frequency: 120, gain: 0, q: 0.707, on: true },
    { type: 'bell', frequency: 400, gain: 0, q: 1, on: true },
    { type: 'bell', frequency: 2500, gain: 0, q: 1, on: true },
    { type: 'highshelf', frequency: 8000, gain: 0, q: 0.707, on: true },
    { type: 'lowpass', frequency: 18000, gain: 0, q: 0.707, on: false },
  ];
}

/** one band read from a document, or null when it is not one */
function bandOf(v: unknown): EqBand | null {
  if (!v || typeof v !== 'object') return null;
  const b = v as Record<string, unknown>;
  if (!EQ_BAND_TYPES.includes(b.type as EqBandType)) return null;
  const n = (x: unknown, d: number) => (typeof x === 'number' && Number.isFinite(x) ? x : d);
  return {
    type: b.type as EqBandType,
    frequency: clamp(n(b.frequency, 1000), EQ_MIN_FREQ, EQ_MAX_FREQ),
    gain: clamp(n(b.gain, 0), EQ_MIN_GAIN, EQ_MAX_GAIN),
    q: clamp(n(b.q, b.type === 'bell' ? 1 : 0.707), 0.1, 18),
    on: b.on !== false,
  };
}

/**
 * A layer's bands: its `eq`, with what the three former sliders (eqLow,
 * eqMid, eqHigh) still add folded into the shelves and the first bell; the
 * former sliders alone as bands when it has no `eq` yet.
 */
export function bandsOf(props: Record<string, unknown> | undefined, read: (v: unknown) => unknown = (v) => v): EqBand[] {
  const own = read(props?.eq);
  const bands = Array.isArray(own) ? own.map(bandOf).filter((b): b is EqBand => !!b) : flatBands();
  const n = (k: string, d: number) => { const v = read(props?.[k]); return typeof v === 'number' && Number.isFinite(v) ? v : d; };
  const low = n('eqLow', 0), mid = n('eqMid', 0), high = n('eqHigh', 0);
  const fold = (type: EqBandType, dB: number, frequency?: number) => {
    if (!dB) return;
    const b = bands.find((x) => x.type === type);
    if (!b) return;
    b.gain = clamp(b.gain + dB, EQ_MIN_GAIN, EQ_MAX_GAIN);
    b.on = true;
    if (frequency !== undefined && !Array.isArray(own)) { b.frequency = frequency; b.q = 0.9; }
  };
  fold('lowshelf', low);
  fold('bell', mid, clamp(n('eqMidFreq', 1000), 200, 8000));
  fold('highshelf', high);
  return bands;
}

/** the bands that change the sound: on, and lifting or lowering it (a pass filter always does) */
export const activeBands = (bands: readonly EqBand[]): EqBand[] => bands.filter((b) => b.on && (b.type === 'highpass' || b.type === 'lowpass' || Math.abs(b.gain) > 0.01));

/** a band's biquad coefficients [b0, b1, b2, a0, a1, a2], as the Web Audio specification writes them */
export function biquad(b: EqBand, sampleRate = 48000): [number, number, number, number, number, number] {
  const w0 = (2 * Math.PI * Math.min(b.frequency, sampleRate / 2 - 1)) / sampleRate, cos = Math.cos(w0), sin = Math.sin(w0);
  const A = Math.pow(10, b.gain / 40);
  switch (b.type) {
    case 'lowpass': case 'highpass': {
      const alpha = sin / (2 * b.q);
      const s = b.type === 'lowpass' ? 1 - cos : 1 + cos, sign = b.type === 'lowpass' ? 1 : -1;
      return [s / 2, sign * s, s / 2, 1 + alpha, -2 * cos, 1 - alpha];
    }
    case 'bell': {
      const alpha = sin / (2 * b.q);
      return [1 + alpha * A, -2 * cos, 1 - alpha * A, 1 + alpha / A, -2 * cos, 1 - alpha / A];
    }
    case 'lowshelf': case 'highshelf': {
      // Web Audio's shelves have a fixed slope (S = 1)
      const alpha = (sin / 2) * Math.SQRT2, k = 2 * Math.sqrt(A) * alpha, sg = b.type === 'lowshelf' ? 1 : -1;
      return [
        A * ((A + 1) - sg * (A - 1) * cos + k), sg * 2 * A * ((A - 1) - sg * (A + 1) * cos), A * ((A + 1) - sg * (A - 1) * cos - k),
        (A + 1) + sg * (A - 1) * cos + k, -sg * 2 * ((A - 1) + sg * (A + 1) * cos), (A + 1) + sg * (A - 1) * cos - k,
      ];
    }
  }
}

/** how much a band lifts (dB above 0) or lowers the sound at a frequency */
export function bandResponseDb(b: EqBand, frequency: number, sampleRate = 48000): number {
  if (!b.on) return 0;
  const [b0, b1, b2, a0, a1, a2] = biquad(b, sampleRate), w = (2 * Math.PI * frequency) / sampleRate;
  const c1 = Math.cos(w), s1 = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
  const nr = b0 + b1 * c1 + b2 * c2, ni = -(b1 * s1 + b2 * s2), dr = a0 + a1 * c1 + a2 * c2, di = -(a1 * s1 + a2 * s2);
  return 10 * Math.log10(Math.max(1e-24, (nr * nr + ni * ni) / (dr * dr + di * di)));
}

/** the whole curve: the bands' responses added, in dB */
export const eqResponseDb = (bands: readonly EqBand[], frequency: number, sampleRate = 48000): number =>
  bands.reduce((s, b) => s + bandResponseDb(b, frequency, sampleRate), 0);

/**
 * What a band alone sounds like (to hear what it acts on): the range around
 * a bell or a shelf, and what a pass filter removes.
 */
export function listenBands(b: EqBand): EqBand[] {
  const pass = (type: 'highpass' | 'lowpass', frequency: number): EqBand => ({ type, frequency: clamp(frequency, EQ_MIN_FREQ, EQ_MAX_FREQ), gain: 0, q: 0.707, on: true });
  switch (b.type) {
    case 'highpass': return [pass('lowpass', b.frequency), pass('lowpass', b.frequency)];
    case 'lowpass': return [pass('highpass', b.frequency), pass('highpass', b.frequency)];
    case 'lowshelf': return [pass('lowpass', b.frequency * 1.4), pass('lowpass', b.frequency * 1.4)];
    case 'highshelf': return [pass('highpass', b.frequency / 1.4), pass('highpass', b.frequency / 1.4)];
    case 'bell': {
      // the bell's width, a little wider so its middle passes at full level
      const half = 1.5 * Math.pow(2, 1 / (2 * Math.max(0.3, b.q)));
      return [pass('highpass', b.frequency / half), pass('highpass', b.frequency / half), pass('lowpass', b.frequency * half), pass('lowpass', b.frequency * half)];
    }
  }
}

/** the presets of the panel, each a change of the flat bands */
export const EQ_PRESETS = ['clearVoice', 'warmVoice', 'noRumble', 'roomForVoice'] as const;
export type EqPreset = (typeof EQ_PRESETS)[number];
export function presetBands(p: EqPreset): EqBand[] {
  const [hp, ls, b1, b2, hs, lp] = flatBands();
  switch (p) {
    // under 90 Hz out, the mud around 300 Hz lowered, the presence of the words and the air lifted
    case 'clearVoice': return [{ ...hp, frequency: 90, on: true }, { ...ls, frequency: 200, gain: -2 }, { ...b1, frequency: 300, gain: -3, q: 1.2 }, { ...b2, frequency: 3500, gain: 3, q: 1 }, { ...hs, frequency: 10000, gain: 2 }, lp];
    // the chest lifted, the edges softened
    case 'warmVoice': return [{ ...hp, frequency: 70, on: true }, { ...ls, frequency: 180, gain: 3 }, b1, { ...b2, frequency: 3000, gain: -1.5, q: 1 }, { ...hs, frequency: 9000, gain: -2 }, lp];
    // the rumble of a room, a handling noise or the wind taken out
    case 'noRumble': return [{ ...hp, frequency: 100, on: true }, ls, b1, b2, hs, lp];
    // a music or an ambience dipped where a voice speaks, so the words come through
    case 'roomForVoice': return [{ ...hp, frequency: 40, on: true }, ls, { ...b1, frequency: 300, gain: -1.5, q: 1 }, { ...b2, frequency: 2500, gain: -4, q: 0.8 }, hs, lp];
  }
}

/** frequency ↔ position along a log axis from 20 Hz to 20 kHz (0 to 1) */
export const freqToX = (f: number) => Math.log(clamp(f, EQ_MIN_FREQ, EQ_MAX_FREQ) / EQ_MIN_FREQ) / Math.log(EQ_MAX_FREQ / EQ_MIN_FREQ);
export const xToFreq = (x: number) => EQ_MIN_FREQ * Math.pow(EQ_MAX_FREQ / EQ_MIN_FREQ, clamp(x, 0, 1));
