// The repairs of a recorded voice (plan M8), run on its file once, before
// the noise is taken out: a mains hum and its harmonics notched out, the
// clicks and the clipped peaks drawn again from the samples around them,
// the room's late reverberation and the rumble of the wind lowered, and the
// breaths between the sentences brought down. Each is a pure function of
// the samples.

const TAU = 2 * Math.PI;

/** the energy of one frequency over the samples (Goertzel) */
function tone(x: Float32Array, rate: number, f: number): number {
  const w = (TAU * f) / rate, c = 2 * Math.cos(w);
  let s1 = 0, s2 = 0;
  for (let i = 0; i < x.length; i++) { const s = x[i] + c * s1 - s2; s2 = s1; s1 = s; }
  return (s1 * s1 + s2 * s2 - c * s1 * s2) / x.length;
}

/**
 * The mains hum in a recording: 50 or 60 Hz when its fundamental and first
 * harmonics stand clearly (6 dB) over the frequencies around them, null otherwise.
 */
export function humFrequency(x: Float32Array, rate: number): 50 | 60 | null {
  const part = x.subarray(0, Math.min(x.length, rate * 20));
  const score = (f0: number) => {
    let on = 0, off = 0;
    for (const h of [1, 2, 3]) { on += tone(part, rate, f0 * h); off += (tone(part, rate, f0 * h - 4) + tone(part, rate, f0 * h + 4)) / 2; }
    return 10 * Math.log10((on + 1e-20) / (off + 1e-20));
  };
  const a = score(50), b = score(60);
  if (Math.max(a, b) < 6) return null;
  return a >= b ? 50 : 60;
}

/** a biquad run over the samples in place */
function biquadRun(x: Float32Array, [b0, b1, b2, a0, a1, a2]: number[]) {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i], y = (b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y;
  }
}
const notch = (f: number, rate: number, q: number) => { const w = (TAU * f) / rate, cs = Math.cos(w), al = Math.sin(w) / (2 * q); return [1, -2 * cs, 1, 1 + al, -2 * cs, 1 - al]; };
const pass = (type: 'low' | 'high', f: number, rate: number, q = Math.SQRT1_2) => {
  const w = (TAU * f) / rate, cs = Math.cos(w), al = Math.sin(w) / (2 * q);
  return type === 'low' ? [(1 - cs) / 2, 1 - cs, (1 - cs) / 2, 1 + al, -2 * cs, 1 - al] : [(1 + cs) / 2, -(1 + cs), (1 + cs) / 2, 1 + al, -2 * cs, 1 - al];
};

/** the hum taken out: narrow notches on its fundamental and seven harmonics, run forwards then backwards (no phase shift) */
export function removeHum(x: Float32Array, rate: number, f0: number, q = 35): Float32Array {
  const y = x.slice();
  // the fundamental and seven harmonics (a hum's energy lies there; higher, a notch would cut into the voice)
  for (let h = 1; h <= 8 && h * f0 < rate / 2 - 50; h++) {
    const c = notch(h * f0, rate, q);
    biquadRun(y, c); y.reverse(); biquadRun(y, c); y.reverse();
  }
  return y;
}

