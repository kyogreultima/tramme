// The one mixer of tramme: the editor's preview plays through it (live), the
// browser exports and the command line mix with it (offline). Each clip of
// audioClips (@tramme/core) goes through its filters, its gain (curve and
// fades) and the room of the reverb; the effects share one short room (the
// composition's sound settings), and the master is brought to the
// composition's loudness, its true peak held under -1 dBTP. Also: the WAV
// encoder, and the synth that turns a sound's code into samples.

import { audioClips, clipFileTime, curveAt, LOOP_FADE, delayTimeSeconds, gainAt, gainMoves, needsPitch, pitchRatio, integratedLoudness, master, soundMix, type AudioClip, type AudioEffect, type EqBand, type Dynamics, defaultDynamics, type SoundSpace, type SoundMix, type TrammeDoc } from '@tramme/core';
import { loadPitch } from './pitch.ts';
// a static import: a dynamic one of the engine's own modules makes the bundler load them all lazily, whole, and
// the plugin sandbox's worker past the size it can be started from
import { decodeSpan, soundStart } from './sound-pieces.ts';

export const MIX_RATE = 48000;
/** samples of a moving gain per second */
const GAIN_RATE = 100;

/** Live loudness gain and limiter, before the personal preview volume. */
export function liveMaster(ctx: BaseAudioContext, out: AudioNode): { input: GainNode; output: GainNode } {
  const input = ctx.createGain(), limiter = ctx.createDynamicsCompressor(), output = ctx.createGain();
  limiter.threshold.value = -1.5; limiter.knee.value = 0; limiter.ratio.value = 20;
  limiter.attack.value = 0.002; limiter.release.value = 0.08;
  // Web Audio's compressor adds automatic makeup gain: the reciprocal of
  // its full-range compression gain, raised to 0.6. Cancel it for this
  // zero-knee limiter so quiet audio retains the loudness gain we measured.
  // https://www.w3.org/TR/webaudio/#computing-the-makeup-gain
  const fullRangeDb = limiter.threshold.value * (1 - 1 / limiter.ratio.value);
  output.gain.value = Math.pow(10, fullRangeDb * 0.6 / 20);
  input.connect(limiter).connect(output).connect(out);
  return { input, output };
}

/** a seeded random generator in [0, 1): the same sounds on every machine */
export function seeded(seed: number): () => number {
  let s = (seed >>> 0) || 0x9e3779b9;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let x = s; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
}

/** the room of the reverb: a decaying noise, the same everywhere */
const rooms = new WeakMap<BaseAudioContext, AudioBuffer>();
function room(ctx: BaseAudioContext): AudioBuffer {
  let b = rooms.get(ctx);
  if (!b) {
    const n = Math.round(ctx.sampleRate * 1.8), rnd = seeded(7);
    b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (rnd() * 2 - 1) * Math.pow(1 - i / n, 3) * 0.5; }
    rooms.set(ctx, b);
  }
  return b;
}

/**
 * The rooms a sound's reverb can take (plan M9), each a seeded impulse, the
 * same everywhere: a room (0.5 s), a hall (2.4 s, darker, its first
 * reflections 30 ms late), a plate (1.4 s, dense and bright, at once), a
 * spring (1.1 s, its metal ringing in a sweep), outdoors (two echoes off far
 * walls and little else).
 */
const spaces = new WeakMap<BaseAudioContext, Map<SoundSpace, AudioBuffer>>();
export function spaceOf(ctx: BaseAudioContext, space: SoundSpace): AudioBuffer {
  let m = spaces.get(ctx);
  if (!m) { m = new Map(); spaces.set(ctx, m); }
  let b = m.get(space);
  if (b) return b;
  const rate = ctx.sampleRate, spec = { room: [0.5, 0.008, 0.6], hall: [2.4, 0.03, 0.35], plate: [1.4, 0, 0.9], spring: [1.1, 0.004, 0.6], outdoor: [0.35, 0.015, 0.5] }[space];
  const [decay, pre, bright] = spec, n = Math.round(rate * (space === 'outdoor' ? 0.6 : decay + pre)), p0 = Math.round(rate * pre), rnd = seeded(23 + space.length);
  b = ctx.createBuffer(2, n, rate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    let lp = 0;
    for (let i = p0; i < n; i++) {
      const t = (i - p0) / rate, env = Math.exp((-6.9 * t) / decay);
      // brightness: a one-pole low-pass on the noise, more closed in a hall
      lp += ((rnd() * 2 - 1) - lp) * bright;
      let v = lp * env * 0.4;
      // a spring: its ringing, a tone sweeping down with the decay
      if (space === 'spring') v += 0.25 * env * Math.sin(2 * Math.PI * (2200 - 1400 * Math.min(1, t / decay)) * t) * (rnd() * 0.5 + 0.5);
      d[i] = v;
    }
    // outdoors: two echoes off far walls, later and softer on one side
    if (space === 'outdoor') for (const [s, g] of [[0.12 + c * 0.01, 0.5], [0.26 + c * 0.015, 0.3]] as const) { const k = Math.round(rate * s); for (let j = 0; j < 240 && k + j < n; j++) d[k + j] += g * Math.exp(-j / 40) * (rnd() * 2 - 1); }
  }
  m.set(space, b);
  return b;
}

/**
 * A clip's channels and width (plan M9), between its gain and its pan: both
 * summed to mono, swapped, one microphone of two on both sides, or the side
 * (the difference of its channels) scaled for a narrower or wider image. Null
 * when it plays as recorded.
 */
