// The sound of a video, made at authoring time: sounds of the library placed
// on the moments that matter (sfx), sounds written as code (synth), sounds
// made by a provider (generate-sound), the music ducked under a voice (duck),
// a sound kept in the library shared by the projects (sound-keep). Tools of the
// editor's vocabulary: the assistant reaches them with use_tool, the user from
// the / menu. Every sound ends as a file of the project played by an audio
// layer; the mixer of @tramme/render plays it the same in the preview and
// the exports.

import { licenceOf, openverse } from './openverse.ts';
import { audioVector, catalogVectors, clapEntry, clapReady, cosine, fetchClap, packVector, textVector, unpackVector } from './clap.ts';
import { analyseAudio, audioClips, banKey, isAudioAnalysis, keyOf, pitchOf, pointer, scaleOf, searchSounds, soundCues, soundFigures, soundFlaws, staticValue, variantsOf, volumeBlockKeys, type Layer, type MusicKey, type Op, type SoundCue, type SoundEntry, type SoundFigures, type SoundRole, type SoundVisual, type ToolContext, type ToolOutput, type ToolType, ToolError } from '@tramme/core';
import { editorEvaluator } from './evaluator.ts';
import { sampleLayerClock } from './isolated-clock.ts';
import { sandboxedDoc } from './installed.ts';
import { musicCutPlan, type MusicCutPlan } from './music-plan.ts';
import { musicSections } from './music-structure.ts';
import { alignMusicBeats } from './music-alignment.ts';
import { encodeWav, renderSynth, SYNTH_MAX } from '@tramme/render';
import { api } from './api.ts';
import { payFor } from './confirm.ts';
import { clip, freshId, SOUND_GROUP, soundGroupOf, transcriptOfDoc } from './model.ts';
import { speechOf } from './fillers.ts';
import { fitMusicTool } from './music-fit.ts';
import { matchKeyTool } from './music-key.ts';
import { prefs, setPrefs } from './settings.ts';
import { analyses } from './perception.ts';
import { SOUND_PRESETS } from './sound-presets.ts';
import { canvas, caption, drawSpectrogram, drawWave, INK, mark } from './sound-pictures.ts';
import { t } from './i18n/index.ts';

// ── the library ──────────────────────────────────────────────
let shipped: Promise<SoundEntry[]> | null = null;

/** every sound at hand: recorded ones shipped with Tramme, the presets written as code, the user's library */
export async function soundLibrary(): Promise<SoundEntry[]> {
  shipped ??= fetch(new URL('/sounds/catalog.json', location.href)).then((r) => (r.ok ? r.json() : { sounds: [] })).then((j: { sounds: SoundEntry[] }) => j.sounds).catch(() => []);
  const mine = await api.sounds().then((list) => list.flatMap((x) => (x.entry ? [{ ...(x.entry as SoundEntry), source: 'library' as const, file: x.name }] : []))).catch(() => []);
  return [...(await shipped), ...SOUND_PRESETS, ...mine];
}

const fileUrl = (e: SoundEntry) => (e.source === 'library' ? api.soundUrl(e.file!) : new URL(`/sounds/${e.file}`, location.href).href);
const ext = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? 'wav';
const TYPE: Record<string, string> = { mp3: 'audio/mpeg', mpeg: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', webm: 'audio/webm', mp4: 'audio/mp4' };
const extOf = (type: string) => Object.entries(TYPE).find(([, m]) => type.startsWith(m))?.[0] ?? 'wav';

/** what the assistant reads of a sound in a list */
const line = (e: SoundEntry, all: SoundEntry[]) => {
  const n = variantsOf(all, e).length;
  return `- ${e.id}: ${e.title} [${e.kind}] ${e.duration.toFixed(2)} s, lands at ${e.peakAt.toFixed(2)} s${e.loudDb !== undefined ? `, loud ${e.loudDb} dB` : ''}${n > 1 ? `, ${n} variants` : ''}${e.source === 'preset' ? ', written as code' : e.source === 'library' ? ', your library' : ''} (${e.tags.slice(0, 6).join(', ')})`;
};

// ── moments ──────────────────────────────────────────────────
/** a list of times or ids given as an array, a number, or text ("1.5, 3") from the / menu */
const listOf = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : typeof v === 'number' ? [String(v)] : typeof v === 'string' ? v.split(/[\s,;]+/) : []).filter(Boolean);

export const MOMENTS = ['cues', 'heroes', 'cuts', 'moves', 'lands', 'appears', 'now', 'entrances', 'exits', 'markers', 'beats', 'bars'] as const;

/** a time to sound, with what the picture does there when a cue says so */
export interface Moment { t: number; visual?: SoundVisual; weight?: 'hero' | 'support' }

const cueCache = new WeakMap<object, Map<string, SoundCue[]>>();
/** the cues of the composition, read from the timing of its picture (once per document) */
export async function cuesOf(ctx: ToolContext): Promise<SoundCue[]> {
  if (sandboxedDoc(ctx.doc) || prefs.peek().sandboxPreview) {
    const [{ fileProject, requireFileProject }, { preview }, { pluginHost }, { ensureDeclared, ensureSandboxDoc, moduleItemsOf }] = await Promise.all([
      import('./files.ts'), import('./preview.ts'), import('./plugins/index.ts'), import('./plugins/sandbox-draw.ts'),
    ]);
    const project = fileProject(), renderer = preview.renderer;
    if (!renderer) throw new Error('preview is not ready for isolated sound cues');
    const base = new URL(project.docUrl, location.href).href, host = pluginHost(base);
    await ensureDeclared(host, moduleItemsOf(ctx.doc, base));
    requireFileProject(project);
    ensureSandboxDoc(host, { doc: ctx.doc, docUrl: base, loaded: (id) => { try { return renderer.assets.get(id); } catch { return null; } } });
    const cues = await host.soundCues(ctx.compId);
    requireFileProject(project);
    return cues;
  }
  let byComp = cueCache.get(ctx.doc);
  if (!byComp) { byComp = new Map(); cueCache.set(ctx.doc, byComp); }
  let list = byComp.get(ctx.compId);
  if (!list) { list = soundCues(editorEvaluator(ctx.doc, ctx.registry), ctx.compId); byComp.set(ctx.compId, list); }
  return list;
}

/** the cue words: which cues each one names */
const CUE_WORDS: Record<string, (c: SoundCue) => boolean> = {
  cues: () => true, heroes: (c) => c.weight === 'hero', moves: (c) => c.kind === 'move', lands: (c) => c.kind === 'land', appears: (c) => c.kind === 'appear',
};

/**
 * Composition times named by the document, on its frames: numbers as they
 * are; the cues of the picture (cues, heroes, moves, lands, appears: what the
 * animation does, see the cues tool); cuts (where the picture changes, between
 * video layers, and the shots found by the shots tool); now (the editor's
 * time); entrances and exits of layers (the ones given, or every visible layer
 * not a sound); markers; beats and bars (of a music analysed by the beats
 * tool, where its layer plays it). A moment from a cue carries what it
 * underlines and its weight.
 */
export async function momentsOf(ctx: ToolContext, at: unknown, on: unknown, layers: unknown): Promise<Moment[]> {
  const c = ctx.doc.compositions[ctx.compId], fps = c.fps;
  const found: Moment[] = listOf(at).map(Number).filter(Number.isFinite).map((t) => ({ t }));
  const push = (times: number[]) => found.push(...times.map((t) => ({ t })));
  const words = listOf(on).map((w) => w.toLowerCase());
  const named = listOf(layers).filter((id) => c.layers[id]);
  const visual = (Object.entries(c.layers) as [string, Layer][]).filter(([id, l]) => (named.length ? named.includes(id) : l.type !== 'audio' && l.visible !== false));
  const cued = async (keep: (x: SoundCue) => boolean) => found.push(...(await cuesOf(ctx)).filter((x) => keep(x) && (!named.length || named.includes(x.layer))).map((x) => ({ t: x.t, visual: x.kind, weight: x.weight })));
  // where a layer plays a file: composition times of a time in that file (at the layer's speed, once per turn of a loop)
  const playing = (asset: string) => (Object.entries(c.layers) as [string, Layer][]).filter(([, l]) => (l.type === 'audio' || l.type === 'video') && staticValue(l.props?.[l.type]) === asset).map(([id]) => id);
  const inFile = async (asset: string, fileTimes: number[]) => (await Promise.all(playing(asset).map(async (id) =>
    (await sampleLayerClock(ctx, id, [], fileTimes)).moments.flat(),
  ))).flat();
  const read = words.some((w) => ['cuts', 'beats', 'bars'].includes(w)) ? await analyses(ctx) : () => undefined;
  const assets = Object.keys(ctx.doc.assets);
  for (const w of words) {
    if (CUE_WORDS[w]) await cued(CUE_WORDS[w]);
    else if (w === 'now') push([ctx.time]);
    else if (w === 'entrances') push(visual.map(([, l]) => l.in ?? 0).filter((x) => named.length || x > 0));
    else if (w === 'exits') push(visual.map(([, l]) => l.out ?? c.duration).filter((x) => x < c.duration));
    else if (w === 'markers') push((c.markers ?? []).map((m) => m.t));
    else if (w === 'cuts') {
      await cued((x) => x.kind === 'cut');
      push((Object.values(c.layers) as Layer[]).filter((l) => l.type === 'video').map((l) => l.in ?? 0).filter((x) => x > 0));
      for (const id of assets.filter((a) => a.startsWith('shots-'))) {
        const s = read(id) as { source?: string; cuts?: number[] } | undefined;
        if (s?.source && Array.isArray(s.cuts)) push(await inFile(s.source, s.cuts));
      }
    } else if (w === 'beats' || w === 'bars') {
      for (const id of assets.filter((a) => a.startsWith('analysis-'))) {
        const a = read(id);
        if (isAudioAnalysis(a) && a.source) push(await inFile(a.source, w === 'bars' ? a.downbeats : a.beats));
      }
    } else throw new Error(`unknown moment "${w}": ${MOMENTS.join(', ')}, or times in seconds`);
  }
  // one moment a frame, the one a cue describes first
  const byFrame = new Map<number, Moment>();
  for (const m of found) {
    const f = Math.round(m.t * fps), had = byFrame.get(f);
    if (f < 0 || f / fps >= c.duration) continue;
    if (!had || (!had.visual && m.visual)) byFrame.set(f, { ...m, t: +(f / fps).toFixed(4) });
  }
  return [...byFrame.values()].sort((a, b) => a.t - b.t);
}

