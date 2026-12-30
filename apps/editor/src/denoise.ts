// The denoise tool (docs/editing-roadmap.md, step 10): the background noise
// taken out of a voice at authoring time by RNNoise (compiled to
// WebAssembly, loaded when first used, faster than real time on any
// processor), saved as a sound asset timed like its source and linked to it
// (`clean`); the layer plays it mixed with the original by its `clean`
// amount, so the original is kept and a voice never sounds dead. Before the
// noise, the file can be repaired (plan M8): the hum, the clicks, the
// clipped peaks, the room's reverberation, the wind, the breaths. The studio
// voice does it all in one go, with an equaliser, dynamics and a level, the
// state before it kept for a comparison.

import { declick, declip, defaultDynamics, DENOISE_RATE, denoiseChannel, humFrequency, integratedLoudness, lowerBetween, noiseFigures, pointer, presetBands, reduceReverb, reduceWind, removeHum, staticValue, ToolError, type Dynamics, type FrameDenoiser, type Layer, type Op, type ToolContext, type ToolType } from '@tramme/core';
import { speechOf } from './fillers.ts';
import { encodeWav } from '@tramme/render';
import { compOf } from './recipes.ts';
import { t } from './i18n/index.ts';

/** the model and its version, kept on what it makes */
export const RNNOISE = 'rnnoise@jitsi-0.2.1';

interface RnnoiseModule {
  ready: Promise<unknown>;
  HEAPF32: Float32Array;
  _malloc(n: number): number;
  _free(p: number): void;
  _rnnoise_create(): number;
  _rnnoise_destroy(st: number): void;
  _rnnoise_process_frame(st: number, out: number, inp: number): number;
}

let loaded: Promise<RnnoiseModule> | null = null;
/** RNNoise, compiled to WebAssembly: loaded once, the first time a voice is cleaned */
function rnnoise(): Promise<RnnoiseModule> {
  loaded ??= import('@jitsi/rnnoise-wasm/dist/rnnoise-sync.js').then(async (m) => {
    const mod = (m.default as () => RnnoiseModule)();
    await mod.ready;
    return mod;
  });
  return loaded;
}

/** a frame denoiser of its own (one per channel: RNNoise keeps state from frame to frame), and its release */
export async function rnnoiseFrames(): Promise<{ process: FrameDenoiser; free(): void }> {
  const M = await rnnoise(), N = 480;
  const st = M._rnnoise_create(), inP = M._malloc(N * 4), outP = M._malloc(N * 4);
  return {
    process(input, output) {
      // RNNoise reads 16-bit sample values as floats
      const heap = M.HEAPF32, i0 = inP >> 2, o0 = outP >> 2;
      for (let i = 0; i < N; i++) heap[i0 + i] = input[i] * 32768;
      M._rnnoise_process_frame(st, outP, inP);
      for (let i = 0; i < N; i++) output[i] = M.HEAPF32[o0 + i] / 32768;
    },
    free() { M._free(inP); M._free(outP); M._rnnoise_destroy(st); },
  };
}


/** what is done to a voice's file before and with the noise (plan M8) */
export interface CleanRecipe { noise: boolean; hum: 'auto' | 50 | 60 | 'off'; clicks: boolean; clipping: boolean; reverb: number; wind: boolean; breaths: number }
const RECIPE: CleanRecipe = { noise: true, hum: 'off', clicks: false, clipping: false, reverb: 0, wind: false, breaths: 0 };
const recipeKey = (r: CleanRecipe) => `repair:${r.noise ? 'noise' : ''}/hum-${r.hum}/${r.clicks ? 'clicks' : ''}/${r.clipping ? 'clip' : ''}/reverb-${r.reverb}/${r.wind ? 'wind' : ''}/breaths-${r.breaths}`;

/**
 * A voice's file cleaned as the recipe says, saved as `clean-<asset>` (made
 * again when the recipe changes), and what was found on the way.
 */