function stereoStage(ctx: BaseAudioContext, clip: AudioClip): { input: AudioNode; output: AudioNode } | null {
  const width = clip.channels === 'mono' ? 0 : clip.width ?? 1;
  if (!clip.channels && width === 1) return null;
  const input = ctx.createGain(), split = ctx.createChannelSplitter(2), merge = ctx.createChannelMerger(2);
  input.channelCount = 2; input.channelCountMode = 'explicit'; input.channelInterpretation = 'speakers';
  input.connect(split);
  const g = (from: 0 | 1, to: 0 | 1, k: number) => { if (!k) return; const n = ctx.createGain(); n.gain.value = k; split.connect(n, from); n.connect(merge, 0, to); };
  if (clip.channels === 'left' || clip.channels === 'right') { const c = clip.channels === 'left' ? 0 : 1; g(c, 0, 1); g(c, 1, 1); }
  else {
    const [l, r] = clip.channels === 'swap' ? [1, 0] as const : [0, 1] as const;
    // mid = (L + R) / 2, side = (L − R) / 2 × width: L' = mid + side, R' = mid − side
    const a = (1 + width) / 2, b = (1 - width) / 2;
    g(l, 0, a); g(r, 0, b); g(r, 1, a); g(l, 1, b);
  }
  return { input, output: merge };
}

/** the short room the effects share: 12 ms before its first reflection, 0.6 s to fade 60 dB */
const shared = new WeakMap<BaseAudioContext, AudioBuffer>();
function sharedRoom(ctx: BaseAudioContext): AudioBuffer {
  let b = shared.get(ctx);
  if (!b) {
    const decay = 0.6, pre = Math.round(ctx.sampleRate * 0.012), n = Math.round(ctx.sampleRate * decay) + pre, rnd = seeded(11);
    b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = pre; i < n; i++) d[i] = (rnd() * 2 - 1) * Math.exp((-6.9 * (i - pre)) / (n - pre)) * 0.35; }
    shared.set(ctx, b);
  }
  return b;
}

/**
 * The buses of a mix into `out`: the effects go through the composition's
 * shared room (band-limited to 250 Hz – 7 kHz, so it never muddies the low
 * end nor hisses), the other sounds straight. Returns where a clip's chain
 * goes.
 */
export function mixBus(ctx: BaseAudioContext, mix: SoundMix, out: AudioNode): (clip: AudioClip) => AudioNode {
  if (!(mix.room > 0)) return () => out;
  const fx = ctx.createGain(), send = ctx.createGain(), hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), conv = ctx.createConvolver();
  send.gain.value = mix.room;
  hp.type = 'highpass'; hp.frequency.value = 250;
  lp.type = 'lowpass'; lp.frequency.value = 7000;
  conv.buffer = sharedRoom(ctx);
  fx.connect(out);
  fx.connect(send).connect(hp).connect(lp).connect(conv).connect(out);
  return (c) => (c.role === 'effect' ? fx : out);
}

function eqStages(ctx: BaseAudioContext, low: number, mid: number, frequency: number, q: number, high: number): AudioNode[] {
  const nodes: AudioNode[] = [];
  if (low) { const node = ctx.createBiquadFilter(); node.type = 'lowshelf'; node.frequency.value = 120; node.gain.value = low; nodes.push(node); }
  if (mid) { const node = ctx.createBiquadFilter(); node.type = 'peaking'; node.frequency.value = frequency; node.Q.value = q; node.gain.value = mid; nodes.push(node); }
  if (high) { const node = ctx.createBiquadFilter(); node.type = 'highshelf'; node.frequency.value = 8000; node.gain.value = high; nodes.push(node); }
  return nodes;
}

/** the graphic equaliser's bands (plan M3) as Web Audio biquads, their Q as the panel draws it (a pass filter's Q is in dB for Web Audio) */
export function bandStages(ctx: BaseAudioContext, bands: readonly EqBand[]): BiquadFilterNode[] {
  return bands.filter((b) => b.on).map((b) => {
    const node = ctx.createBiquadFilter();
    node.type = b.type === 'bell' ? 'peaking' : b.type;
    node.frequency.value = b.frequency;
    if (b.type === 'bell') { node.Q.value = b.q; node.gain.value = b.gain; }
    else if (b.type === 'lowpass' || b.type === 'highpass') node.Q.value = 20 * Math.log10(b.q);
    else node.gain.value = b.gain;
    return node;
  });
}

/** who hears how far a layer's dynamics bring its sound down, live (the preview's panel): dB, 0 or under */
let reductionListener: ((layerId: string, dB: number) => void) | null = null;
export function listenReduction(fn: ((layerId: string, dB: number) => void) | null) { reductionListener = fn; }

/** the dynamics worklet (loaded in the context beforehand by loadPitch); none when it is not */
export function dynamicsNode(ctx: BaseAudioContext, settings: Dynamics, layerId?: string): AudioWorkletNode | null {
  if (typeof AudioWorkletNode === 'undefined') return null;
  try {
    const live = typeof AudioContext !== 'undefined' && ctx instanceof AudioContext && !!layerId;
    const node = new AudioWorkletNode(ctx, 'tramme-dynamics', { outputChannelCount: [2], processorOptions: { settings, report: live } });
    if (live) node.port.onmessage = (e) => reductionListener?.(layerId!, Number(e.data) || 0);
    return node;
  } catch { return null; }
}

/** whether a mix needs the worklets: a pitch moved, a sound's dynamics, a track's limiter */
export function needsWorklets(doc: TrammeDoc, compId: string, clips: readonly AudioClip[]): boolean {
  return clips.some((c) => needsPitch(c) || !!c.dynamics) || (doc.compositions[compId]?.tracks ?? []).some((t) => t.effects?.some((e) => e.kind === 'limiter' && !e.bypass));
}