// ── a sound in the project, placed ───────────────────────────
interface ProjectSound { asset: string; ops: Op[]; figures: SoundFigures; reload: string[] }

/** a file kept under assets/sounds/ and declared as an audio asset (replaced when made again); `made`: what made it, or where it comes from and its license */
async function keepFile(ctx: ToolContext, name: string, data: Blob, title: string, figures: SoundFigures, made?: unknown): Promise<ProjectSound> {
  const slug = name.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 56) || 'sound';
  const asset = `sound-${slug}`;
  const path = await ctx.writeFile(`assets/sounds/${slug}.${extOf(data.type)}`, data);
  if (made) await ctx.writeFile(`assets/sounds/${slug}.sound.json`, JSON.stringify(made, null, 1));
  const had = !!ctx.doc.assets[asset];
  return { asset, figures, reload: had ? [asset] : [], ops: [{ op: had ? 'replace' : 'add', path: pointer('assets', asset), value: { type: 'audio', src: path, name: title } }] };
}

/** the measures of a sound file: decoded the way the mixer will */
export async function measure(data: Blob): Promise<{ buffer: AudioBuffer; figures: SoundFigures }> {
  const buffer = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await data.arrayBuffer());
  return { buffer, figures: soundFigures(channelsOf(buffer), buffer.sampleRate) };
}

export const channelsOf = (b: AudioBuffer) => Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c));
const wavBlob = (b: AudioBuffer) => new Blob([encodeWav(b) as BlobPart], { type: 'audio/wav' });

/** Match the existing beats tool's mono 16 kHz input using the browser's resampler. */
async function mono16k(buffer: AudioBuffer): Promise<Float32Array> {
  const rate = 16000;
  const ctx = new OfflineAudioContext(1, Math.max(1, Math.ceil(buffer.duration * rate)), rate);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(ctx.destination);
  source.start();
  return (await ctx.startRendering()).getChannelData(0);
}
async function generatedAnalysis(buffer: AudioBuffer) {
  const rate = 16000, mono = await mono16k(buffer);
  return { ...analyseAudio(mono, rate), key: keyOf(mono, rate) };
}
const generatedBeats = async (buffer: AudioBuffer) => (await generatedAnalysis(buffer)).beats;

/** a sound of the library brought into the project: its file copied (with where it comes from and its license), or its code rendered */
async function bring(ctx: ToolContext, e: SoundEntry): Promise<ProjectSound> {
  if (e.code) {
    const buffer = await renderSynth(e.code, { duration: e.duration, signal: ctx.signal });
    return keepFile(ctx, e.id, wavBlob(buffer), e.title, soundFigures(channelsOf(buffer), buffer.sampleRate), { code: e.code, duration: e.duration, from: e.id });
  }
  const asset = `sound-${e.id}`.slice(0, 64);
  const figures: SoundFigures = { duration: e.duration, peakAt: e.peakAt, peakDb: e.peakDb ?? 0, loudDb: e.loudDb ?? 0, rmsDb: 0, start: 0, end: e.duration };
  if (ctx.doc.assets[asset]) return { asset, figures, ops: [], reload: [] };
  return keepFile(ctx, e.id, await fileOf(e, ctx.signal), e.title, figures, creditOf(e));
}

/** the file of a recorded sound of the library, typed by its extension */
async function fileOf(e: SoundEntry, signal?: AbortSignal): Promise<Blob> {
  const r = await fetch(fileUrl(e), { signal });
  if (!r.ok) throw new Error(`sound ${e.id} not found (HTTP ${r.status})`);
  const blob = await r.blob();
  return new Blob([blob], { type: TYPE[ext(e.file!)] ?? blob.type });
}

/** where a sound of the library comes from, kept beside its file for the credits */
const creditOf = (e: SoundEntry) => ({ from: e.id, title: e.title, ...(e.license ? { license: e.license } : {}), ...(e.author ? { author: e.author } : {}), ...(e.url ? { url: e.url } : {}) });

/** sounds whose moment is their start: music, voices, beds, jingles */
const FROM_START = new Set(['music', 'voice', 'ambience', 'sting']);
/** the bus of a kind of sound (effects are the default) */
const ROLE: Record<string, SoundRole> = { music: 'music', voice: 'voice', ambience: 'ambience' };
/** each sound stacked on a hero comes this much under the one before (dB) */
const STACK_DB = 4;

interface Placement { asset: string; title: string; figures: SoundFigures; kind: string }

/** the group the sounds are kept in, at the bottom of the stack; made the first time */
function soundGroup(ctx: ToolContext, taken: Record<string, unknown>, ops: Op[]): string {
  const found = soundGroupOf(ctx.doc.compositions[ctx.compId]);
  if (found) return found;
  const id = freshId(taken, 'sound');
  taken[id] = true;
  ops.push({ op: 'add', path: pointer('compositions', ctx.compId, 'layers', id), value: { type: 'group', name: SOUND_GROUP, children: [] } });
  ops.push({ op: 'add', path: pointer('compositions', ctx.compId, 'order', 0), value: id });
  return id;
}

/**
 * Audio layers playing each sound so its moment falls on each moment: the
 * moment it lands on (a hit, the pass of a whoosh, the top of a riser), or
 * its start for music and voices. Each entry of `sounds` is a stack played
 * together, peaks aligned, each layer 4 dB under the one before (a hero:
 * hit+boom); several entries alternate (variants), and rates vary a little
 * when one sound repeats, so it does not sound copied. A moment from a cue
 * gives the layer what it underlines and its weight. The layers go in the
 * Sound group.
 */
export const CUE_SHIFT: Record<string, number> = { tap: -0.06, click: -0.011, tick: -0.011, key: -0.011, ui: -0.011, whoosh: 0.037, swish: 0.037, transition: 0.037 };

export function tuneTo(midi: number, scale: number[]): number {
  const note = ((Math.round(midi) % 12) + 12) % 12;
  for (let distance = 0; distance <= 2; distance++) {
    if (scale.includes((note + distance) % 12)) return distance;
    if (scale.includes((note - distance + 12) % 12)) return -distance;
  }
  return 0;
}

export function place(ctx: ToolContext, sounds: Placement[][], moments: Moment[], o: { gain: number; rate?: number; keepPitch?: boolean; align?: 'peak' | 'start'; vary: boolean; weight?: 'hero' | 'support'; tuned?: number | ((moment: Moment, sound: Placement) => number | undefined) }): { ops: Op[]; layers: string[] } {
  const c = ctx.doc.compositions[ctx.compId], taken: Record<string, unknown> = { ...c.layers };
  const ops: Op[] = [], layers: string[] = [];
  if (!moments.length) return { ops, layers };
  const group = soundGroup(ctx, taken, ops);
  moments.forEach((m, i) => {
    const stack = sounds[i % sounds.length];
    const weight = o.weight ?? m.weight;
    stack.forEach((s, k) => {
      const tuned = typeof o.tuned === 'function' ? o.tuned(m, s) : o.tuned;
      const nudge = tuned === undefined && o.vary && sounds.length === 1 && moments.length > 1 ? 1 + ((((i * 0.618034) % 1) - 0.5) * 0.08) : 1;
      const rate = +((o.rate ?? 1) * nudge * (tuned === undefined ? 1 : 2 ** (tuned / 12))).toFixed(o.keepPitch || tuned !== undefined ? 4 : 3);
      const align = o.align ?? (FROM_START.has(s.kind) ? 'start' : 'peak');
      const cueShift = align === 'peak' ? CUE_SHIFT[s.kind] ?? 0 : 0;
      const lead = (align === 'peak' ? s.figures.peakAt : 0) / rate;
      let at = m.t + cueShift - lead, start = 0;
      if (at < 0) { start = -at * rate; at = 0; }
      const out = Math.min(c.duration, at + (s.figures.duration - start) / rate);
      if (out <= at) return;
      const id = freshId(taken, s.asset.replace(/^sound-/, 'sfx-'));
      taken[id] = true;
      layers.push(id);
      const props: Record<string, unknown> = { audio: s.asset, start: +start.toFixed(4), gain: +(o.gain - STACK_DB * k).toFixed(1) };
      if (rate !== 1) props.rate = rate;
      if (o.keepPitch && tuned === undefined && rate !== 1) props.keepPitch = true;
      if (ROLE[s.kind]) props.role = ROLE[s.kind];
      if (weight === 'hero') props.weight = 'hero';
      if (m.visual) props.visual = m.visual;
      if (cueShift !== 0) props.cueShift = cueShift;
      ops.push({ op: 'add', path: pointer('compositions', ctx.compId, 'layers', id), value: { type: 'audio', name: `${s.title} · ${m.t.toFixed(2)} s`, in: +at.toFixed(4), out: +out.toFixed(4), props } });
      ops.push({ op: 'add', path: pointer('compositions', ctx.compId, 'layers', group, 'children', '-'), value: id });
    });
  });
  return { ops, layers };
}

// ── the bed makes room for a hero ────────────────────────────
/** the music and ambience layers: the bed the effects sound over */
const bedLayers = (ctx: ToolContext) => audioClips(ctx.doc, ctx.compId).filter((x) => x.role === 'music' || x.role === 'ambience').map((x) => x.layerId);

/**
 * Keys written into an animated property of layers, over spans: the value it
 * had at each span's edges kept, the keys inside a span replaced. How a stop
 * before a hero and a build into it are written over a ducking already there.
 */
type BedSpan = { from: number; to: number; keys: (base: (t: number) => number) => { t: number; v: number }[] };
type BedSampler = (addresses: string[], times: number[]) => Promise<unknown[][]>;

async function bedSamples(ctx: ToolContext, addresses: string[], times: number[]): Promise<unknown[][]> {
  if (!sandboxedDoc(ctx.doc) && !prefs.peek().sandboxPreview) {
    const ev = editorEvaluator(ctx.doc, ctx.registry);
    return addresses.map((address) => times.map((at) => ev.value(address, at, ctx.compId)));
  }
  const [{ fileProject, requireFileProject }, { preview }, { pluginHost }, { ensureDeclared, ensureSandboxDoc, moduleItemsOf }] = await Promise.all([
    import('./files.ts'), import('./preview.ts'), import('./plugins/index.ts'), import('./plugins/sandbox-draw.ts'),
  ]);
  const project = fileProject(), renderer = preview.renderer;
  if (!renderer) throw new Error('preview is not ready for isolated sound evaluation');
  const base = new URL(project.docUrl, location.href).href, host = pluginHost(base);
  await ensureDeclared(host, moduleItemsOf(ctx.doc, base));
  requireFileProject(project);
  ensureSandboxDoc(host, { doc: ctx.doc, docUrl: base, loaded: (id) => { try { return renderer.assets.get(id); } catch { return null; } } });
  const rows: unknown[][] = [];
  for (let i = 0; i < addresses.length; i += 16) {
    rows.push(...await host.evaluateSeries(addresses.slice(i, i + 16), times, ctx.compId));
    requireFileProject(project);
  }
  return rows;
}