export async function cleanVoiceFile(ctx: ToolContext, asset: string, recipe: CleanRecipe): Promise<{ cleanId: string; ops: Op[]; text: string; loudness: number | null }> {
  const source = ctx.doc.assets[asset];
  const cleanId = `clean-${asset}`.slice(0, 64), key = recipeKey(recipe), had = ctx.doc.assets[cleanId];
  if (had && (had.madeBy ?? []).includes(key)) return { cleanId, ops: source.clean === cleanId ? [] : [{ op: 'add', path: pointer('assets', asset, 'clean'), value: cleanId }], text: `its file was cleaned already this way (${cleanId})`, loudness: null };
  ctx.progress?.(0, 1, t('denoise.reading'));
  const bytes = await (await fetch(ctx.assetUrl(asset))).arrayBuffer();
  // decoded at RNNoise's rate, every channel
  const buf = await new OfflineAudioContext(1, 1, DENOISE_RATE).decodeAudioData(bytes);
  const out = new AudioBuffer({ length: buf.length, numberOfChannels: buf.numberOfChannels, sampleRate: DENOISE_RATE });
  const found: string[] = [];
  const hum = recipe.hum === 'auto' ? humFrequency(buf.getChannelData(0), DENOISE_RATE) : recipe.hum === 'off' ? null : recipe.hum;
  if (hum) found.push(`a ${hum} Hz hum notched out`);
  const speech = recipe.breaths > 0 ? (await speechOf(ctx, asset)).spans : [];
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    let x: Float32Array = buf.getChannelData(ch).slice();
    if (recipe.clipping) { const r = declip(x); x = r.samples; if (!ch && r.runs) found.push(`${r.runs} clipped peak(s) drawn again`); }
    if (recipe.clicks) { const r = declick(x, DENOISE_RATE); x = r.samples; if (!ch && r.clicks) found.push(`${r.clicks} click(s) taken out`); }
    if (hum) x = removeHum(x, DENOISE_RATE, hum);
    if (recipe.wind) x = reduceWind(x, DENOISE_RATE);
    if (recipe.reverb > 0) x = reduceReverb(x, DENOISE_RATE, recipe.reverb);
    if (recipe.noise) {
      const d = await rnnoiseFrames();
      try {
        x = await denoiseChannel(x, d.process, async (done, total) => {
          if (ctx.signal.aborted) throw new Error('stopped');
          ctx.progress?.(ch * total + done, buf.numberOfChannels * total, t('denoise.cleaning'));
          await new Promise((r) => setTimeout(r, 0));
        });
      } finally { d.free(); }
    }
    if (recipe.breaths > 0 && speech.length) x = lowerBetween(x, DENOISE_RATE, speech, recipe.breaths);
    out.copyToChannel(x as Float32Array<ArrayBuffer>, ch);
  }
  if (recipe.wind) found.push('the wind lowered');
  if (recipe.reverb > 0) found.push('the room\'s reverberation lowered');
  if (recipe.breaths > 0) found.push(speech.length ? `the breaths between sentences down ${recipe.breaths} dB` : 'no sentence heard, so no breath lowered');
  const before = noiseFigures(buf.getChannelData(0), DENOISE_RATE), after = noiseFigures(out.getChannelData(0), DENOISE_RATE);
  if (recipe.noise && before && after) found.push(`its floor from ${before.floorDb} to ${after.floorDb} dBFS, the voice ${before.snr} → ${after.snr} dB above it`);
  const path = await ctx.writeFile(`assets/clean/${asset}.wav`, new Blob([encodeWav(out) as BlobPart], { type: 'audio/wav' }));
  const channels = Array.from({ length: out.numberOfChannels }, (_, c) => out.getChannelData(c));
  return {
    cleanId,
    ops: [
      { op: had ? 'replace' : 'add', path: pointer('assets', cleanId), value: { type: 'audio', src: path, name: `${t('denoise.cleanName')} · ${source.name ?? asset}`, madeBy: [...(recipe.noise ? [RNNOISE] : []), key] } },
      { op: 'add', path: pointer('assets', asset, 'clean'), value: cleanId },
    ],
    text: `${buf.duration.toFixed(1)} s cleaned${found.length ? `: ${found.join('; ')}` : ''}`,
    loudness: integratedLoudness(channels, DENOISE_RATE),
  };
}