function compressor(ctx: BaseAudioContext, amount: number): DynamicsCompressorNode {
  const node = ctx.createDynamicsCompressor();
  node.threshold.value = -12 - 18 * amount; node.knee.value = 24; node.ratio.value = 2 + 10 * amount;
  node.attack.value = 0.004; node.release.value = 0.15;
  return node;
}

/** Ordered, non-destructive inserts; flat and bypassed settings allocate no nodes. */
export function audioEffectChain(ctx: BaseAudioContext, effects: readonly AudioEffect[], out: AudioNode, tempo?: number | null): AudioNode {
  let next = out;
  for (const effect of [...effects].reverse()) {
    if (effect.bypass) continue;
    let nodes: AudioNode[] = [];
    if (effect.kind === 'eq') nodes = eqStages(ctx, effect.low, effect.mid, effect.midFreq, effect.midQ, effect.high);
    else if (effect.kind === 'lowCut' || effect.kind === 'highCut') {
      if (effect.frequency) { const node = ctx.createBiquadFilter(); node.type = effect.kind === 'lowCut' ? 'highpass' : 'lowpass'; node.frequency.value = effect.frequency; nodes.push(node); }
    } else if (effect.kind === 'compressor') {
      if (effect.amount) nodes.push(compressor(ctx, effect.amount));
    } else if (effect.kind === 'limiter') {
      const d = defaultDynamics();
      d.limiter = { on: true, ceiling: effect.ceiling, release: effect.release };
      const node = dynamicsNode(ctx, d);
      if (node) nodes.push(node);
    } else if (effect.kind === 'delay' && effect.wet) {
      const seconds = delayTimeSeconds(effect.time, tempo);
      const input = ctx.createGain(), output = ctx.createGain(), delay = ctx.createDelay(Math.max(1, seconds + 1 / ctx.sampleRate)), back = ctx.createGain(), wet = ctx.createGain();
      delay.delayTime.value = seconds;
      back.gain.value = Number.isFinite(effect.feedback) ? Math.max(0, Math.min(0.95, effect.feedback)) : 0;
      wet.gain.value = effect.wet;
      input.connect(output);
      input.connect(delay);
      // Preserve native feedback timing, including the render-quantum cycle delay.
      if (back.gain.value) delay.connect(back).connect(delay);
      delay.connect(wet).connect(output);
      output.connect(next);
      next = input;
      continue;
    } else if (effect.kind === 'distortion' && effect.wet) {
      const input = ctx.createGain(), output = ctx.createGain(), dry = ctx.createGain(), wet = ctx.createGain();
      dry.gain.value = 1 - effect.wet; wet.gain.value = effect.wet;
      input.connect(dry).connect(output);
      let processed: AudioNode = input.connect(shaper(ctx, effect.drive));
      if (effect.tone) { const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = effect.tone; processed = processed.connect(tone); }
      processed.connect(wet).connect(output);
      output.connect(next);
      next = input;
      continue;
    } else if (effect.kind === 'reverb' && effect.wet) {
      const input = ctx.createGain(), output = ctx.createGain(), send = ctx.createGain(), convolution = ctx.createConvolver();
      send.gain.value = effect.wet;
      convolution.buffer = room(ctx);
      input.connect(output);
      input.connect(send).connect(convolution).connect(output);
      output.connect(next);
      next = input;
      continue;
    }
    if (nodes.length) { nodes.reduce((a, b) => a.connect(b)); nodes.at(-1)!.connect(next); next = nodes[0]; }
  }
  return next;
}

/** The shared track/bus routing of preview, scrubbing and every export.
 * Clip gains/pan retain their existing audioClips semantics. A callback taps
 * outputs for live meters, without participating in the sound path. */
export function mixTracks(ctx: BaseAudioContext, doc: TrammeDoc, compId: string, out: AudioNode, tap?: (id: string, node: AudioNode) => void): (clip: AudioClip) => AudioNode {
  const comp = doc.compositions[compId], tracks = comp.tracks ?? [], mix = soundMix(comp);
  if (!tracks.some((track) => track.effects?.some((effect) => !effect.bypass))) {
    // Keep the old single shared room and summing path for existing projects.
    const bus = mixBus(ctx, mix, out), outputs = new Map<string, GainNode>();
    return (clip) => {
      const track = tracks.find((track) => track.id === comp.layers[clip.layerId]?.track);
      if (!track) return bus(clip);
      const key = `${track.id}:${clip.role}`;
      let node = outputs.get(key);
      if (!node) {
        node = ctx.createGain(); node.connect(bus(clip)); outputs.set(key, node);
        tap?.(track.id, node);
        if (track.to) tap?.(track.to, node);
      }
      return node;
    };
  }
  const inputs = new Map(tracks.map((track) => [track.id, ctx.createGain()]));
  for (const track of tracks) {
    const output = ctx.createGain();
    output.connect(!track.bus && track.to ? inputs.get(track.to) ?? out : out);
    inputs.get(track.id)!.connect(audioEffectChain(ctx, track.effects ?? [], output, comp.sound?.tempo));
    tap?.(track.id, output);
  }
  const rooms = new Map<string, (clip: AudioClip) => AudioNode>();
  let untracked: ((clip: AudioClip) => AudioNode) | undefined;
  return (clip) => {
    const id = comp.layers[clip.layerId]?.track;
    if (!id || !inputs.has(id)) return (untracked ??= mixBus(ctx, mix, out))(clip);
    let route = rooms.get(id);
    if (!route) { route = mixBus(ctx, mix, inputs.get(id)!); rooms.set(id, route); }
    return route(clip);
  };
}