/** Sample the existing bed level before writing a stop or build over it. */
export async function shapeOps(ctx: ToolContext, ids: string[], prop: string, spans: BedSpan[], rest: number, sample: BedSampler = (addresses, times) => bedSamples(ctx, addresses, times)): Promise<Op[]> {
  const c = ctx.doc.compositions[ctx.compId];
  if (!ids.length || !spans.length) return [];
  const wanted = new Set<number>();
  for (const s of spans) {
    wanted.add(s.from); wanted.add(s.to);
    for (const key of s.keys((at) => { wanted.add(at); return 0; })) wanted.add(key.t);
  }
  const times = [...wanted].sort((a, b) => a - b);
  if (times.length > 512 || ids.length * times.length > 4096 || times.some((at) => !Number.isFinite(at))) throw new Error('too many sound bed samples');
  const values = await sample(ids.map((id) => `${id}.${prop}`), times);
  if (values.length !== ids.length || values.some((row) => !Array.isArray(row) || row.length !== times.length)) throw new Error('invalid sound bed samples');
  return ids.flatMap((id) => {
    const l = c.layers[id];
    if (!l) return [];
    const row = values[ids.indexOf(id)];
    const base = (t: number) => { const v = row[times.indexOf(t)]; return typeof v === 'number' && Number.isFinite(v) ? v : rest; };
    const raw = l.props?.[prop] as { $k?: { t: number; v: number }[] } | number | undefined;
    let keys = (typeof raw === 'object' && raw?.$k ? raw.$k : []).map((k) => ({ ...k }));
    const added: { t: number; v: number }[] = [];
    for (const s of spans) {
      added.push({ t: +s.from.toFixed(3), v: base(s.from) }, ...s.keys(base).map((k) => ({ t: +k.t.toFixed(3), v: +k.v.toFixed(2) })), { t: +s.to.toFixed(3), v: base(s.to) });
      keys = keys.filter((k) => k.t < s.from || k.t > s.to);
    }
    const merged = [...keys, ...added].sort((a, b) => a.t - b.t).filter((k, i, all) => i === 0 || k.t > all[i - 1].t);
    return [{ op: l.props?.[prop] === undefined ? 'add' : 'replace', path: pointer('compositions', ctx.compId, 'layers', id, 'props', prop), value: { $k: merged } } as Op];
  });
}

/** a dead stop before each moment: the bed falls 24 dB over the 0.4 s before it, so the hit lands in silence, and comes back after */
const stopOps = (ctx: ToolContext, times: number[]) => shapeOps(ctx, bedLayers(ctx), 'gain', times.map((t) => ({
  from: Math.max(0, t - 0.4), to: t + 0.35, keys: (base) => [{ t: t - 0.05, v: base(t - 0.4) - 24 }, { t, v: base(t - 0.4) - 24 }],
})), 0);

/** a build into each moment: the bed thins out (its low end cut, 40 to 300 Hz) over the 2 s before it, whole again right after */
const buildOps = (ctx: ToolContext, times: number[]) => shapeOps(ctx, bedLayers(ctx), 'lowCut', times.map((t) => ({
  from: Math.max(0, t - 2), to: t + 0.05, keys: (base) => [{ t: Math.max(0, t - 2) + 0.01, v: Math.max(40, base(t - 2)) }, { t: t - 0.01, v: Math.max(300, base(t)) }],
})), 0);

const ALIGN = { enum: ['peak', 'start'], title: 'Align', description: 'peak: the moment the sound lands on falls on the time (hits, whooshes, risers); start: its beginning does (music, voices, jingles)' };
const PLACING = {
  at: { type: ['array', 'number', 'string'], title: 'At (s)', description: 'composition times, e.g. [1.2, 3.5] or "1.2, 3.5"' },
  on: { type: 'string', title: 'On', description: `moments named by the document, comma separated: ${MOMENTS.join(', ')} (cues, heroes, moves, lands, appears: what the animation does, see the cues tool)` },
  layers: { type: ['array', 'string'], format: 'layer', title: 'Layers', description: 'whose cues, entrances or exits (every visible layer when empty)' },
  gain: { type: 'number', minimum: -40, maximum: 12, title: 'Volume (dB)', description: 'the level of the Sound settings by default (-8 dB unless changed): under a voice or music; the mix tool balances it against the bed' },
  align: ALIGN,
};

/** where a tool places its sound: the moments asked for; none asked, nowhere (the sound only joins the project) */
const timesOf = (ctx: ToolContext, input: { at?: unknown; on?: unknown; layers?: unknown }) => momentsOf(ctx, input.at, input.on, input.layers);

const placedText = (p: { layers: string[] }, moments: Moment[]) => (p.layers.length ? `Placed at ${moments.map((m) => `${m.t.toFixed(2)}${m.visual ? ` (${m.weight === 'hero' ? 'hero ' : ''}${m.visual})` : ''}`).join(', ')} s (layers ${p.layers.join(', ')}).` : 'Not placed (no time given): the asset is in the project, place it with at or on.');

// ── what a sound looks like ──────────────────────────────────
/** its waveform, the moment it lands on marked: the assistant cannot hear, it reads this */
function waveform(buffer: AudioBuffer, figures: SoundFigures, label: string): string {
  const W = 720, H = 150, { el, g } = canvas(W, H);
  drawWave(g, buffer.getChannelData(0), 0, 20, W, H - 24);
  mark(g, (figures.peakAt / Math.max(1e-6, figures.duration)) * W, 0, H, INK.hero);
  caption(g, `${label} · ${figures.duration.toFixed(2)} s · lands at ${figures.peakAt.toFixed(2)} s · peak ${figures.peakDb} dB · loud ${figures.loudDb} dB`, 8, 14);
  return el.toDataURL('image/png');
}

/** a sound of the library as samples: its file decoded, or its code rendered */
/** a sound of the library decoded (or, written as code, made): its waveform, its measures, a thumbnail of the library (plan F1.2) */
export async function samplesOf(e: SoundEntry, signal?: AbortSignal): Promise<AudioBuffer> {
  if (e.code) return renderSynth(e.code, { duration: e.duration, signal });
  return (await measure(await fileOf(e, signal))).buffer;
}

/** candidates side by side, each its waveform over its spectrogram, the moment it lands on marked: how the assistant picks one */
async function soundSheet(ctx: ToolContext, entries: SoundEntry[]): Promise<string> {
  const W = 380, H = 190, cols = 2, rows = Math.ceil(entries.length / cols), { el, g } = canvas(W * cols, H * rows);
  for (const [i, e] of entries.entries()) {
    const x = (i % cols) * W, y = Math.floor(i / cols) * H;
    const b = await samplesOf(e, ctx.signal).catch(() => null);
    caption(g, `${e.id}`, x + 6, y + 13, INK.text, '600 11px system-ui, sans-serif');
    if (!b) { caption(g, 'could not be read', x + 6, y + 30, INK.faint); continue; }
    const d = b.getChannelData(0);
    drawWave(g, d, x + 4, y + 18, W - 8, 52);
    drawSpectrogram(g, d, b.sampleRate, x + 4, y + 74, W - 8, H - 80);
    mark(g, x + 4 + (e.peakAt / Math.max(1e-6, b.duration)) * (W - 8), y + 18, H - 24, INK.hero);
  }
  return el.toDataURL('image/png');
}

const figuresText = (f: SoundFigures) => `${f.duration.toFixed(2)} s, lands at ${f.peakAt.toFixed(2)} s, sound from ${f.start.toFixed(2)} to ${f.end.toFixed(2)} s, peak ${f.peakDb} dBFS, loud ${f.loudDb} dBFS (average ${f.rmsDb})`;

// ── the tools ────────────────────────────────────────────────
/** kinds a recording always beats code for: a hit, a click, a whoosh written as code sounds cheap */
const RECORDED_FIRST = new Set(['impact', 'hit', 'boom', 'thump', 'tap', 'click', 'tick', 'pop', 'whoosh', 'swish', 'transition', 'ui', 'key']);

export function musicKeyAt(ctx: ToolContext, time: number, read: (id: string) => unknown): MusicKey | null {
  for (const clip of audioClips(ctx.doc, ctx.compId)) {
    if (clip.role !== 'music' || time < clip.at || time >= clip.at + clip.duration) continue;
    const analysis = read(`analysis-${clip.asset}`);
    if (isAudioAnalysis(analysis) && analysis.key) return analysis.key;
  }
  return null;
}