/** the voice layer a tool acts on: the one named, the selected one, or the first sound */
function voiceLayer(ctx: ToolContext, wanted?: string): { id: string; layer: Layer; asset: string } {
  const c = compOf(ctx);
  const id = wanted ?? ctx.selection.find((s) => c.layers[s]?.type === 'audio' || c.layers[s]?.type === 'video')
    ?? Object.keys(c.layers).find((s) => c.layers[s].type === 'audio' || c.layers[s].type === 'video');
  const layer: Layer | undefined = id ? c.layers[id] : undefined;
  if (!id || !layer || (layer.type !== 'audio' && layer.type !== 'video')) throw new ToolError('needs-sound', 'a sound or a video layer is expected');
  const asset = String(layer.props?.[layer.type] ?? '');
  if (!ctx.doc.assets[asset]) throw new Error(`${id} plays no file`);
  return { id, layer, asset };
}

interface DenoiseArgs { layer?: string; amount?: number; noise?: boolean; hum?: 'auto' | '50' | '60' | 'off'; clicks?: boolean; clipping?: boolean; reverb?: number; wind?: boolean; breaths?: number }

const denoise: ToolType<DenoiseArgs> = {
  name: 'denoise', title: 'Clean a voice', description: 'takes the background noise out of a voice (a sound or a video layer), and on request repairs it first (plan M8): a mains hum, clicks, clipped peaks, the room\'s reverberation, the wind, the breaths between sentences; the cleaned voice saved beside the original, which stays; the layer plays the two mixed by its Clean voice amount',
  input: {
    type: 'object',
    properties: {
      layer: { type: 'string', format: 'layer', layerType: ['audio', 'video'], title: 'Voice' },
      amount: { type: 'number', minimum: 0.05, maximum: 1, default: 0.85, title: 'Amount', description: 'how much of the cleaned voice plays: 0.85 keeps the voice alive, 1 takes all the noise and some of the life' },
      noise: { type: 'boolean', default: true, title: 'Noise', description: 'the background noise taken out (RNNoise)' },
      hum: { enum: ['auto', '50', '60', 'off'], default: 'off', title: 'Hum', description: 'a mains hum and its harmonics notched out: auto finds 50 or 60 Hz' },
      clicks: { type: 'boolean', title: 'Clicks', description: 'clicks and pops (mouth noises, a cable) drawn again from the sound around them' },
      clipping: { type: 'boolean', title: 'Clipping', description: 'clipped peaks (a voice recorded too loud) drawn again' },
      reverb: { type: 'number', minimum: 0, maximum: 1, title: 'Reverberation', description: 'how much of the room\'s late reverberation is lowered (0.5 for a bare room)' },
      wind: { type: 'boolean', title: 'Wind', description: 'the rumble of wind on the microphone lowered' },
      breaths: { type: 'number', minimum: 0, maximum: 24, title: 'Breaths (dB)', description: 'how far the breaths and the room between sentences are brought down' },
    },
  },
  ai: {
    when: 'a voice recorded outside or in a noisy room (wind, traffic, a fan, a hum) before captions and sound design; the check says when a voice\'s floor is high; a hum, clicks, a clipped or reverberant voice: the repair that fits',
    avoid: 'music, effects, or a voice already clean (a studio recording): it can only lose there; an amount of 1 unless asked',
  },
  async run(a, ctx) {
    const { id, layer, asset } = voiceLayer(ctx, a.layer);
    const amount = Math.min(1, Math.max(0.05, a.amount ?? 0.85));
    const recipe: CleanRecipe = { ...RECIPE, noise: a.noise ?? true, hum: a.hum === '50' ? 50 : a.hum === '60' ? 60 : a.hum ?? 'off', clicks: !!a.clicks, clipping: !!a.clipping, reverb: Math.min(1, Math.max(0, a.reverb ?? 0)), wind: !!a.wind, breaths: Math.min(24, Math.max(0, a.breaths ?? 0)) };
    const done = await cleanVoiceFile(ctx, asset, recipe);
    return {
      ops: [...done.ops, { op: 'add', path: pointer('compositions', ctx.compId, 'layers', id, 'props', 'clean'), value: amount }],
      label: t('denoise.label'), notice: t('denoise.done', { name: layer.name ?? id }),
      text: `${id}: ${done.text}; saved as ${done.cleanId}, the layer plays ${Math.round(amount * 100)} % of it (its Clean voice amount), the original kept.`,
    };
  },
};