/**
 * The chain of one clip into `out`: filters, then its gain, the reverb beside
 * it. `from` is the composition time played at `startAt` (time of the
 * context). Returns the node a source connects to.
 */
export function clipChain(ctx: BaseAudioContext, clip: AudioClip, out: AudioNode, startAt: number, from: number): AudioNode {
  const stages: AudioNode[] = [];
  /** a stage that branches inside (an echo): what the next stage takes from, when it is not the stage itself */
  const outOf = new Map<AudioNode, AudioNode>();
  const begin = Math.max(from, clip.at), end = clip.at + clip.duration;
  /** a parameter following a curve over the clip, sampled GAIN_RATE times a second */
  const follow = (param: AudioParam, at: (t: number) => number) => {
    const n = Math.max(2, Math.ceil((end - begin) * GAIN_RATE) + 1);
    const curve = Float32Array.from({ length: n }, (_, i) => at(begin + ((end - begin) * i) / (n - 1)));
    param.value = curve[0];
    param.setValueCurveAtTime(curve, startAt + (begin - from), end - begin);
  };
  voiceStages(ctx, clip, stages, outOf, startAt, from, begin, end);
  if (clip.lowCut > 0 || clip.lowCutCurve) {
    const f = ctx.createBiquadFilter(), curve = clip.lowCutCurve;
    f.type = 'highpass';
    // a cut at 0 Hz is none: 10 Hz is as good
    if (curve && end > begin) follow(f.frequency, (t) => Math.max(10, curveAt(curve, t)));
    else f.frequency.value = Math.max(10, clip.lowCut);
    stages.push(f);
  }
  if (clip.highCut > 0) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = clip.highCut; stages.push(f); }
  // the equaliser: one biquad per band set, nothing at 0 dB (an uneq'd clip builds the same chain as before)
  stages.push(...eqStages(ctx, clip.eqLow, clip.eqMid, clip.eqMidFreq, 0.9, clip.eqHigh), ...bandStages(ctx, clip.eq ?? []));
  // the compressor: the loud moments brought down (a voice kept level), harder as `compress` grows
  if (clip.compress > 0) stages.push(compressor(ctx, clip.compress));
  // the full dynamics (plan M4), in the worklet: the same in the preview and in the export
  if (clip.dynamics) { const node = dynamicsNode(ctx, clip.dynamics, clip.layerId); if (node) stages.push(node); }
  // the micro-fades where the clip cuts its file (plan M1), as exact ramps: a gain curve sampled 100 times a second
  // would smear 3 ms
  if (clip.edgeIn || clip.edgeOut) {
    const edge = ctx.createGain(), at = (t: number) => startAt + (t - from);
    // its value before the first event is its value: the first sample, a fraction of a sample early, stays faded
    const k = clip.edgeIn && begin < clip.at + clip.edgeIn ? Math.max(0, (begin - clip.at) / clip.edgeIn) : 1;
    edge.gain.value = k;
    if (k < 1) {
      edge.gain.setValueAtTime(k, at(begin));
      edge.gain.linearRampToValueAtTime(1, at(clip.at + (clip.edgeIn ?? 0)));
    }
    if (clip.edgeOut && end - clip.edgeOut > begin) {
      edge.gain.setValueAtTime(1, at(end - clip.edgeOut));
      edge.gain.linearRampToValueAtTime(0, at(end));
    }
    stages.push(edge);
  }
  const gain = ctx.createGain();
  stages.push(gain);
  stages.reduce((a, b) => (outOf.get(a) ?? a).connect(b));
  // its channels and its width (plan M9), then its pan, its own and its track's (a centred, still clip builds no panner)
  let dry: AudioNode = out;
  if (clip.pan || clip.panCurve) {
    const p = ctx.createStereoPanner();
    p.pan.value = clip.pan ?? 0;
    if (clip.panCurve && end > begin) follow(p.pan, (t) => curveAt(clip.panCurve!, t));
    p.connect(out); dry = p;
  }
  const stereo = stereoStage(ctx, clip);
  if (stereo) { stereo.output.connect(dry); dry = stereo.input; }
  gain.connect(dry);
  if (clip.reverb > 0) {
    const send = ctx.createGain(), conv = ctx.createConvolver();
    send.gain.value = clip.reverb;
    conv.buffer = clip.space ? spaceOf(ctx, clip.space) : room(ctx);
    gain.connect(send).connect(conv).connect(out);
  }
  if (!gainMoves(clip)) gain.gain.value = gainAt(clip, begin);
  else if (end > begin) follow(gain.gain, (t) => gainAt(clip, t));
  return stages[0];
}

/** a soft clip (the distortion of a cheap speaker): tanh at `drive` */
function shaper(ctx: BaseAudioContext, drive: number): WaveShaperNode {
  const w = ctx.createWaveShaper(), n = 1024, curve = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; curve[i] = Math.tanh(drive * x) / Math.tanh(drive); }
  w.curve = curve;
  return w;
}

function speakerEffects(lo: number, hi: number, push: number, drive: number): AudioEffect[] {
  return [
    { kind: 'lowCut', frequency: lo },
    { kind: 'eq', low: 0, mid: push, midFreq: Math.sqrt(lo * hi), midQ: 1.2, high: 0 },
    { kind: 'highCut', frequency: hi },
    { kind: 'distortion', drive, tone: 0, wet: 1 },
  ];
}