/** a cubic between two known samples and their slopes, over the n samples between them */
function bridge(y: Float32Array, i0: number, i1: number, s0: number, s1: number) {
  const a = y[i0 - 1], b = y[i1 + 1], n = i1 - i0 + 2;
  for (let i = i0; i <= i1; i++) {
    const u = (i - (i0 - 1)) / n, u2 = u * u, u3 = u2 * u;
    y[i] = (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * s0 * n + (-2 * u3 + 3 * u2) * b + (u3 - u2) * s1 * n;
  }
}

/**
 * Clipped peaks drawn again (plan M8): runs of samples stuck at the
 * recording's top are replaced by a cubic through the slopes on each side,
 * which rises past the top as the wave did; the whole is then scaled so its
 * peak stays under full scale. Returns the samples and the runs repaired.
 */
export function declip(x: Float32Array): { samples: Float32Array; runs: number } {
  let top = 0;
  for (const v of x) top = Math.max(top, Math.abs(v));
  const y = x.slice();
  if (top < 0.3) return { samples: y, runs: 0 };
  const at = top * 0.995;
  let runs = 0;
  for (let i = 2; i < y.length - 3; i++) {
    if (Math.abs(x[i]) < at || Math.abs(x[i + 1]) < at || Math.sign(x[i]) !== Math.sign(x[i + 1])) continue;
    let j = i;
    while (j + 1 < y.length - 2 && Math.abs(x[j + 1]) >= at && Math.sign(x[j + 1]) === Math.sign(x[i])) j++;
    bridge(y, i, j, x[i - 1] - x[i - 2], x[j + 2] - x[j + 1]);
    runs++;
    i = j;
  }
  let peak = 0;
  for (const v of y) peak = Math.max(peak, Math.abs(v));
  if (peak > 0.99) { const k = 0.99 / peak; for (let i = 0; i < y.length; i++) y[i] *= k; }
  return { samples: y, runs };
}

/** the coefficients of a linear predictor of order p fitted to the samples (autocorrelation, Levinson) */
function predictor(ctx: Float32Array, p: number): Float64Array {
  const r = new Float64Array(p + 1);
  for (let k = 0; k <= p; k++) { let s = 0; for (let i = k; i < ctx.length; i++) s += ctx[i] * ctx[i - k]; r[k] = s; }
  r[0] *= 1.0001;
  const a = new Float64Array(p + 1), tmp = new Float64Array(p + 1);
  a[0] = 1;
  let err = r[0];
  for (let i = 1; i <= p && err > 1e-12; i++) {
    let acc = r[i];
    for (let j = 1; j < i; j++) acc += a[j] * r[i - j];
    const k = -acc / err;
    tmp.set(a);
    for (let j = 1; j < i; j++) a[j] = tmp[j] + k * tmp[i - j];
    a[i] = k;
    err *= 1 - k * k;
  }
  return a;
}

/**
 * A gap [i0, i1] drawn again from the sound around it (plan M8): a linear
 * predictor fitted on 20 ms each side runs forward from the left and backward
 * from the right, the two crossed over the gap, so a tone passes through it.
 */
function fillGap(y: Float32Array, i0: number, i1: number, rate: number) {
  const ctxLen = Math.round(rate * 0.02), p = 24;
  const a0 = Math.max(0, i0 - ctxLen), b1 = Math.min(y.length, i1 + 1 + ctxLen);
  if (i0 - a0 <= p || b1 - (i1 + 1) <= p) { bridge(y, i0, i1, y[i0 - 1] - y[i0 - 2], y[i1 + 2] - y[i1 + 1]); return; }
  const left = y.slice(a0, i0), right = y.slice(i1 + 1, b1);
  const both = new Float32Array(left.length + right.length);
  both.set(left); both.set(right, left.length);
  const a = predictor(both, p), n = i1 - i0 + 1;
  const fwd = Float64Array.from(left), back = Float64Array.from(right).reverse();
  const f = new Float64Array(n), b = new Float64Array(n);
  const hist = Array.from(fwd.subarray(fwd.length - p));
  for (let i = 0; i < n; i++) { let v = 0; for (let j = 1; j <= p; j++) v -= a[j] * hist[hist.length - j]; f[i] = v; hist.push(v); }
  const histB = Array.from(back.subarray(back.length - p));
  for (let i = 0; i < n; i++) { let v = 0; for (let j = 1; j <= p; j++) v -= a[j] * histB[histB.length - j]; b[n - 1 - i] = v; histB.push(v); }
  for (let i = 0; i < n; i++) { const w = (i + 1) / (n + 1); y[i0 + i] = f[i] * (1 - w) + b[i] * w; }
}

/**
 * Clicks and pops taken out (plan M8): a sample far from the line through
 * its neighbours, against how far they usually are (12 times the median), is
 * a click; it and two samples on each side are drawn again from the sound
 * around them (up to 2 ms; a longer burst is a sound, left alone). Returns the samples and
 * the clicks repaired.
 */
export function declick(x: Float32Array, rate: number): { samples: Float32Array; clicks: number } {
  const y = x.slice(), n = x.length, d = new Float32Array(n);
  for (let i = 1; i < n - 1; i++) d[i] = Math.abs(x[i] - (x[i - 1] + x[i + 1]) / 2);
  // the usual departure, read in blocks of 50 ms so a loud passage does not hide a click in a quiet one
  const block = Math.max(64, Math.round(rate * 0.05)), limit = new Float32Array(n);
  for (let b = 0; b < n; b += block) {
    const part = Array.from(d.subarray(b, Math.min(n, b + block))).sort((p, q) => p - q);
    const med = part[Math.floor(part.length / 2)] ?? 0;
    limit.fill(Math.max(1e-4, med * 12), b, Math.min(n, b + block));
  }
  const longest = Math.round(rate * 0.002);
  let clicks = 0;
  for (let i = 3; i < n - 4; i++) {
    if (d[i] <= limit[i]) continue;
    let j = i;
    while (j + 1 < n - 4 && d[j + 1] > limit[j + 1]) j++;
    const i0 = Math.max(3, i - 2), i1 = Math.min(n - 4, j + 2);
    if (i1 - i0 <= longest) { fillGap(y, i0, i1, rate); clicks++; }
    i = j + 2;
  }
  return { samples: y, clicks };
}

/** a real FFT of a frame, in place (re, im), radix 2 */
function fftInPlace(re: Float64Array, im: Float64Array, inverse = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inverse ? 1 : -1) * TAU) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, ai = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k + len / 2] = re[i + k] - ar; im[i + k + len / 2] = im[i + k] - ai;
        re[i + k] += ar; im[i + k] += ai;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