const sfx: ToolType<{ query?: string; meaning?: boolean; sound?: string; at?: unknown; on?: string; layers?: unknown; gain?: number; rate?: number; vary?: boolean; tune?: boolean; align?: 'peak' | 'start'; weight?: 'hero' | 'support'; stop?: boolean; build?: boolean }> = {
  name: 'sfx', title: 'Sound effects', description: 'searches the sound library (recorded sounds, sounds written as code, your own) and places a sound on moments of the video, its hit on the frame; a hero stacks sounds and makes the bed stop before it',
  input: {
    type: 'object',
    properties: {
      query: { type: 'string', title: 'Search', description: 'what it should sound like, in English or French: "metal hit heavy", "whoosh", "riser", "click", "glitch", "logo sting", « choc métallique »' },
      meaning: { type: 'boolean', title: 'By meaning', description: 'also search by what the sound means (closer to a description), with the CLAP model: downloaded once, its weight told and its progress shown, only when this is asked; used anyway once it is in the cache' },
      sound: { type: 'string', title: 'Sound', description: 'id of a sound found by a search, to place it; several joined with + play together, peaks aligned, each 4 dB under the one before (a hero: "boom-id+hit-id", a soft one: "thump-id+tap-id")' },
      ...PLACING,
      rate: { type: 'number', minimum: 0.25, maximum: 4, title: 'Speed', description: 'under 1 lower and longer, over 1 higher and shorter' },
      vary: { type: 'boolean', title: 'Vary', description: 'alternate its variants on repeated moments (as the Sound settings say by default)' },
      tune: { type: 'boolean', title: 'Tune', description: 'match a pitched effect to the analysed music key when one plays under it (yes by default)' },
      weight: { enum: ['hero', 'support'], title: 'Weight', description: 'hero: one of the few moments the film is built around; the cues say it by default' },
      stop: { type: 'boolean', title: 'Stop before', description: 'the music and ambience fall 24 dB over the 0.4 s before each moment, so a hero lands in silence' },
      build: { type: 'boolean', title: 'Build', description: 'the music thins out (its low end cut) over the 2 s before each moment, into a hero' },
    },
  },
  ai: {
    when: 'to give the video its sound. Read the cues first (cues tool), then sound the cuts with a whoosh or transition, the lands with a thump or tap, the appears with a pop or click, the moves with a swish; the heroes with a stack (sound "a+b") and stop. Search (query): the list says when each lands and how loud, the sheet shows each waveform and spectrogram: reject a clip with two events in it, a steady noise, clicks inside a whoosh, clean sine lines on a physical sound. Then place one (sound, with at or on)',
    avoid: 'a hit, a click or a whoosh written as code when a recording exists; meme sounds; a sound on every element; two hits at the same instant; sounds louder than the voice. After placing, balance them (mix) and check',
  },
  async run({ query, meaning, sound, at, on, layers, gain = prefs.peek().effectsDb, rate, vary = prefs.peek().varySounds, tune = true, align, weight, stop, build }, ctx) {
    const all = await soundLibrary();
    if (!sound) {
      // the words first, at once (in English or French); the meaning only when its model is here, or asked for and fetched with its progress (plan C14)
      const words = query ?? '', ready = await clapReady('text');
      if (words && meaning && !ready) await fetchClap((loaded, total) => ctx.progress?.(loaded, total, t('sound.fetchingModel', { mb: clapEntry().mb })));
      const text = words && (ready || meaning) ? await textVector(words, { download: !!meaning }) : null;
      const catalog = text ? await catalogVectors() : new Map<string, Float32Array>();
      const hits = searchSounds(all, words, { limit: 15, banned: new Set(prefs.peek().bannedSounds),
        ...(text ? { meaning: (e: SoundEntry) => {
          try { const vector = e.clap ? unpackVector(e.clap) : catalog.get(e.id); return vector ? cosine(text, vector) : null; } catch { return null; }
        } } : {}),
      });
      // recordings first for what code makes cheap, unless code is asked for
      const found = /synth|code/i.test(query ?? '') ? hits : [...hits.filter((e) => !(e.code && RECORDED_FIRST.has(e.kind))), ...hits.filter((e) => e.code && RECORDED_FIRST.has(e.kind))];
      if (!found.length) return { text: `No sound for "${query}"${!text ? ` by its words (a search by meaning needs the ${clapEntry().mb} MB CLAP model: offer it, then search with meaning: true)` : ''}. Kinds in the library: ${[...new Set(all.map((e) => e.kind))].join(', ')}. Or find recordings (sound-find), write one with the synth tool, or have one made with generate-sound.`, notice: t('sound.nothingFound') };
      const sheet = await soundSheet(ctx, found.slice(0, 6)).catch(() => null);
      return {
        text: [`Sounds for "${query ?? ''}" (${all.length} in the library), found by ${text ? 'their words and their meaning' : 'their words (name, kind, tags)'}:`, ...found.map((e) => line(e, all)), 'Place one: sfx with sound (its id, or ids joined with + for a stack) and at (times) or on (cues, heroes, cuts, moves, lands, appears, entrances, exits, markers, beats, bars, now). Its variants alternate on repeated moments.', ...(query && found.length < 3 ? ['Few sounds here: find recordings (sound-find) before writing one.'] : []), ...(query && !text ? [`A search by meaning finds sounds by what they mean rather than their words; it needs the CLAP model (${clapEntry().mb} MB, downloaded once into this browser): offer it to the user and, if they agree, search again with meaning: true.`] : [])].join('\n'),
        ...(sheet ? { images: [{ url: sheet, caption: t('sound.sheet') }] } : {}),
        notice: t('sound.foundN', { n: found.length }),
      };
    }
    const ids = sound.split('+').map((s) => s.trim()).filter(Boolean);
    const entries = ids.map((id) => all.find((x) => x.id === id) ?? null);
    const missing = ids.filter((_, i) => !entries[i]);
    if (missing.length) throw new Error(`no sound ${missing.map((m) => `"${m}"`).join(', ')} in the library: search first (query)`);
    const moments = await timesOf(ctx, { at, on, layers });
    const read = tune && moments.length ? await analyses(ctx) : () => undefined;
    const keys = moments.map((m) => musicKeyAt(ctx, m.t, read));
    // one stack per variant: a single sound alternates its variants, a stack stays as asked
    const picks: SoundEntry[][] = ids.length === 1 && vary && moments.length > 1 ? variantsOf(all, entries[0]!).slice(0, Math.max(1, moments.length)).map((e) => [e]) : [entries as SoundEntry[]];
    const brought = new Map<string, ProjectSound>();
    for (const e of picks.flat()) if (!brought.has(e.id)) brought.set(e.id, await bring(ctx, e));
    const pitches = new Map<string, number>();
    if (tune && ids.length === 1 && entries[0]!.kind !== 'music' && keys.some(Boolean)) {
      for (const e of picks.flat()) {
        if (pitches.has(brought.get(e.id)!.asset)) continue;
        const pitch = await samplesOf(e, ctx.signal).then((b) => pitchOf(channelsOf(b)[0], b.sampleRate)).catch(() => null);
        if (pitch) pitches.set(brought.get(e.id)!.asset, pitch.midi);
      }
    }
    const tuned = pitches.size ? (moment: Moment, sound: Placement) => { const key = musicKeyAt(ctx, moment.t, read), midi = pitches.get(sound.asset); return key && midi !== undefined ? tuneTo(midi, scaleOf(key)) : undefined; } : undefined;
    const stacks = picks.map((stack) => stack.map((e) => ({ asset: brought.get(e.id)!.asset, title: e.title, figures: brought.get(e.id)!.figures, kind: e.kind })));
    const placed = place(ctx, stacks, moments, { gain, rate, align, vary, weight, tuned });
    // the bed makes room: on every moment asked for, or on the heroes among them
    const room = moments.filter((m) => (weight ?? m.weight) === 'hero' || (weight === undefined && !m.weight)).map((m) => m.t);
    const bed = [...(stop ? await stopOps(ctx, room) : []), ...(build ? await buildOps(ctx, room) : [])];
    const title = entries.map((e) => e!.title).join(' + ');
    return {
      ops: [...[...brought.values()].flatMap((b) => b.ops), ...placed.ops, ...bed], reload: [...brought.values()].flatMap((b) => b.reload), label: title,
      text: `${title}${picks.length > 1 ? ` (${picks.length} variants)` : ''}: ${placedText(placed, moments)} Gain ${gain} dB.${tuned && keys[0] ? ` Tuned each pitched variant within 2 st to ${['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'][keys[0].tonic]} ${keys[0].mode}.` : ''}${bed.length ? ` The bed ${[stop && 'stops', build && 'builds'].filter(Boolean).join(' and ')} before ${room.length} moment(s).` : stop || build ? ' No music or ambience layer to stop or build.' : ''} Balance it against the bed with the mix tool.`,
      notice: t('sound.placed', { name: title, n: placed.layers.length }),
    };
  },
};

const soundBan: ToolType<{ sound: string; undo?: boolean }> = {
  name: 'sound-ban', title: 'Ban a sound', description: 'removes a sound and all variants of its family from future library searches; undo brings them back',
  input: { type: 'object', properties: {
    sound: { type: 'string', title: 'Sound', description: 'id of the rejected sound' },
    undo: { type: 'boolean', title: 'Undo', description: 'allow this family in searches again' },
  }, required: ['sound'] },
  ai: { when: 'the user rejects a sound, or a sound keeps coming back wrong', avoid: 'banning a whole kind' },
  async run({ sound, undo = false }) {
    const all = await soundLibrary(), entry = all.find((e) => e.id === sound);
    if (!entry) throw new Error(`no sound "${sound}" in the library`);
    const key = banKey(entry), banned = new Set(prefs.peek().bannedSounds);
    if (undo) banned.delete(key); else banned.add(key);
    setPrefs({ bannedSounds: [...banned] });
    return { text: undo ? t('sound.unbanText', { name: entry.title, key }) : t('sound.banText', { name: entry.title, key }), notice: undo ? t('sound.unbanned', { name: entry.title }) : t('sound.banned', { name: entry.title }) };
  },
};

const synth: ToolType<{ name: string; code: string; duration: number; seed?: number; at?: unknown; on?: string; layers?: unknown; gain?: number; align?: 'peak' | 'start' }> = {
  name: 'synth', title: 'Write a sound', description: 'makes a sound from Web Audio code (oscillators, noise, filters, envelopes), saves it in the project and places it; answers with its waveform and measures',
  input: {
    type: 'object',
    properties: {
      name: { type: 'string', title: 'Name', description: 'lower case, e.g. "logo-whoosh"; the same name makes the sound again' },
      code: { type: 'string', title: 'Code', description: 'body of an async function (ctx, kit): ctx is an OfflineAudioContext (stereo, 48 kHz, `duration` long); connect to ctx.destination and start the sources. kit: duration, seed, random() (seeded), noise(color?, seconds?) (white, pink, brown; a source to start), env(param, [[t, v], …], "linear" | "exp"). The result is brought to a -1 dBFS peak.' },
      duration: { type: 'number', minimum: 0.05, maximum: SYNTH_MAX, title: 'Length (s)' },
      seed: { type: 'integer', title: 'Seed', description: 'another seed, another take of the same code' },
      ...PLACING,
    },
    required: ['name', 'code', 'duration'],
  },
  ai: {
    when: 'when no sound of the library fits: a sound in the rhythm of the music, a tone in its key, a riser of an exact length, a designed logo sound. Start from a preset of the library (search "synth": its code is the example), look at the waveform, adjust',
    avoid: 'a sound the library has (search it first); long music (find or generate it)',
    example: { name: 'logo-whoosh', duration: 0.9, code: "const n = kit.noise('pink'), f = ctx.createBiquadFilter(); f.type = 'bandpass'; kit.env(f.frequency, [[0, 300], [0.5, 2500], [0.9, 500]], 'exp'); const g = ctx.createGain(); kit.env(g.gain, [[0, 0.001], [0.5, 1], [0.9, 0.001]], 'exp'); n.connect(f).connect(g).connect(ctx.destination); n.start(0);", on: 'entrances' },
  },
  async run({ name, code, duration, seed = 1, at, on, layers, gain = prefs.peek().effectsDb, align }, ctx) {
    const buffer = await renderSynth(code, { duration, seed, signal: ctx.signal });
    const figures = soundFigures(channelsOf(buffer), buffer.sampleRate);
    const kept = await keepFile(ctx, name, wavBlob(buffer), name, figures, { code, duration, seed });
    const times = await timesOf(ctx, { at, on, layers });
    const placed = place(ctx, [[{ asset: kept.asset, title: name, figures, kind: 'synth' }]], times, { gain, align, vary: false });
    return {
      ops: [...kept.ops, ...placed.ops], reload: kept.reload, label: `Sound ${name}`,
      text: `Sound "${name}" saved as asset ${kept.asset}: ${figuresText(figures)}. ${placedText(placed, times)}`,
      images: [{ url: waveform(buffer, figures, name), caption: name }],
      notice: t('sound.written', { name }),
    };
  },
};