/** The historical voice looks, expressed with the same inserts as a track. */
export const VOICE_EFFECTS: Readonly<Record<'telephone' | 'radio' | 'megaphone' | 'echo', readonly AudioEffect[]>> = Object.freeze({
  telephone: Object.freeze(speakerEffects(300, 3400, 3, 1.5).map((effect) => Object.freeze(effect))),
  radio: Object.freeze(speakerEffects(500, 5000, 4, 2.5).map((effect) => Object.freeze(effect))),
  megaphone: Object.freeze(speakerEffects(700, 3500, 8, 5).map((effect) => Object.freeze(effect))),
  echo: Object.freeze([Object.freeze({ kind: 'delay' as const, time: 280, feedback: 0.38, wet: 0.55 })]),
});

/**
 * A clip's voice: the pitch moved (the worklet, loaded in the context
 * beforehand by loadPitch) when its voice or its kept pitch asks, then the
 * voice's own chain, of the stages the mixer has: band filters and a soft
 * clip for a telephone, a radio, a megaphone; a ring modulation for a robot;
 * a delay fed back for an echo.
 */
function voiceStages(ctx: BaseAudioContext, clip: AudioClip, stages: AudioNode[], outOf: Map<AudioNode, AudioNode>, startAt: number, from: number, begin: number, end: number) {
  if (needsPitch(clip) && typeof AudioWorkletNode !== 'undefined') {
    try {
      const node = new AudioWorkletNode(ctx, 'tramme-pitch', { outputChannelCount: [2] }), ratio = node.parameters.get('ratio')!;
      if (clip.rateCurve && clip.keepPitch && end > begin) {
        const n = Math.max(2, Math.ceil((end - begin) * GAIN_RATE) + 1);
        const curve = Float32Array.from({ length: n }, (_, i) => pitchRatio(clip, begin + ((end - begin) * i) / (n - 1)));
        ratio.value = curve[0];
        ratio.setValueCurveAtTime(curve, startAt + (begin - from), end - begin);
      } else ratio.value = pitchRatio(clip, begin);
      stages.push(node);
    } catch { /* the worklet not loaded in this context: the pitch stays as it is */ }
  }
  if (Object.hasOwn(VOICE_EFFECTS, clip.voice)) {
    const output = ctx.createGain(), input = audioEffectChain(ctx, VOICE_EFFECTS[clip.voice as keyof typeof VOICE_EFFECTS], output);
    stages.push(input);
    outOf.set(input, output);
  }
  switch (clip.voice) {
    case 'robot': {
      // the voice times a 50 Hz sine: a ring modulation, metallic
      const ring = ctx.createGain(), osc = ctx.createOscillator();
      ring.gain.value = 0;
      osc.frequency.value = 50;
      osc.connect(ring.gain);
      osc.start(startAt + Math.max(0, clip.at - from));
      osc.stop(startAt + Math.max(0, end - from) + 0.1);
      stages.push(ring);
      break;
    }
  }
}

const looped = new WeakMap<AudioBuffer, Map<string, { buffer: AudioBuffer; start: number; end: number }>>();
/**
 * A file whose looped section wraps without a click (plan M1): the last 10 ms before the loop's end mixed into
 * what comes just before its start (equal power), so the wave at the wrap is the wave at the start. A loop that
 * starts at the file's start has nothing before it: its first 10 ms take in the 10 ms before its end instead, and
 * the loop ends 10 ms earlier.
 */
export function loopBuffer(ctx: BaseAudioContext, buffer: AudioBuffer, loopStart: number, loopEnd: number): { buffer: AudioBuffer; start: number; end: number } {
  const key = `${loopStart}:${loopEnd}`, cache = looped.get(buffer) ?? new Map<string, { buffer: AudioBuffer; start: number; end: number }>();
  looped.set(buffer, cache);
  const hit = cache.get(key);
  if (hit) return hit;
  const rate = buffer.sampleRate, s0 = Math.round(loopStart * rate), s1 = Math.round(loopEnd * rate);
  const n = Math.min(Math.round(LOOP_FADE * rate), Math.floor((s1 - s0) / 2));
  const out = ctx.createBuffer(buffer.numberOfChannels, buffer.length, rate);
  let end = loopEnd;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const src = buffer.getChannelData(ch), dst = out.getChannelData(ch);
    dst.set(src);
    if (n < 2) continue;
    if (s0 >= n) {
      // the tail turns into what precedes the start
      for (let i = 0; i < n; i++) { const u = (i + 1) / n; dst[s1 - n + i] = src[s1 - n + i] * Math.cos((Math.PI / 2) * u) + src[s0 - n + i] * Math.sin((Math.PI / 2) * u); }
      // the few samples past the end, which the player reads between two samples at the wrap, already the start's
      for (let k = 0; k < 4 && s1 + k < dst.length; k++) dst[s1 + k] = src[s0 + k];
    } else {
      // the head starts as the tail goes on, then becomes itself; the loop ends where that tail began
      for (let i = 0; i < n; i++) { const u = i / n; dst[s0 + i] = src[s1 - n + i] * Math.cos((Math.PI / 2) * u) + src[s0 + i] * Math.sin((Math.PI / 2) * u); }
      end = (s1 - n) / rate;
      for (let k = 0; k < 4 && s1 - n + k < dst.length; k++) dst[s1 - n + k] = dst[s0 + k];
    }
  }
  // the loop's points on whole samples, where the blend was made
  const made = { buffer: out, start: s0 / rate, end: end === loopEnd ? s1 / rate : end };
  cache.set(key, made);
  return made;
}

/** each sound turned round, made once per buffer (a clip played backwards, plan N5) */
const reversedBuffers = new WeakMap<AudioBuffer, AudioBuffer>();
export function reversedBuffer(ctx: BaseAudioContext, buffer: AudioBuffer): AudioBuffer {
  let r = reversedBuffers.get(buffer);
  if (!r) {
    r = ctx.createBuffer(buffer.numberOfChannels, buffer.length, buffer.sampleRate);
    for (let ch = 0; ch < buffer.numberOfChannels; ch++) r.getChannelData(ch).set(buffer.getChannelData(ch).slice().reverse());
    reversedBuffers.set(buffer, r);
  }
  return r;
}

