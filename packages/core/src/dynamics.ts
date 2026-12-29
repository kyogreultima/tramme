// The dynamics of a sound (plan M4): a gate, an expander, a de-esser, a
// compressor that can be mixed in parallel with the dry sound, and a
// limiter, in that order. One function processes the samples; the tests run
// it here and the mixer runs its source in an AudioWorklet, in the live
// preview and in the offline mix of the exports alike, so both sound the same.

export interface GateSettings { on: boolean; threshold: number; range: number; attack: number; release: number }
export interface ExpanderSettings { on: boolean; threshold: number; ratio: number; attack: number; release: number }
export interface DeesserSettings { on: boolean; frequency: number; threshold: number; amount: number }
export interface CompressorSettings { on: boolean; threshold: number; ratio: number; attack: number; release: number; knee: number; makeup: number; mix: number }
export interface LimiterSettings { on: boolean; ceiling: number; release: number }

/** every stage, its levels in dB, its times in milliseconds; `mix` is the compressed sound's share (1: all of it, under 1: parallel compression) */
export interface Dynamics {
  gate: GateSettings;
  expander: ExpanderSettings;
  deesser: DeesserSettings;
  compressor: CompressorSettings;
  limiter: LimiterSettings;
}

/** each stage off, at settings that suit a voice once turned on */
export function defaultDynamics(): Dynamics {
  return {
    gate: { on: false, threshold: -50, range: 40, attack: 1, release: 120 },
    expander: { on: false, threshold: -40, ratio: 2, attack: 2, release: 150 },
    deesser: { on: false, frequency: 6000, threshold: -30, amount: 8 },
    compressor: { on: false, threshold: -18, ratio: 3, attack: 10, release: 150, knee: 6, makeup: 0, mix: 1 },
    limiter: { on: false, ceiling: -1, release: 80 },
  };
}

const clamp = (v: unknown, a: number, b: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d);

/**
 * A layer's dynamics from its `dynamics` prop, each value kept in range;
 * the older Compress amount (0 to 1) as the compressor's settings when the
 * prop does not say otherwise, as the mixer played it.
 */
export function dynamicsOf(value: unknown, compress = 0): Dynamics {
  const d = defaultDynamics(), v = (value && typeof value === 'object' ? value : {}) as Record<string, Record<string, unknown> | undefined>;
  if (compress > 0) Object.assign(d.compressor, { on: true, threshold: -12 - 18 * compress, ratio: 2 + 10 * compress, attack: 4, release: 150, knee: 12 });
  const g = v.gate ?? {}, e = v.expander ?? {}, s = v.deesser ?? {}, c = v.compressor ?? {}, l = v.limiter ?? {};
  const on = (x: Record<string, unknown>, dflt: boolean) => (typeof x.on === 'boolean' ? x.on : dflt);
  return {
    gate: { on: on(g, d.gate.on), threshold: clamp(g.threshold, -90, 0, d.gate.threshold), range: clamp(g.range, 0, 90, d.gate.range), attack: clamp(g.attack, 0.1, 100, d.gate.attack), release: clamp(g.release, 5, 2000, d.gate.release) },
    expander: { on: on(e, d.expander.on), threshold: clamp(e.threshold, -90, 0, d.expander.threshold), ratio: clamp(e.ratio, 1, 8, d.expander.ratio), attack: clamp(e.attack, 0.1, 100, d.expander.attack), release: clamp(e.release, 5, 2000, d.expander.release) },
    deesser: { on: on(s, d.deesser.on), frequency: clamp(s.frequency, 2000, 14000, d.deesser.frequency), threshold: clamp(s.threshold, -60, 0, d.deesser.threshold), amount: clamp(s.amount, 0, 24, d.deesser.amount) },
    compressor: { on: on(c, d.compressor.on), threshold: clamp(c.threshold, -60, 0, d.compressor.threshold), ratio: clamp(c.ratio, 1, 20, d.compressor.ratio), attack: clamp(c.attack, 0.1, 200, d.compressor.attack), release: clamp(c.release, 5, 2000, d.compressor.release), knee: clamp(c.knee, 0, 24, d.compressor.knee), makeup: clamp(c.makeup, -12, 24, d.compressor.makeup), mix: clamp(c.mix, 0, 1, d.compressor.mix) },
    limiter: { on: on(l, d.limiter.on), ceiling: clamp(l.ceiling, -24, 0, d.limiter.ceiling), release: clamp(l.release, 5, 1000, d.limiter.release) },
  };
}