/** what the user is asked to pay for, in their words */
const KIND_LABEL: Record<'sfx' | 'music' | 'voice', () => string> = { sfx: () => t('sound.kindSfx'), music: () => t('sound.kindMusic'), voice: () => t('sound.kindVoice') };

/** The same film reading shown on demand and used before a paid music call. */
export async function filmMusicPlan(ctx: ToolContext): Promise<MusicCutPlan> {
  const c = ctx.doc.compositions[ctx.compId];
  const [cuts, markers] = await Promise.all([momentsOf(ctx, undefined, 'cuts', undefined), momentsOf(ctx, undefined, 'markers', undefined)]);
  const heroes = (await cuesOf(ctx)).filter((cue) => cue.weight === 'hero');
  return musicCutPlan(Math.max(3, c.duration), c.fps, [
    ...cuts.map(({ t }) => ({ t, kind: 'cut' as const })),
    ...markers.map(({ t }) => ({ t, kind: 'marker' as const })),
    ...heroes.map(({ t }) => ({ t, kind: 'hero' as const })),
  ]);
}

export const musicPlanTool: ToolType = {
  name: 'music-plan', title: 'Read the cut for music', description: 'reads film length, cuts, markers and hero moments; finds a beat grid before asking for music',
  ai: { when: 'before asking a provider to write music for the current cut; read the selected tempo and which cuts actually land on its beats', avoid: 'claiming every cut aligns when the reported count is lower, or requesting a paid music generation merely to inspect the film' },
  run: async (_input, ctx) => {
    const plan = await filmMusicPlan(ctx);
    return { text: JSON.stringify(plan), notice: plan.tempo == null ? t('sound.musicPlanUnset', { cuts: plan.cuts.length }) : t('sound.musicPlanReady', { cuts: plan.cuts.length, aligned: plan.aligned, tempo: plan.tempo }) };
  },
};

const generateSound: ToolType<{ kind: 'sfx' | 'music' | 'voice'; prompt: string; name?: string; duration?: number; voice?: string; style?: string; provider?: string; at?: unknown; on?: string; layers?: unknown; gain?: number; align?: 'peak' | 'start'; keep?: boolean }> = {
  name: 'generate-sound', title: 'Have a sound made', description: 'has a provider make a sound effect, a music bed or a voice-over (the server\'s keys), saves it in the project with what made it and places it',
  input: {
    type: 'object',
    properties: {
      kind: { enum: ['sfx', 'music', 'voice'], title: 'Kind', description: 'sfx or music for anything described (a riser, a beat that builds, a whoosh); voice only for words to be said aloud, exactly as written' },
      prompt: { type: 'string', title: 'Prompt', description: 'sfx and music: what it sounds like ("deep cinematic boom with a long tail", "calm lo-fi piano bed, 80 bpm"); voice: the text to say' },
      name: { type: 'string', title: 'Name', description: 'of the file, lower case' },
      duration: { type: 'number', minimum: 0.5, maximum: 600, title: 'Length (s)', description: 'sfx up to 30 s; music from 3 s' },
      voice: { type: 'string', title: 'Voice', description: 'voice-over: a voice of the provider, as the voices tool lists it (ElevenLabs: its id; Gemini: Kore, Puck, Charon…; OpenAI: alloy, coral, sage…)' },
      style: { type: 'string', title: 'Style', description: 'voice-over: how it is said ("warm and calm", "energetic"); with ElevenLabs v4 or v3 it becomes an audio tag, an accent included ("said warmly in a Beninese French accent", "whispers")' },
      provider: { enum: ['elevenlabs', 'openai', 'gemini', 'hydracept'], title: 'Provider', description: 'voice-over: the one of the Sound settings by default; otherwise the first one the server has a key for' },
      ...PLACING,
      keep: { type: 'boolean', title: 'Keep in the library', description: 'also keep it in the library shared by the projects' },
    },
    required: ['kind', 'prompt'],
  },
  ai: {
    when: 'when the library and code cannot do it: a music bed, a voice-over, a realistic sound (rain, crowd, a car door). It costs money on the provider: one sound per need, not drafts',
    avoid: 'music under a voice without ducking it (duck); a voice-over text the user did not approve',
  },
  async run({ kind, prompt, name, duration, voice, style, provider, at, on, layers, gain, align, keep }, ctx) {
    // what to make, and in words, before anything is asked or spent
    if (!kind || !KIND_LABEL[kind]) throw new ToolError('needs-choice', `generate-sound: kind is one of ${Object.keys(KIND_LABEL).join(', ')}`);
    if (!prompt?.trim()) throw new ToolError('needs-prompt', 'generate-sound: say what to make (prompt)');
    const p = prefs.peek();
    // a voice-over in the voice chosen in the settings, unless the call names one
    if (kind === 'voice') {
      provider ??= p.voiceProvider === 'auto' ? undefined : p.voiceProvider;
      voice ??= p.voice || undefined;
    }
    // the ElevenLabs voice model of the settings (the newest by default); the others have one model
    const model = kind === 'voice' && p.voiceModel ? p.voiceModel : undefined;
    // Read the picture and shape the provider's sections before asking to spend a generation.
    const film = kind === 'music' ? await filmMusicPlan(ctx) : null;
    if (film && duration === undefined) duration = film.duration;
    const plan = film ? musicSections({ ...film, duration: duration! }, prompt) : undefined;
    // it costs money: the user says yes first, or the turn's allowance does (Sound settings)
    const paid = await payFor(t('sound.paidTitle'), t('sound.paidText', { kind: KIND_LABEL[kind](), prompt: clip(prompt, 140) }), t('sound.paidYes'), 'use the library or synth', 1, kind);
    const made = await api.generate({ kind, prompt, duration, voice, style, model, provider, plan }, ctx.signal);
    paid(made.provider);
    const times = await timesOf(ctx, { at, on: on ?? (at === undefined ? 'now' : undefined), layers });
    const { buffer, figures } = await measure(made.blob);
    // an effect or a bed that talks is refused before it enters the project; another try is the user's to pay for
    const said = kind === 'voice' ? null : await (await import('./spoken.ts')).speechIn(await mono16k(buffer), prompt);
    if (said) throw new Error(`${t('sound.talks', { kind: KIND_LABEL[kind]() })} Heard: "${clip(said, 140)}" (${made.provider}, ${made.model}). Do not generate again unless the user asks: it costs money. Offer the library (sfx, music-find) or synth.`);
    const musicAlignment = film ? alignMusicBeats(film, await generatedBeats(buffer), times[0]?.t ?? 0) : null;
    const label = name ?? `${kind}-${prompt.toLowerCase().split(/\s+/).slice(0, 4).join('-')}`;
    const record = { kind, prompt, provider: made.provider, model: made.model, voice: made.voice, style, duration,
      ...(film ? { music: { tempo: film.tempo, sectionPlan: plan, requestMode: made.provider === 'elevenlabs' ? 'composition_plan' : 'prompt_bed', beatCheck: musicAlignment } } : {}) };
    const kept = await keepFile(ctx, label, made.blob, label, figures, record);
    const placed = place(ctx, [[{ asset: kept.asset, title: label, figures, kind: kind === 'sfx' ? 'sfx' : kind }]], times, { gain: gain ?? (kind === 'music' ? p.musicDb : kind === 'voice' ? 0 : p.effectsDb), rate: musicAlignment?.rate, keepPitch: musicAlignment?.keepPitch, align, vary: false });
    if (keep) await keepInLibrary(label, made.blob, { kind: kind === 'sfx' ? 'sfx' : kind, title: label, tags: prompt.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2).slice(0, 8), figures, prompt, provider: made.provider });
    return {
      ops: [...kept.ops, ...placed.ops], reload: kept.reload, label: `Sound ${label}`,
      text: `${kind} made by ${made.provider} (${made.model}${made.voice ? `, voice ${made.voice}` : ''}), saved as asset ${kept.asset} with its prompt: ${figuresText(figures)}. ${placedText(placed, times)}${film ? ` Film read: ${film.cuts.length} cuts, ${film.aligned} on the proposed ${film.tempo ?? 'unset'} BPM grid.` : ''}${musicAlignment ? ` Heard beats: ${musicAlignment.before}/${musicAlignment.total} cuts within one frame before correction, ${musicAlignment.after}/${musicAlignment.total} after${musicAlignment.keepPitch ? ` a pitch-preserving ${musicAlignment.rate.toFixed(4)}× speed change` : ' no speed change'}.` : ''}${keep ? ' Kept in the library.' : ''}${kind === 'music' ? ' Duck it under a voice with duck.' : ''}`,
      images: [{ url: waveform(buffer, figures, label), caption: label }],
      notice: t('sound.made', { name: label, provider: made.provider, model: made.model }),
    };
  },
};

/** a sound kept in the library shared by the projects, with its description */
async function keepInLibrary(title: string, data: Blob, d: { kind: string; title: string; tags: string[]; figures: SoundFigures; prompt?: string; provider?: string } & Pick<SoundEntry, 'license' | 'author' | 'url'>): Promise<SoundEntry> {
  const id = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 56) || 'sound';
  const file = `${id}.${extOf(data.type)}`;
  const vector = typeof caches === 'undefined' ? null : await measure(data).then(({ buffer }) => audioVector(buffer)).catch(() => null);
  const entry: SoundEntry = {
    id: `mine-${id}`, title: d.title, kind: d.kind, tags: d.tags, source: 'library', file,
    duration: d.figures.duration, peakAt: d.figures.peakAt, peakDb: d.figures.peakDb, loudDb: d.figures.loudDb,
    ...(d.prompt ? { prompt: d.prompt.slice(0, 400) } : {}), ...(d.provider ? { provider: d.provider } : {}),
    ...(d.license ? { license: d.license } : {}), ...(d.author ? { author: d.author } : {}), ...(d.url ? { url: d.url } : {}),
    ...(vector ? { clap: packVector(vector) } : {}),
  };
  await api.soundPut(file, data, entry);
  return entry;
}