/** plays a decoded clip into `out`; null when it is over at `from` */
export function playClip(ctx: BaseAudioContext, clip: AudioClip, buffer: AudioBuffer, out: AudioNode, startAt: number, from: number): AudioBufferSourceNode | null {
  // backwards: the sound turned round, read forwards from where the file stands, counted from its end
  if (clip.reverse) { buffer = reversedBuffer(ctx, buffer); clip = { ...clip, reverse: undefined, offset: Math.max(0, buffer.duration - clip.offset) }; }
  const skip = Math.max(0, from - clip.at);
  // the file goes by duration × rate, or by the integral of the speed curve
  const length = clipFileTime(clip, clip.at + clip.duration) - clipFileTime(clip, clip.at + skip);
  // a looped section plays again from its start as long as the clip runs: an offset past it (a late start) wraps into it
  // the section held to the file: one that starts past its end is no loop (its length would be 0, the wrap NaN)
  const loopStart = Math.max(0, clip.loopStart ?? 0), loopEnd = Math.min(clip.loopEnd ?? 0, buffer.duration);
  const loops = clip.loopStart !== undefined && clip.loopEnd !== undefined && loopEnd > loopStart;
  const raw = clipFileTime(clip, clip.at + skip);
  const offset = loops && raw > loopStart ? loopStart + ((raw - loopStart) % (loopEnd - loopStart)) : raw;
  if (length <= 0 || offset >= buffer.duration) return null;
  // a clip that ends with its file needs no fade there (plan M1)
  if (clip.edgeOut && !loops && clipFileTime(clip, clip.at + clip.duration) >= buffer.duration - 1e-4) clip = { ...clip, edgeOut: undefined };
  const src = ctx.createBufferSource();
  const looped = loops ? loopBuffer(ctx, buffer, loopStart, loopEnd) : null;
  src.buffer = looped?.buffer ?? buffer;
  src.playbackRate.value = clip.rate;
  if (clip.rateCurve) {
    // the speed curve, sampled as the gain curves are: the same live and offline
    const begin = clip.at + skip, end = clip.at + clip.duration, curve = clip.rateCurve;
    const n = Math.max(2, Math.ceil((end - begin) * GAIN_RATE) + 1);
    const values = Float32Array.from({ length: n }, (_, i) => curveAt(curve, begin + ((end - begin) * i) / (n - 1)));
    src.playbackRate.value = values[0];
    if (end > begin) src.playbackRate.setValueCurveAtTime(values, startAt + Math.max(0, clip.at - from), end - begin);
  }
  if (loops) { src.loop = true; src.loopStart = looped?.start ?? loopStart; src.loopEnd = looped?.end ?? loopEnd; }
  src.connect(clipChain(ctx, clip, out, startAt, from));
  src.start(startAt + Math.max(0, clip.at - from), offset, length);
  return src;
}

/** the grid a clip's span is widened to (s): the plays and exports of one cut ask for the same span, decoded once */
const SPAN_GRID = 10;

/**
 * The part of their file a set of clips plays (file seconds, widened to a 10 s grid), so only that part is decoded
 * (plan N13.3): null when the whole file is needed, for a loop, a speed curve or a clip played backwards.
 */
export function spanOf(clips: readonly AudioClip[]): [number, number] | null {
  let lo = Infinity, hi = -Infinity;
  for (const c of clips) {
    if (c.reverse || c.rateCurve || c.loopStart !== undefined || c.loopEnd !== undefined) return null;
    lo = Math.min(lo, c.offset); hi = Math.max(hi, c.offset + c.duration * c.rate);
  }
  if (!(hi > lo)) return null;
  return [Math.max(0, Math.floor(lo / SPAN_GRID) * SPAN_GRID), Math.ceil(hi / SPAN_GRID) * SPAN_GRID + SPAN_GRID];
}

/**
 * A file's sound for the clips that play it: only their span when the file is read by pieces and they need no more
 * (an excerpt of an hour's film decodes its seconds, not the hour), the whole file otherwise. `from` is where the
 * buffer starts in the file: a clip plays it with its offset less `from` (`inSpan`).
 */