/** whether any stage is on */
export const dynamicsActive = (d: Dynamics): boolean => d.gate.on || d.expander.on || d.deesser.on || d.compressor.on || d.limiter.on;

/**
 * The level out for a steady level in (dB), the gate, the expander and the
 * compressor taken as their static curves (what the panel draws).
 */
export function staticCurveDb(d: Dynamics, inDb: number): number {
  let g = 0;
  if (d.gate.on && inDb < d.gate.threshold) g -= d.gate.range;
  if (d.expander.on && inDb < d.expander.threshold) g += Math.max(-60, (inDb - d.expander.threshold) * (d.expander.ratio - 1));
  if (d.compressor.on) {
    const c = d.compressor, over = inDb - c.threshold, slope = 1 / c.ratio - 1;
    const red = 2 * over < -c.knee ? 0 : c.knee > 0 && 2 * Math.abs(over) <= c.knee ? (slope * (over + c.knee / 2) ** 2) / (2 * c.knee) : slope * over;
    // parallel: the compressed and the dry sound added at their shares (amplitudes)
    const wet = Math.pow(10, (red + c.makeup) / 20);
    g += 20 * Math.log10(Math.max(1e-6, c.mix * wet + (1 - c.mix)));
  }
  let out = inDb + g;
  if (d.limiter.on) out = Math.min(out, d.limiter.ceiling);
  return out;
}

/**
 * The processor: processes blocks of channels in place of the AudioWorklet's
 * output, keeping its state between blocks; returns how far (dB, 0 or
 * under) the stages brought the sound down in the block, makeup aside. It
 * reads nothing outside itself, so its source runs in the worklet.
 */