const soundKeep: ToolType<{ asset: string; title?: string; kind?: string; tags?: unknown }> = {
  name: 'sound-keep', title: 'Keep a sound in the library', description: 'copies a sound of this project into the library shared by the projects, described so a search finds it',
  input: {
    type: 'object',
    properties: {
      asset: { type: 'string', format: 'asset', assetType: 'audio', title: 'Sound' },
      title: { type: 'string', title: 'Title' },
      kind: { type: 'string', title: 'Kind', description: 'impact, whoosh, riser, click, sting, music, voice…' },
      tags: { type: ['array', 'string'], title: 'Tags', description: 'words it is found by' },
    },
    required: ['asset'],
  },
  ai: { when: 'the user wants to reuse a sound (their brand sting, a sound they made) in other projects', avoid: 'a sound whose licence forbids reuse' },
  async run({ asset, title, kind = 'sfx', tags }, ctx) {
    const a = ctx.doc.assets[asset];
    if (!a || a.type !== 'audio') throw new ToolError('needs-sound', `${asset} is not a sound of this project`);
    const r = await fetch(ctx.assetUrl(asset), { signal: ctx.signal });
    if (!r.ok) throw new Error(`file not found: ${a.src}`);
    const blob = await r.blob(), typed = new Blob([blob], { type: TYPE[ext(a.src)] ?? blob.type });
    const { figures } = await measure(typed);
    const name = title ?? a.name ?? asset;
    const { file } = await keepInLibrary(name, typed, { kind, title: name, tags: listOf(tags), figures });
    return { text: `Sound ${asset} kept in the library as ${file} (${kind}); other projects find it with sfx.`, notice: t('sound.kept', { name }) };
  },
};

const duck: ToolType<{ layers?: unknown; under?: string; voice?: unknown; depth?: number; attack?: number; release?: number; lead?: number }> = {
  name: 'duck', title: 'Duck under the voice', description: 'lowers music or ambience while someone speaks and brings it back between sentences (an animated volume); where the voice is heard comes from its transcript, or, with none, from the voice detector listening to the voice layers (any language)',
  input: {
    type: 'object',
    properties: {
      layers: { type: ['array', 'string'], format: 'layer', title: 'Layers', description: 'the sounds to lower (every audio layer that is not the voice by default)' },
      under: { type: 'string', format: 'asset', assetType: 'json', title: 'Transcript', description: 'the transcript of the voice (the one of the edit by default)' },
      voice: { type: ['array', 'string'], format: 'layer', title: 'Voice', description: 'the layers that speak, listened to when there is no transcript (plan M5): the sound layers whose role is voice by default' },
      depth: { type: 'number', minimum: -40, maximum: -1, title: 'Depth (dB)', description: 'the depth of the Sound settings by default (-12 dB unless changed)' },
      attack: { type: 'number', minimum: 0.02, maximum: 2, title: 'Down in (s)', description: '0.15 by default' },
      release: { type: 'number', minimum: 0.05, maximum: 4, title: 'Back in (s)', description: '0.5 by default' },
      lead: { type: 'number', minimum: 0, maximum: 1, title: 'Ahead (s)', description: 'how long before the voice the music is already down (0 by default: down as the first word starts)' },
    },
  },
  ai: { when: 'music or an ambience plays under someone speaking: always, so the voice stays clear; no transcript is needed', avoid: 'a film with no voice; ducking the voice itself' },
  async run({ layers, under, voice, depth = prefs.peek().duckDb, attack = 0.15, release = 0.5, lead = 0 }, ctx) {
    const c = ctx.doc.compositions[ctx.compId];
    const voiceId = listOf(voice).length ? undefined : under ?? transcriptOfDoc(ctx.doc);
    if (!voiceId) return duckBy(await heardSpeech(ctx, listOf(voice)), { layers, depth, attack, release, lead }, ctx);
    const tr = await ctx.transcript(voiceId);
    // composition times of the speech: the edit's transcript is in composition time, a file's goes through its layers
    const source = tr.source && !tr.keeps ? tr.source : null;
    const toComp = (s: number) => {
      if (!source) return [s];
      return (Object.values(c.layers) as Layer[]).filter((l) => (l.type === 'audio' || l.type === 'video') && staticValue(l.props?.[l.type]) === source).flatMap((l) => {
        const at = (l.in ?? 0) + (s - Number(staticValue(l.props?.start) ?? 0));
        return at >= (l.in ?? 0) && at < (l.out ?? c.duration) ? [at] : [];
      });
    };
    // sentences: words closer than 0.6 s make one stretch of speech
    const spans: [number, number][] = [];
    for (const w of tr.words) {
      for (const s of toComp(w.s)) {
        const e = s + (w.e - w.s), last = spans.at(-1);
        if (last && s - last[1] < 0.6 && s >= last[0]) last[1] = Math.max(last[1], e);
        else spans.push([s, e]);
      }
    }
    spans.sort((a, b) => a[0] - b[0]);
    if (!spans.length) throw new Error('no speech from this transcript in the current composition: place the voice here or choose the composition that contains it before ducking');
    const voiceLayers = new Set((Object.entries(c.layers) as [string, Layer][]).filter(([, l]) => source && staticValue(l.props?.[l.type]) === source).map(([id]) => id));
    return duckBy({ spans, voices: voiceLayers, by: voiceId }, { layers, depth, attack, release, lead }, ctx);
  },
};

/**
 * Where the voice layers speak, in composition time (plan M5): each one's
 * file listened to by the voice detector (Silero, the sound's energy
 * without it), its spans placed where the layer plays them, words closer
 * than 0.6 s one stretch.
 */
async function heardSpeech(ctx: ToolContext, asked: string[]): Promise<{ spans: [number, number][]; voices: Set<string>; by: string }> {
  const c = ctx.doc.compositions[ctx.compId];
  const ids = asked.length ? asked : (Object.entries(c.layers) as [string, Layer][]).filter(([, l]) => (l.type === 'audio' || l.type === 'video') && staticValue(l.props?.role) === 'voice').map(([id]) => id);
  if (!ids.length) throw new ToolError('no-voice', 'no voice to listen to and no transcript: give the voice layers (voice), set a sound\'s role to voice, or read a transcript first');
  const spans: [number, number][] = [];
  let by = '';
  for (const id of ids) {
    const l = c.layers[id];
    if (!l || (l.type !== 'audio' && l.type !== 'video')) throw new ToolError('needs-sound', `${id} is not a sound layer`);
    const asset = staticValue(l.props?.[l.type]);
    if (typeof asset !== 'string') continue;
    const heard = await speechOf(ctx, asset);
    by = heard.by;
    const start = Number(staticValue(l.props?.start) ?? 0) || 0, rate = Number(staticValue(l.props?.rate) ?? 1) || 1, lin = l.in ?? 0, lout = l.out ?? c.duration;
    for (const s of heard.spans) {
      const a = Math.max(lin, lin + (s.from - start) / rate), b = Math.min(lout, lin + (s.to - start) / rate);
      if (b > a) spans.push([a, b]);
    }
  }
  spans.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const s of spans) { const last = merged.at(-1); if (last && s[0] - last[1] < 0.6) last[1] = Math.max(last[1], s[1]); else merged.push([...s]); }
  if (!merged.length) throw new Error('no speech heard in the voice layers');
  return { spans: merged, voices: new Set(ids), by: by || 'the voice detector' };
}

/** the sounds lowered under the stretches of speech: a volume block on their track, or keys on their own gain */
function duckBy(heard: { spans: [number, number][]; voices: Set<string>; by: string }, o: { layers?: unknown; depth: number; attack: number; release: number; lead: number }, ctx: ToolContext): ToolOutput {
    const { spans, voices: voiceLayers } = heard, { layers, depth, attack, release, lead } = o, voiceId = heard.by;
    const c = ctx.doc.compositions[ctx.compId];
    const targets = listOf(layers).length ? listOf(layers) : (Object.entries(c.layers) as [string, Layer][]).filter(([id, l]) => l.type === 'audio' && !voiceLayers.has(id)).map(([id]) => id);
    if (!targets.length) throw new Error('no sound to duck: give its layers');
    const ops: Op[] = [], writtenTracks = new Set<string>();
    for (const id of targets) {
      const l = c.layers[id];
      if (!l || (l.type !== 'audio' && l.type !== 'video')) throw new ToolError('needs-sound', `${id} is not a sound layer`);
      const trackIndex = c.tracks?.findIndex((track) => track.id === l.track && track.kind === 'audio' && !track.bus && !track.locked) ?? -1;
      const blockKeys = trackIndex >= 0 ? spans.map(([start, end]) => volumeBlockKeys(Math.max(0, start - lead), end, depth, attack, release, c.duration)) : [];
      if (trackIndex >= 0 && blockKeys.every((keys) => keys !== null)) {
        const track = c.tracks![trackIndex];
        if (writtenTracks.has(track.id)) continue;
        writtenTracks.add(track.id);
        const blocks = [...(track.volumeBlocks ?? [])];
        let n = 1;
        for (const keys of blockKeys) {
          while (blocks.some((block) => block.id === `dip-${n}`)) n++;
          blocks.push({ id: `dip-${n++}`, keys: keys! });
        }
        if (track.duckUnder) ops.push({ op: 'remove', path: pointer('compositions', ctx.compId, 'tracks', trackIndex, 'duckUnder') });
        ops.push({ op: 'add', path: pointer('compositions', ctx.compId, 'tracks', trackIndex, 'volumeBlocks'), value: blocks });
        continue;
      }
      // the layer's own gain (a voice played with its cleaned copy has its share taken back)
      const clip = audioClips(ctx.doc, ctx.compId).find((x) => x.layerId === id);
      const base = Number((clip?.gainDb ?? 0) - (clip?.share ?? 0));
      const keys: { t: number; v: number }[] = [];
      for (const [s0, e] of spans) {
        const s = Math.max(0, s0 - lead), down = Math.max(0, s - attack), up = e + release;
        if (keys.length && keys.at(-1)!.t >= down) keys.splice(-1, 1);
        else keys.push({ t: +down.toFixed(3), v: base });
        keys.push({ t: +s.toFixed(3), v: base + depth }, { t: +e.toFixed(3), v: base + depth }, { t: +up.toFixed(3), v: base });
      }
      keys.sort((a, b) => a.t - b.t);
      ops.push({ op: l.props?.gain === undefined ? 'add' : 'replace', path: pointer('compositions', ctx.compId, 'layers', id, 'props', 'gain'), value: { $k: keys } });
    }
    return {
      ops, label: 'Ducking',
      text: `Ducked ${targets.join(', ')} by ${depth} dB under ${spans.length} stretch(es) of speech (${voiceId}), down in ${attack} s${lead ? ` and ${lead} s ahead` : ''}, back in ${release} s; the volume is a curve on each sound, to drag in the timeline.`,
      notice: t('sound.ducked', { n: spans.length }),
    };
}