export async function soundFor(ctx: BaseAudioContext, url: string, span: [number, number] | null): Promise<{ buffer: AudioBuffer; from: number }> {
  if (span) {
    const part = await decodeSpan(url, span[0], span[1]).catch(() => null);
    if (part) return part;
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return { buffer: await decodeSound(ctx, await r.arrayBuffer()), from: 0 };
}

/** a clip placed in a buffer that starts `from` seconds into its file */
export const inSpan = (clip: AudioClip, from: number): AudioClip => (from ? { ...clip, offset: clip.offset - from } : clip);

export interface MixOptions {
  from?: number;
  to?: number;
  /** the master brought to the composition's loudness (true by default); false: the sum as it is (stems, measures) */
  master?: boolean;
  /** only these clips (a stem: the effects, the bed) */
  only?: (clip: AudioClip) => boolean;
  /** reject if a clip that should contribute audio cannot be read */
  strict?: boolean;
}

export class ExportAudioError extends Error {
  readonly asset: string;

  constructor(asset: string, cause: unknown) {
    super(`Could not read the sound of "${asset}".`, { cause });
    this.asset = asset;
  }
}

/** An export can skip confirmed silent footage, but must surface an unreadable sound source. */
export function mixExportAudio(
  r: Pick<import('./renderer.ts').Renderer, 'doc' | 'compId' | 'assets'>,
  span?: { from: number; to: number },
  /** a stem (plan D7): these clips only, and the sum as it is (unmastered) */
  stem?: { only: (clip: AudioClip) => boolean },
): Promise<AudioBuffer | null> {
  return mixComposition(r.doc, r.compId, (id) => r.assets.url(id), {
    ...span,
    strict: true,
    ...(stem ? { master: false } : {}),
    only: (clip) => (!stem || stem.only(clip)) && (r.doc.assets[clip.asset]?.type !== 'video' || !r.assets.has(clip.asset)
      || r.assets.get<{ hasAudio?: boolean }>(clip.asset).hasAudio !== false),
  });
}

/**
 * The composition's sound over [from, to], mixed offline at 48 kHz stereo;
 * null when it has none. The master is measured over the whole composition,
 * so a part of it sounds as it does in the whole.
 */
export async function mixComposition(doc: TrammeDoc, compId: string, url: (asset: string) => string, opts: MixOptions = {}): Promise<AudioBuffer | null> {
  const comp = doc.compositions[compId], mix = soundMix(comp);
  const from = opts.from ?? 0, to = opts.to ?? comp.duration;
  const mastered = opts.master !== false && mix.loudness !== null;
  const [a, b] = mastered ? [0, comp.duration] : [from, to];
  const clips = audioClips(doc, compId).filter((c) => (!opts.only || opts.only(c)) && c.at < b && c.at + c.duration > a);
  if (!clips.length) return null;
  const ctx = new OfflineAudioContext(2, Math.max(1, Math.ceil((b - a) * MIX_RATE)), MIX_RATE);
  // the pitch worklet, before any chain asks for it
  if (needsWorklets(doc, compId, clips)) await loadPitch(ctx).catch(() => {});
  const bus = mixTracks(ctx, doc, compId, ctx.destination);
  const decoded = new Map<string, Promise<{ buffer: AudioBuffer; from: number } | null>>();
  for (const c of clips) {
    let p = decoded.get(c.asset);
    if (!p) {
      // only the part of the file its clips play (plan N13.3)
      p = soundFor(ctx, url(c.asset), spanOf(clips.filter((x) => x.asset === c.asset))).catch((error) => {
        if (opts.strict) throw new ExportAudioError(doc.assets[c.asset]?.name ?? c.asset, error);
        return null;
      });
      decoded.set(c.asset, p);
    }
    const got = await p;
    if (got) playClip(ctx, inSpan(c, got.from), got.buffer, bus(c), 0, a);
  }
  const out = await ctx.startRendering();
  if (!mastered) return out;
  master([out.getChannelData(0), out.getChannelData(1)], MIX_RATE, mix.loudness!);
  if (from <= 0 && to >= comp.duration) return out;
  // the part asked for, cut from the mastered whole
  const i0 = Math.round(from * MIX_RATE), n = Math.max(1, Math.round((to - from) * MIX_RATE));
  const part = new OfflineAudioContext(2, n, MIX_RATE).createBuffer(2, n, MIX_RATE);
  for (let c = 0; c < 2; c++) part.getChannelData(c).set(out.getChannelData(c).subarray(i0, i0 + n));
  return part;
}

/** the gain (dB) the master gives this composition's mix to reach its loudness; 0 when it keeps the mix as it is or has no sound. For a live playback, which cannot measure ahead */
export async function masterGainDb(doc: TrammeDoc, compId: string, url: (asset: string) => string): Promise<number> {
  const target = soundMix(doc.compositions[compId]).loudness;
  if (target === null) return 0;
  const raw = await mixComposition(doc, compId, url, { master: false });
  if (!raw) return 0;
  const lufs = integratedLoudness([raw.getChannelData(0), raw.getChannelData(1)], raw.sampleRate);
  return Number.isFinite(lufs) ? target - lufs : 0;
}

/** 16-bit PCM WAV of a buffer */
/**
 * A sound as a WAV file: 16 or 24-bit integers, or 32-bit floats (plan D7); 16 bits by default.
 */
export function encodeWav(buf: AudioBuffer, bits: 16 | 24 | 32 = 16): Uint8Array {
  const ch = buf.numberOfChannels, n = buf.length, bytes = bits / 8, size = n * ch * bytes;
  const out = new DataView(new ArrayBuffer(44 + size));
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); out.setUint32(4, 36 + size, true); str(8, 'WAVE'); str(12, 'fmt ');
  // format 1: integers; 3: IEEE floats
  out.setUint32(16, 16, true); out.setUint16(20, bits === 32 ? 3 : 1, true); out.setUint16(22, ch, true); out.setUint32(24, buf.sampleRate, true);
  out.setUint32(28, buf.sampleRate * ch * bytes, true); out.setUint16(32, ch * bytes, true); out.setUint16(34, bits, true);
  str(36, 'data'); out.setUint32(40, size, true);
  const data = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
  const clip = (v: number) => Math.max(-1, Math.min(1, v));
  for (let i = 0, o = 44; i < n; i++) for (let c = 0; c < ch; c++, o += bytes) {
    const v = data[c][i];
    if (bits === 32) out.setFloat32(o, v, true);
    else if (bits === 24) { const s = Math.round(clip(v) * 0x7fffff); out.setUint8(o, s & 255); out.setUint8(o + 1, (s >> 8) & 255); out.setUint8(o + 2, (s >> 16) & 255); }
    else out.setInt16(o, clip(v) * 0x7fff, true);
  }
  return new Uint8Array(out.buffer);
}