/** the studio voice's dynamics: a compressor that keeps the voice level, a de-esser, a limiter */
export function studioDynamics(): Dynamics {
  const d = defaultDynamics();
  d.compressor = { ...d.compressor, on: true, threshold: -22, ratio: 3, attack: 6, release: 120, knee: 6, makeup: 3 };
  d.deesser = { ...d.deesser, on: true, frequency: 6000, threshold: -30, amount: 6 };
  d.limiter = { ...d.limiter, on: true, ceiling: -1 };
  return d;
}
/** the loudness a voice is brought to (LUFS) */
export const STUDIO_LUFS = -16;

const studioVoice: ToolType<{ layer?: string }> = {
  name: 'studio_voice', title: 'Studio voice',
  description: 'a voice made to sound recorded in a studio in one go (plan M8): its file repaired and cleaned (hum found, clicks, clipping, a little of the room, the noise, the breaths down 8 dB), then a clear voice equaliser, a compressor, a de-esser, a limiter and its level at -16 LUFS; what it was before is kept, for the before/after',
  input: { type: 'object', properties: { layer: { type: 'string', format: 'layer', layerType: ['audio', 'video'], title: 'Voice' } } },
  ai: { when: 'a spoken voice (a talk, a voice-over, an interview) that should sound clear and even', avoid: 'music, singing or effects' },
  async run(a, ctx) {
    const { id, layer, asset } = voiceLayer(ctx, a.layer);
    const done = await cleanVoiceFile(ctx, asset, { noise: true, hum: 'auto', clicks: true, clipping: true, reverb: 0.3, wind: false, breaths: 8 });
    const props = layer.props ?? {}, base = pointer('compositions', ctx.compId, 'layers', id, 'props');
    const gainNow = staticValue(props.gain), canLevel = props.gain === undefined || typeof gainNow === 'number';
    const before = { clean: props.clean ?? null, eq: props.eq ?? null, dynamics: props.dynamics ?? null, gain: props.gain ?? null, compress: props.compress ?? null, eqLow: props.eqLow ?? null, eqMid: props.eqMid ?? null, eqHigh: props.eqHigh ?? null };
    // the level after the compressor's makeup: the cleaned voice's loudness, brought to the target
    const gain = done.loudness !== null && Number.isFinite(done.loudness) ? Math.max(-12, Math.min(12, +(STUDIO_LUFS - done.loudness - studioDynamics().compressor.makeup).toFixed(1))) : null;
    const ops: Op[] = [
      ...done.ops,
      { op: 'add', path: `${base}/clean`, value: 1 },
      { op: 'add', path: `${base}/eq`, value: presetBands('clearVoice') },
      { op: 'add', path: `${base}/dynamics`, value: studioDynamics() },
      ...(['compress', 'eqLow', 'eqMid', 'eqHigh'] as const).filter((k) => k in props).map((k): Op => ({ op: 'remove', path: `${base}/${k}` })),
      ...(canLevel && gain !== null ? [{ op: 'add' as const, path: `${base}/gain`, value: gain }] : []),
      { op: 'add', path: `${base}/studioBefore`, value: before },
    ];
    return {
      ops, label: t('voiceStudio.label'), notice: t('voiceStudio.done', { name: layer.name ?? id }),
      text: `${id} as a studio voice: ${done.text}; a clear voice equaliser, a compressor, a de-esser and a limiter${canLevel && gain !== null ? `, its gain ${gain} dB for ${STUDIO_LUFS} LUFS` : ' (its gain moves, so its level is left as it is)'}. What it was before is kept (studioBefore): the inspector compares the two.`,
    };
  },
};

export const DENOISE_TOOLS: ToolType[] = [denoise, studioVoice];