/**
 * The room's late reverberation lowered (plan M8): in each band, the energy
 * a room of `rt60` seconds would still hold from 50 ms before is taken off
 * the frame (spectral subtraction, a gain floor of -18 dB so the voice keeps
 * its body). `amount` 0 to 1 scales how much.
 */
export function reduceReverb(x: Float32Array, rate: number, amount: number, rt60 = 0.6): Float32Array {
  const N = 1024, hop = 256, win = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((TAU * i) / N));
  const frames = Math.ceil(x.length / hop) + 1, bins = N / 2 + 1;
  const power: Float64Array[] = [], spec: [Float64Array, Float64Array][] = [];
  for (let f = 0; f < frames; f++) {
    const re = new Float64Array(N), im = new Float64Array(N), at = f * hop - N / 2;
    for (let i = 0; i < N; i++) { const k = at + i; re[i] = k >= 0 && k < x.length ? x[k] * win[i] : 0; }
    fftInPlace(re, im);
    spec.push([re, im]);
    power.push(Float64Array.from({ length: bins }, (_, b) => re[b] * re[b] + im[b] * im[b]));
  }
  const delay = Math.max(1, Math.round((0.05 * rate) / hop)), decay = Math.pow(10, (-6 * (delay * hop)) / (rt60 * rate)), floor = Math.pow(10, -18 / 20);
  const out = new Float64Array(x.length + N), norm = new Float64Array(x.length + N);
  for (let f = 0; f < frames; f++) {
    const [re, im] = spec[f];
    for (let b = 0; b < bins; b++) {
      const late = f >= delay ? decay * power[f - delay][b] * Math.min(1, amount) : 0, p = power[f][b];
      const g = p > 0 ? Math.max(floor, Math.sqrt(Math.max(0, 1 - late / p))) : 1;
      re[b] *= g; im[b] *= g;
      if (b > 0 && b < N / 2) { re[N - b] = re[b]; im[N - b] = -im[b]; }
    }
    fftInPlace(re, im, true);
    const at = f * hop - N / 2;
    for (let i = 0; i < N; i++) { const k = at + i; if (k >= 0 && k < out.length) { out[k] += re[i] * win[i]; norm[k] += win[i] * win[i]; } }
  }
  return Float32Array.from({ length: x.length }, (_, i) => (norm[i] > 1e-6 ? out[i] / norm[i] : 0));
}

/**
 * The wind's rumble lowered (plan M8): everything under 80 Hz taken out,
 * and the band under 300 Hz brought down, 20 ms at a time, while it is far
 * louder than the voice above it (a gust), as low as -20 dB.
 */
export function reduceWind(x: Float32Array, rate: number): Float32Array {
  const y = x.slice();
  for (let k = 0; k < 2; k++) biquadRun(y, pass('high', 80, rate));
  const low = y.slice();
  for (let k = 0; k < 2; k++) biquadRun(low, pass('low', 300, rate));
  const frame = Math.round(rate * 0.02);
  let g = 1;
  for (let i = 0; i < y.length; i += frame) {
    let el = 0, eh = 0;
    const end = Math.min(y.length, i + frame);
    for (let j = i; j < end; j++) { el += low[j] * low[j]; const h = y[j] - low[j]; eh += h * h; }
    const want = el > 4 * eh ? Math.max(0.1, Math.sqrt((4 * eh) / el)) : 1;
    for (let j = i; j < end; j++) {
      g += (want - g) * 0.01;
      y[j] = low[j] * g + (y[j] - low[j]);
    }
  }
  return y;
}

/** the parts outside the speech brought down by `dB` (the breaths, the room between the sentences), over 15 ms ramps */
export function lowerBetween(x: Float32Array, rate: number, speech: readonly { from: number; to: number }[], dB: number): Float32Array {
  const y = x.slice(), g = Math.pow(10, -Math.abs(dB) / 20), ramp = Math.round(rate * 0.015);
  const gain = new Float32Array(x.length).fill(g);
  for (const s of speech) {
    const a = Math.max(0, Math.floor(s.from * rate)), b = Math.min(x.length, Math.ceil(s.to * rate));
    for (let i = Math.max(0, a - ramp); i < Math.min(x.length, b + ramp); i++) {
      const k = i < a ? (i - (a - ramp)) / ramp : i >= b ? 1 - (i - b) / ramp : 1;
      gain[i] = Math.max(gain[i], g + (1 - g) * Math.min(1, Math.max(0, k)));
    }
  }
  for (let i = 0; i < y.length; i++) y[i] *= gain[i];
  return y;
}