const voices: ToolType<{ provider?: string; search?: string; language?: string; accent?: string; gender?: string; age?: string }> = {
  name: 'voices', title: 'Voices', description: "lists the voices a voice-over can take: the account's and the shared library's for ElevenLabs (filtered by language, accent, gender, age), the fixed sets of OpenAI and Gemini",
  input: {
    type: 'object',
    properties: {
      provider: { enum: ['elevenlabs', 'openai', 'gemini', 'hydracept'], title: 'Provider', description: 'the one of the Sound settings by default' },
      search: { type: 'string', title: 'Search', description: 'words of its name or description: "narrator", "warm", "deep"' },
      language: { type: 'string', title: 'Language', description: 'ISO code: fr, en, es…' },
      accent: { type: 'string', title: 'Accent', description: '"african", "parisian", "british"…' },
      gender: { enum: ['male', 'female', 'neutral'], title: 'Gender' },
      age: { enum: ['young', 'middle_aged', 'old'], title: 'Age' },
    },
  },
  ai: {
    when: 'before a voice-over, to choose its voice yourself (language, accent, tone of the brief) rather than asking the user for an id; then pass its id as voice to generate-sound',
    avoid: 'asking the user for a voice id: pick one that fits and say which',
  },
  async run({ provider, ...filters }, ctx) {
    const p = prefs.peek();
    provider ??= p.voiceProvider === 'auto' ? undefined : p.voiceProvider;
    const list = await api.voices({ provider, ...filters }, ctx.signal);
    if (!list.length) return { text: `No voice for ${JSON.stringify(filters)}: loosen the filters (accent first), or search other words.`, notice: t('sound.noVoice') };
    const say = (v: (typeof list)[number]) => `- ${v.id}: ${v.name} [${v.source}]${[v.language, v.accent, v.gender, v.age].filter(Boolean).length ? ` ${[v.language, v.accent, v.gender, v.age].filter(Boolean).join(', ')}` : ''}${v.description ? ` — ${clip(v.description, 120)}` : ''}`;
    return {
      text: [`${list.length} voices of ${list[0].provider}:`, ...list.slice(0, 40).map(say), 'Pass the id as voice to generate-sound; with ElevenLabs v4 or v3, say the accent and tone in style too.'].join('\n'),
      notice: t('sound.voicesN', { n: list.length }),
    };
  },
};

/** what sounds right on each kind of cue: where a search starts */
const FITS: Record<SoundVisual, string> = {
  cut: 'whoosh or transition (or a reverse peaking on the cut)',
  move: 'swish or short whoosh, on its fastest frame',
  land: 'thump, tap or soft hit, as it comes to rest',
  appear: 'pop, click or tap; a chime for a reveal',
};

const cues: ToolType<{ layers?: unknown }> = {
  name: 'cues', title: 'Cues of the picture', description: 'reads the moments the sound lands on from the timing of the animation: cuts, moves at their fastest, landings, appearances, and the heroes among them (about one in four seconds)',
  input: { type: 'object', properties: { layers: { type: ['array', 'string'], format: 'layer', title: 'Layers', description: 'only the cues these layers make' } } },
  ai: {
    when: 'first, before placing any effect: the sound follows the picture\'s own timing, never typed times. Sound the cues that matter (all the heroes, the cuts, a few lands and appears), then place with on: heroes, cuts, moves, lands, appears or cues (with layers to narrow)',
    avoid: 'a sound on every cue: about one support sound a second at most, never two hits on the same frame',
  },
  async run({ layers }, ctx) {
    const c = ctx.doc.compositions[ctx.compId], named = listOf(layers);
    const list = (await cuesOf(ctx)).filter((x) => !named.length || named.includes(x.layer));
    if (!list.length) return { text: 'No cue: nothing moves, appears or cuts in the picture. Place sounds on times (at) or markers.', notice: t('sound.noCue') };
    const heroes = list.filter((x) => x.weight === 'hero').length;
    const name = (id: string) => (id && c.layers[id] ? c.layers[id].name ?? id : 'the frame');
    return {
      text: [
        `${list.length} cues (${heroes} hero) over ${c.duration} s, read from the animation:`,
        ...list.map((x) => `- ${x.t.toFixed(2)} s ${x.weight === 'hero' ? 'HERO ' : ''}${x.kind}: ${name(x.layer)} (strength ${x.strength})`),
        'What fits: ' + (Object.entries(FITS) as [SoundVisual, string][]).map(([k, v]) => `${k}: ${v}`).join('; ') + '. A hero: a stack (sfx sound "boom+hit" hard, "thump+tap" soft) with stop. No riser or long whoosh swelling into the reveal unless the brief or the music asks for one: it is the stock sound of machine-made films.',
      ].join('\n'),
      notice: t('sound.cuesN', { n: list.length, heroes }),
    };
  },
};

/** the free recordings of Openverse (Freesound, CC0 or CC BY): found, judged, the good ones kept with their credit. */
export const MATCH_MIN = 0.2;
export const soundMatch = (query: Float32Array | null, audio: Float32Array | null): boolean => !query || !audio || cosine(query, audio) >= MATCH_MIN;
const soundFind: ToolType<{ query: string; kind?: string; count?: number; meaning?: boolean }> = {
  name: 'sound-find', title: 'Find recordings', description: 'searches free recordings (CC0 or CC BY from Freesound, through Openverse) for what the library lacks, judges each one (two events in one clip, a steady noise, clicks, a clipped take) and keeps the good ones in your library with their credit',
  input: {
    type: 'object',
    properties: {
      query: { type: 'string', title: 'Search', description: 'what it sounds like, as a sound designer would tag it: "wood tap", "paper swish", "deep boom"' },
      kind: { type: 'string', title: 'Kind', description: 'impact, whoosh, riser, click, tap, pop, thump, boom, chime, ambience…: how it is judged and found later' },
      count: { type: 'integer', minimum: 1, maximum: 8, title: 'How many', description: '4 by default' },
      meaning: { type: 'boolean', title: 'By meaning', description: 'judge each recording by what it sounds like with the CLAP model: downloaded once, its weight told and its progress shown, only when this is asked; used anyway once it is in the cache' },
    },
    required: ['query'],
  },
  ai: {
    when: 'when the library has no good recording for a cue (a material, a texture, a real whoosh): find some, look at the sheet, then place one with sfx (its id starts with mine-)',
    avoid: 'writing a hit or a whoosh as code instead; meme sounds',
  },
  async run({ query, kind = 'sfx', count = 4, meaning }, ctx) {
    const found = await openverse('audio', { q: query, license: 'cc0,by', source: 'freesound', page_size: '20' }, ctx.signal) as { id: string; title: string; url: string; license?: string; license_version?: string; duration?: number; creator?: string; foreign_landing_url?: string; tags?: { name: string }[] }[];
    // short sounds only: a motion effect, not a recording session
    const short = found.filter((x) => x.url && (x.duration ?? 0) > 0 && (x.duration ?? 0) <= 12000);
    const kept: SoundEntry[] = [], refused: string[] = [];
    // the model that hears the recordings: when it is here, or fetched now because it was asked (plan C14)
    if (meaning && !(await clapReady('text') && await clapReady('audio'))) await fetchClap((loaded, total) => ctx.progress?.(loaded, total, t('sound.fetchingModel', { mb: clapEntry().mb })));
    const text = await textVector(query, { download: !!meaning });
    const candidates: { title: string; blob: Blob; figures: SoundFigures; license: string; author?: string; url?: string; tags: string[]; similarity: number }[] = [];
    for (const [i, x] of short.entries()) {
      if (!text && candidates.length >= count) break;
      const license = licenceOf(x);
      if (!license) { refused.push(`${x.title} (licence)`); continue; }
      // the recordings listened to out of those to listen to, never past the total (plan C14)
      if (text) ctx.progress?.(i, short.length, x.title); else ctx.progress?.(Math.min(candidates.length, count), count, x.title);
      const res = await fetch(x.url, { signal: ctx.signal }).catch(() => null);
      if (!res?.ok) continue;
      const blob = await res.blob();
      const sound = await measure(new Blob([blob], { type: blob.type || 'audio/mpeg' })).catch(() => null);
      if (!sound) continue;
      const flaws = soundFlaws(channelsOf(sound.buffer), sound.buffer.sampleRate, kind);
      if (flaws.length) { refused.push(`${x.title} (${flaws.join(', ')})`); continue; }
      const vector = text ? await audioVector(sound.buffer, { download: !!meaning }) : null;
      if (!soundMatch(text, vector)) { refused.push(`${x.title} (does not sound like "${query}")`); continue; }
      const title = x.title.replace(/\.(wav|mp3|ogg|flac|m4a|aiff?)$/i, '').slice(0, 60);
      const tags = [...new Set([...query.toLowerCase().split(/\s+/), ...(x.tags ?? []).map((g) => g.name.toLowerCase())])].slice(0, 12);
      candidates.push({ title, blob, figures: sound.figures, license, author: x.creator, url: x.foreign_landing_url, tags, similarity: text && vector ? cosine(text, vector) : 0 });
    }
    candidates.sort((a, b) => b.similarity - a.similarity);
    for (const x of candidates.slice(0, count)) kept.push(await keepInLibrary(x.title, x.blob, { kind, title: x.title, tags: x.tags, figures: x.figures, license: x.license, author: x.author, url: x.url }));
    if (!kept.length) return { text: `No clean recording for "${query}"${refused.length ? ` (refused: ${refused.slice(0, 6).join('; ')})` : ''}. Try other words, or have one made (generate-sound).`, notice: t('sound.nothingFound') };
    const sheet = await soundSheet(ctx, kept).catch(() => null);
    const all = await soundLibrary();
    return {
      text: [`Kept in your library (credited):`, ...kept.map((e) => line(e, all)), ...(refused.length ? [`Refused: ${refused.slice(0, 6).join('; ')}.`] : []), 'Place one with sfx (sound: its id).'].join('\n'),
      ...(sheet ? { images: [{ url: sheet, caption: t('sound.sheet') }] } : {}),
      notice: t('sound.keptN', { n: kept.length }),
    };
  },
};