export function createDynamics(sampleRate: number, settings: Dynamics) {
  const s = settings;
  const coef = (ms: number) => Math.exp(-1 / Math.max(1, (ms / 1000) * sampleRate));
  const dbOf = (x: number) => 20 * Math.log10(x + 1e-12);
  const lin = (db: number) => Math.pow(10, db / 20);
  // gains (dB) as they move, each stage its own
  let gateG = 0, expG = 0, essG = 0, compG = 0, limG = 1;
  // the level the stages read: the peaks, held and let go over 50 ms (a sine reads as its peak)
  let held = 0, heldSide = 0;
  const letGo = coef(50);
  // the de-esser's high-pass on its side chain, per channel (a biquad, RBJ): what it listens to
  const w0 = (2 * Math.PI * s.deesser.frequency) / sampleRate, cs = Math.cos(w0), alpha = Math.sin(w0) / (2 * 0.707), a0 = 1 + alpha;
  const hb = [(1 + cs) / 2 / a0, -(1 + cs) / a0, (1 + cs) / 2 / a0], ha = [(-2 * cs) / a0, (1 - alpha) / a0];
  const hp: { x1: number; x2: number; y1: number; y2: number }[] = [];
  const hpOf = (c: number, x: number) => {
    const st = hp[c] || (hp[c] = { x1: 0, x2: 0, y1: 0, y2: 0 });
    const y = hb[0] * x + hb[1] * st.x1 + hb[2] * st.x2 - ha[0] * st.y1 - ha[1] * st.y2;
    st.x2 = st.x1; st.x1 = x; st.y2 = st.y1; st.y1 = y;
    return y;
  };
  // the limiter looks 1.5 ms ahead: the sound waits that long, the gain comes down before a peak arrives
  const look = Math.max(1, Math.round(0.0015 * sampleRate));
  const delay: Float32Array[] = [];
  let at = 0;
  const peaks = new Float32Array(look);
  const gc = { gateA: coef(s.gate.attack), gateR: coef(s.gate.release), expA: coef(s.expander.attack), expR: coef(s.expander.release), essA: coef(1), essR: coef(60), compA: coef(s.compressor.attack), compR: coef(s.compressor.release), limR: coef(s.limiter.release) };
  const ceiling = lin(s.limiter.ceiling), makeup = lin(s.compressor.makeup);
  return {
    process(channels: Float32Array[]): number {
      const n = channels[0] ? channels[0].length : 0, k = channels.length;
      let most = 0;
      for (let i = 0; i < n; i++) {
        let peak = 0;
        for (let c = 0; c < k; c++) peak = Math.max(peak, Math.abs(channels[c][i]));
        held = peak > held ? peak : held * letGo;
        const level = dbOf(held);
        let down = 0;
        if (s.gate.on) {
          const target = level < s.gate.threshold ? -s.gate.range : 0;
          // opens fast (attack), closes slowly (release)
          gateG = target > gateG ? target + (gateG - target) * gc.gateA : target + (gateG - target) * gc.gateR;
          down += gateG;
        }
        if (s.expander.on) {
          const target = level < s.expander.threshold ? Math.max(-60, (level - s.expander.threshold) * (s.expander.ratio - 1)) : 0;
          expG = target > expG ? target + (expG - target) * gc.expA : target + (expG - target) * gc.expR;
          down += expG;
        }
        let ess = 1;
        if (s.deesser.on) {
          let side = 0;
          const hps: number[] = [];
          for (let c = 0; c < k; c++) { hps[c] = hpOf(c, channels[c][i]); side = Math.max(side, Math.abs(hps[c])); }
          heldSide = side > heldSide ? side : heldSide * letGo;
          const over = dbOf(heldSide) - s.deesser.threshold;
          const target = over > 0 ? Math.max(-s.deesser.amount, -over * 0.75) : 0;
          essG = target < essG ? target + (essG - target) * gc.essA : target + (essG - target) * gc.essR;
          // the sound comes down while the band over the frequency is loud (the hisses of s and ch), and only then
          ess = lin(essG);
          for (let c = 0; c < k; c++) channels[c][i] *= ess;
          most = Math.min(most, essG);
        }
        let wet = 1, dry = 0;
        if (s.compressor.on) {
          const cp = s.compressor, over = level + down - cp.threshold, slope = 1 / cp.ratio - 1;
          const target = 2 * over < -cp.knee ? 0 : cp.knee > 0 && 2 * Math.abs(over) <= cp.knee ? (slope * (over + cp.knee / 2) ** 2) / (2 * cp.knee) : slope * over;
          compG = target < compG ? target + (compG - target) * gc.compA : target + (compG - target) * gc.compR;
          wet = cp.mix * lin(compG) * makeup;
          dry = 1 - cp.mix;
        }
        const g = lin(down);
        for (let c = 0; c < k; c++) channels[c][i] *= g * (wet + dry);
        most = Math.min(most, down + (s.compressor.on ? compG : 0));
        if (s.limiter.on) {
          let p = 0;
          for (let c = 0; c < k; c++) p = Math.max(p, Math.abs(channels[c][i]));
          peaks[at] = p;
          let ahead = 0;
          for (let j = 0; j < look; j++) ahead = Math.max(ahead, peaks[j]);
          const need = ahead > ceiling ? ceiling / ahead : 1;
          limG = need < limG ? need : need + (limG - need) * gc.limR;
          for (let c = 0; c < k; c++) {
            const line = delay[c] || (delay[c] = new Float32Array(look));
            const late = line[at];
            line[at] = channels[c][i];
            // the gain on the sound as it left the line, clamped at the ceiling
            channels[c][i] = Math.max(-ceiling, Math.min(ceiling, late * limG));
          }
          at = (at + 1) % look;
          if (limG < 1) most = Math.min(most, dbOf(limG));
        }
      }
      return most;
    },
  };
}