/** a sound at another sample rate (44.1 kHz for a CD, plan D7), resampled by the browser */
export async function resampleAudio(buf: AudioBuffer, rate: number): Promise<AudioBuffer> {
  if (buf.sampleRate === rate) return buf;
  const ctx = new OfflineAudioContext(buf.numberOfChannels, Math.max(1, Math.round((buf.length * rate) / buf.sampleRate)), rate);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  src.start();
  return ctx.startRendering();
}

// ── synthesis: a sound written as code ───────────────────────

/** what a sound's code receives besides its OfflineAudioContext */
export interface SynthKit {
  /** seconds of the sound */
  duration: number;
  seed: number;
  /** seeded random number in [0, 1) */
  random(): number;
  /** a source of seeded noise (white, pink or brown), not started */
  noise(color?: 'white' | 'pink' | 'brown', seconds?: number): AudioBufferSourceNode;
  /** sets a parameter along [time, value] points: linear ramps, or exponential ones (values above 0) */
  env(param: AudioParam, points: [number, number][], curve?: 'linear' | 'exp'): AudioParam;
}

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (...args: string[]) => (...a: unknown[]) => Promise<unknown>;

/** longest sound the synth makes */
export const SYNTH_MAX = 30;

/**
 * Runs a sound's code: the body of an async function (ctx, kit) building a
 * Web Audio graph on ctx (an OfflineAudioContext of `duration` seconds,
 * stereo, 48 kHz) into ctx.destination. Rendered, then brought to a peak of
 * -1 dBFS so every sound starts at the same level.
 */
export async function renderSynth(code: string, opts: { duration: number; seed?: number; signal?: AbortSignal; timeoutMs?: number }): Promise<AudioBuffer> {
  const duration = Math.min(SYNTH_MAX, Math.max(0.05, opts.duration)), seed = opts.seed ?? 1;
  const ctx = new OfflineAudioContext(2, Math.ceil(duration * MIX_RATE), MIX_RATE);
  const random = seeded(seed);
  const kit: SynthKit = {
    duration, seed, random,
    noise(color = 'white', seconds = duration) {
      const n = Math.max(1, Math.ceil(seconds * MIX_RATE)), b = ctx.createBuffer(2, n, MIX_RATE);
      for (let c = 0; c < 2; c++) {
        const d = b.getChannelData(c);
        let b0 = 0, b1 = 0, b2 = 0, last = 0;
        for (let i = 0; i < n; i++) {
          const w = random() * 2 - 1;
          if (color === 'pink') { b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2; }
          else if (color === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
          else d[i] = w;
        }
      }
      const src = ctx.createBufferSource();
      src.buffer = b;
      return src;
    },
    env(param, points, curve = 'linear') {
      const [[t0, v0], ...rest] = points;
      param.setValueAtTime(v0, t0);
      for (const [t, v] of rest) {
        if (curve === 'exp' && v > 0) param.exponentialRampToValueAtTime(v, t);
        else param.linearRampToValueAtTime(v, t);
      }
      return param;
    },
  };
  await new AsyncFunction('ctx', 'kit', code)(ctx, kit);
  const timeout = opts.timeoutMs ?? 20000;
  const out = await new Promise<AudioBuffer>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`the sound took more than ${timeout / 1000} s to render`)), timeout);
    opts.signal?.addEventListener('abort', () => { clearTimeout(timer); reject(new Error('stopped')); }, { once: true });
    ctx.startRendering().then((b) => { clearTimeout(timer); resolve(b); }, (e) => { clearTimeout(timer); reject(e); });
  });
  let peak = 0;
  for (let c = 0; c < out.numberOfChannels; c++) for (const v of out.getChannelData(c)) peak = Math.max(peak, Math.abs(v));
  if (peak === 0) throw new Error('the sound is silent: connect it to ctx.destination and start its sources');
  const k = Math.pow(10, -1 / 20) / peak;
  for (let c = 0; c < out.numberOfChannels; c++) { const d = out.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] *= k; }
  return out;
}

/**
 * A file's sound: the browser's decoder first; a container it does not read
 * (MPEG-TS, Matroska on some browsers, plan N1) read by the editor's player
 * instead, from the first sound's time so it lines up with the pictures.
 */
export async function decodeSound(ctx: BaseAudioContext, bytes: ArrayBuffer): Promise<AudioBuffer> {
  try { return await ctx.decodeAudioData(bytes.slice(0)); } catch (first) {
    const { ALL_FORMATS, AudioBufferSink, BufferSource, Input } = await import('mediabunny');
    const input = new Input({ source: new BufferSource(bytes), formats: ALL_FORMATS });
    try {
      const track = await input.getPrimaryAudioTrack();
      if (!track || !(await track.canDecode())) throw first;
      const start = await soundStart(track, await input.getPrimaryVideoTrack());
      const parts: AudioBuffer[] = [];
      for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers()) { (buffer as AudioBuffer & { at?: number }).at = timestamp - start; parts.push(buffer); }
      if (!parts.length) throw first;
      const rate = parts[0].sampleRate, channels = parts[0].numberOfChannels;
      const end = Math.max(...parts.map((b) => Math.round(((b as AudioBuffer & { at?: number }).at ?? 0) * rate) + b.length));
      const out = new AudioBuffer({ length: Math.max(1, end), numberOfChannels: channels, sampleRate: rate });
      for (const b of parts) {
        const at = Math.max(0, Math.round(((b as AudioBuffer & { at?: number }).at ?? 0) * rate));
        for (let c = 0; c < channels; c++) out.getChannelData(c).set(b.getChannelData(Math.min(c, b.numberOfChannels - 1)).subarray(0, Math.max(0, out.length - at)), at);
      }
      return out;
    } finally { input.dispose(); }
  }
}