export function musicCandidate(r: { license?: string; license_version?: string; duration?: number }, min: number, max: number): string | null {
  const seconds = (r.duration ?? 0) / 1000;
  return seconds >= min && seconds <= max ? licenceOf(r) : null;
}

const musicFind: ToolType<{ query: string; count?: number; min?: number; max?: number }> = {
  name: 'music-find', title: 'Find music beds', description: 'finds credited music from Jamendo through the anonymous Openverse search and keeps suitable tracks in your sound library',
  input: { type: 'object', properties: {
    query: { type: 'string', title: 'Search', description: 'the mood, instruments and pace of the music' },
    count: { type: 'integer', minimum: 1, maximum: 6, title: 'How many' },
    min: { type: 'number', minimum: 0, title: 'Shortest (s)' },
    max: { type: 'number', minimum: 0, title: 'Longest (s)' },
  }, required: ['query'] },
  ai: { when: 'a music bed the user does not want generated, or before a paid generation', avoid: 'keeping music with a noncommercial licence' },
  async run({ query, count = 3, min = 20, max = 300 }, ctx) {
    if (min > max) return { text: t('sound.musicRange'), notice: t('sound.nothingFound') };
    let results: Awaited<ReturnType<typeof openverse>>;
    try { results = await openverse('audio', { q: query, license: 'cc0,by', source: 'jamendo', page_size: '20' }, ctx.signal); }
    catch (error) {
      if (ctx.signal.aborted) throw error;
      return { text: t('sound.musicUnavailableText'), notice: t('sound.musicUnavailable') };
    }
    const found = results as { title: string; url?: string; duration?: number; license?: string; license_version?: string; creator?: string; foreign_landing_url?: string; tags?: { name: string }[] }[];
    const kept: SoundEntry[] = [], refused: string[] = [], ops: Op[] = [], reload: string[] = [];
    for (const x of found) {
      if (kept.length >= Math.min(count, 6)) break;
      const license = musicCandidate(x, min, max);
      if (!license) { refused.push(t('sound.musicRejected', { name: x.title })); continue; }
      if (!x.url) continue;
      const response = await fetch(x.url, { signal: ctx.signal }).catch(() => null);
      if (!response?.ok) continue;
      const blob = await response.blob(), measured = await measure(blob).catch(() => null);
      if (!measured) continue;
      const title = x.title.replace(/\.(wav|mp3|ogg|flac|m4a|aiff?)$/i, '').slice(0, 60);
      const tags = [...new Set([...query.toLowerCase().split(/\s+/), ...(x.tags ?? []).map((g) => g.name.toLowerCase())])].slice(0, 12);
      kept.push(await keepInLibrary(title, blob, { kind: 'music', title, tags, figures: measured.figures, license, author: x.creator, url: x.foreign_landing_url }));
      const project = await keepFile(ctx, title, blob, title, measured.figures, { title, license, author: x.creator, url: x.foreign_landing_url });
      ops.push(...project.ops);
      reload.push(...project.reload);
      const analysis = { ...await generatedAnalysis(measured.buffer), source: project.asset };
      const analysisId = `analysis-${project.asset}`.slice(0, 64);
      const path = await ctx.writeFile(`assets/analysis/${project.asset}-analysis.json`, JSON.stringify(analysis));
      const old = ctx.doc.assets[analysisId];
      ops.push({ op: old ? 'replace' : 'add', path: pointer('assets', analysisId), value: { type: 'json', src: path, name: `Analysis · ${title}` } });
      if (old) reload.push(analysisId);
    }
    if (!kept.length) return { text: [t('sound.musicNone', { query }), ...(refused.length ? [t('sound.musicRefused', { list: refused.slice(0, 6).join('; ') })] : [])].join(' '), notice: t('sound.nothingFound') };
    return { ops, reload, text: [t('sound.musicKept', { n: kept.length }), ...kept.map((e) => `- ${e.id}: ${e.title} (${e.license})`), ...(refused.length ? [t('sound.musicRefused', { list: refused.slice(0, 6).join('; ') })] : [])].join('\n'), notice: t('sound.keptN', { n: kept.length }) };
  },
};

/** the records kept beside a picture, a clip or a model: the stock libraries' (beside the file), the providers' (suffixed by what they made) */
const RECORDS = ['.json', '.image.json', '.video.json'];

/** one line per picture, clip or model of the document that was fetched with a licence or made by a provider (a file the user brought is not credited) */
async function fetchedCredits(ctx: ToolContext): Promise<string[]> {
  const lines: string[] = [];
  // the packs' pictures (plan F17.3): the emoji the emoji pack copied in, the icons the icons pack drew
  const emoji = Object.entries(ctx.doc.assets).filter(([, a]) => a.type === 'image' && a.src?.startsWith('assets/emoji/')).map(([id, a]) => a.name ?? id);
  if (emoji.length) lines.push(`- Emoji (${[...new Set(emoji)].join(', ')}): Fluent Emoji Flat, Microsoft, MIT <https://github.com/microsoft/fluentui-emoji>`);
  const icons = new Set(Object.values(ctx.doc.compositions).flatMap((c) => Object.values(c.layers).flatMap((l) => (l.type === 'group' && l.name?.startsWith('icon:') ? [l.name.slice(5)] : []))));
  if (icons.size) lines.push(`- Icons (${[...icons].join(', ')}): Lucide, ISC <https://lucide.dev>`);
  // the effects made by others that a pack brought (the transitions of gl-transitions: plan G2.2), by author and licence
  const credited = new Map<string, Set<string>>();
  for (const c of Object.values(ctx.doc.compositions)) for (const l of [...Object.values(c.layers), { effects: c.effects ?? [] }]) for (const e of l.effects ?? []) {
    const fx = ctx.registry.hasEffect(e.type) ? ctx.registry.effect(e.type) : null;
    if (!fx?.credit) continue;
    const key = `${fx.credit.source ? `${fx.credit.source}, ` : ''}${fx.credit.author}, ${fx.credit.licence}`;
    credited.set(key, (credited.get(key) ?? new Set()).add(fx.title));
  }
  for (const [who, titles] of credited) lines.push(`- ${[...titles].join(', ')}: ${who}`);
  for (const [id, a] of Object.entries(ctx.doc.assets)) {
    if (!['image', 'video', 'model'].includes(a.type) || !a.src || a.src.startsWith('assets/emoji/')) continue;
    for (const suffix of RECORDS) {
      const r = await ctx.readText(a.src.replace(/\.[a-z0-9]+$/i, suffix)).then((s) => (s ? JSON.parse(s) as Record<string, string> : null)).catch(() => null);
      if (!r) continue;
      const name = a.name ?? id;
      if (r.license) lines.push(`- ${name}: ${r.title ?? name}, ${r.author ?? 'unknown author'}, ${r.license}${r.landing ?? r.url ? ` <${r.landing ?? r.url}>` : ''}`);
      else if (r.provider) lines.push(`- ${name}: made by ${r.provider}${r.model ? ` (${r.model})` : ''}`);
      else continue;
      break;
    }
  }
  return lines;
}

const credits: ToolType<Record<string, never>> = {
  name: 'credits', title: 'Credits', description: 'lists where each sound, picture, clip, texture and model of the project comes from and its licence (assets/CREDITS.md, and assets/sounds/CREDITS.md for the sounds), to ship with the video',
  input: { type: 'object', properties: {} },
  ai: { when: 'when the sound is done, before an export: the credits go with the video', avoid: 'leaving out a source whose licence asks for attribution' },
  async run(_, ctx) {
    const c = ctx.doc.compositions[ctx.compId], all = await soundLibrary();
    const assets = [...new Set(audioClips(ctx.doc, ctx.compId).map((x) => x.asset))];
    const lines: string[] = [];
    for (const id of assets) {
      const a = ctx.doc.assets[id];
      // what was kept beside the file when it came in: the library entry, or what made it
      const side = await ctx.readText(a.src.replace(/\.[a-z0-9]+$/i, '.sound.json')).then((s) => (s ? JSON.parse(s) as Record<string, string> : null)).catch(() => null);
      const e = side?.from ? all.find((x) => x.id === side.from) : all.find((x) => `sound-${x.id}`.slice(0, 64) === id);
      const name = a.name ?? id;
      if (side?.provider) lines.push(`- ${name}: made by ${side.provider}${side.model ? ` (${side.model})` : ''}`);
      else if (side?.code || e?.code) lines.push(`- ${name}: written as code (Tramme)`);
      else if (e || side?.license) lines.push(`- ${name}: ${e?.title ?? side?.title ?? name}, ${side?.author ?? e?.author ?? 'unknown author'}, ${side?.license ?? e?.license ?? 'license unknown'}${side?.url ?? e?.url ? ` <${side?.url ?? e?.url}>` : ''}`);
      else lines.push(`- ${name}: brought by the user (${a.src})`);
    }
    const fetched = await fetchedCredits(ctx);
    if (!lines.length && !fetched.length) return { text: 'Nothing to credit: no sound in this composition, no picture, clip, texture, model, icon or emoji fetched with a licence or made by a provider.', notice: t('sound.noCredits') };
    // the sounds as before, beside the sounds; every credit in one file beside the video
    const sounds = `# Sound credits: ${c.name ?? ctx.compId}\n\n${lines.join('\n')}\n`;
    if (lines.length) await ctx.writeFile('assets/sounds/CREDITS.md', sounds);
    const text = `# Credits: ${c.name ?? ctx.compId}\n${lines.length ? `\n## Sounds\n\n${lines.join('\n')}\n` : ''}${fetched.length ? `\n## Pictures, clips, models, icons and emoji\n\n${fetched.join('\n')}\n` : ''}`;
    await ctx.writeFile('assets/CREDITS.md', text);
    return { text: `${text}\nWritten to assets/CREDITS.md.`, notice: t('sound.credits', { n: lines.length + fetched.length }) };
  },
};

export const SOUND_TOOLS: ToolType[] = [cues, sfx, soundBan, soundFind, musicFind, synth, generateSound, musicPlanTool, voices, duck, fitMusicTool, matchKeyTool, soundKeep, credits];
