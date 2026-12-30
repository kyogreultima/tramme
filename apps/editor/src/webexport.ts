// Exports in the browser: a second Renderer (the same engine as the preview,
// on its own hidden canvas) draws each frame; WebCodecs encodes the videos
// (Mediabunny writes MP4 and WebM), gifenc the GIF, fflate zips the PNG
// sequence. The audio layers are mixed in an OfflineAudioContext. Lottie and
// SVG come from @tramme/interop.

import { frameSpan } from './exportspan.ts';
import { ALL_FORMATS, AudioBufferSource, BufferSource as MemorySource, BufferTarget, CanvasSource, EncodedPacketSink, EncodedVideoPacketSource, Input, Mp3OutputFormat, StreamTarget, Mp4OutputFormat, type EncodedPacket, Output, Quality, TextSubtitleSource, UrlSource, VideoSample, VideoSampleSource, WebMOutputFormat, type VideoCodec } from 'mediabunny';
import { encodableAudio, encodableDeep, encodableVideo, encoderKnown, videoCodecsOf } from './encoders.ts';
import { SOUND_ROLES, audioBitrate, bitrateForBytes, DEFAULT_EXPORT_LEVEL, estimateBytes, videoBitrate, type ExportLevel } from '@tramme/core';
import { Evaluator, LayerError, type TrammeDoc, type Registry } from '@tramme/core';
import { drawExact, encodeWav, ExportAudioError, exportFrames, FrameNeverReady, readFrame as readRendered, resampleAudio, GpuLostError, i420p10, mixExportAudio, profileFrameOptions, Renderer, SETTLE_LIMIT, fetchVideoRange, type FrameKind, type RenderProfileName } from '@tramme/render';

import { AVC_FROM_STREAM } from './avc.ts';
import { deviceTarget, keepAwake } from './device.ts';
import { exportSink, zipStream } from './export-sink.ts';
import type { GifDither } from './gif/encoder.ts';
import { platform, tauri } from './tauri.ts';
import type { WebFormat } from './formats.ts';
import { pluginHost } from './plugins/index.ts';
import { blitSandboxFrame, ensureDeclared, ensureSandboxDoc, moduleItemsOf, primeSandboxExports, renderSandboxFrame, sandboxVector } from './plugins/sandbox-draw.ts';
import { prefs } from './settings.ts';
import { sandboxedDoc } from './installed.ts';
import { m, t } from './i18n/index.ts';
import { cuesOf, wavWithCues, withPop } from './sound-sync.ts';
import { sampledFrames, thumbOf, verifyExport, type ExportCheck, type ExportThumb } from './verify-export.ts';
import { openSegments, type SegmentStore } from './export-resume.ts';
import { watermarkStamp } from './watermark-draw.ts';
import { snapshotScene, withSceneCapture } from './webscene-snapshot.ts';
import { api } from './api.ts';
import { addSceneSounds, type SoundProbe } from '@tramme/project';
import { editorRenderer } from './render-options.ts';
import { vectorWithRenderer } from './vector-export.ts';
import { hasCaptions, subtitleFile, subtitleTrack, toVtt, trackLanguage, withoutCaptions, type SubtitleFormat } from '@tramme/interop';

export interface WebExportOptions {
  compId: string;
  registry: Registry;
  /** sub-frames; the composition's motion blur when omitted (overrides the profile's blur) */
  samples?: number;
  /** the render profile (packages/render/src/profiles.ts): the default's when omitted */
  profile?: RenderProfileName;
  /** time of the SVG */
  t?: number;
  /** the SVG's text as outlines, its fonts left out (plan D16) */
  outlineText?: boolean;
  /** the whole film as an animated SVG (a film whose layers only move, turn, scale and fade) */
  animatedSvg?: boolean;
  /** the captions (plan D17): burned in the picture (as before), apart (a file, a track in an MP4 or a WebM, out of the picture), or both */
  subtitles?: { mode: 'burned' | 'separate' | 'both'; format: SubtitleFormat };
  /** set by exportInBrowser: the captions as WebVTT, for the film's own subtitle track */
  subtitleTrack?: { vtt: string; language: string };
  onProgress?: (done: number, total: number, weight?: ExportWeight) => void;
  signal?: AbortSignal;
  /** MP4 and WebM: 10 bits a channel when this browser encodes it (deepCodec), read from the half-float frame */
  depth?: 8 | 10;
  /** [from, to] in seconds: only that part of the film, and of its sound */
  range?: [number, number];
  /** the Tramme logo in a corner of the picture; the plan and the setting decide when it is not given (watermark.ts) */
  watermark?: boolean;
  /** a film for review (plan D18): the project's name and the time burned in along the bottom */
  review?: import('./review-stamp.ts').ReviewBurn;
  /** the project the document belongs to: its web scenes are read from it */
  projectId?: string;
  /** the picture rendered at this scale of the composition (a 1080p film as a 4K or a 640 px file, plan D1); the document is not changed */
  scale?: number;
  /** frames a second of the file, the composition's when omitted; its keys are in seconds, nothing to convert (plan D1) */
  fps?: number;
  /** the encoder is being started (its first answer of the session, plan D2): said before the frames come */
  onPreparing?: () => void;
  /** the film is being read back to be checked (plan D10) */
  onVerifying?: () => void;
  /** encode in software from the start (an export made again after a check found a difference) */
  software?: boolean;
  /** a promise while the export is paused, none otherwise (plan D11): a film ends its segment, the others wait */
  paused?: () => Promise<void> | null;
  /** a film's pause took hold (true) or ended (false) */
  onPaused?: (on: boolean) => void;
  /** the frames are done, the file is being written */
  onWriting?: () => void;
  /** each frame drawn (k from 0): the canvas that drew it, or its straight RGBA */
  onFrame?: (k: number, picture: HTMLCanvasElement | { rgba: Uint8Array; width: number; height: number }) => void;
  /** an export taken up where it stopped (plan D11): its id, and what to keep with its segments */
  resume?: { id: string; job?: unknown };
  /** MP4 and WebM: the quality, a bitrate (plan D3); the highest by default, as before */
  level?: ExportLevel;
  /** the video's bits a second, over the quality's */
  bitrate?: number;
  /** a file of at most this many bytes (a message's limit): the bitrate follows from it */
  maxBytes?: number;
  /** the codec tried first, when this browser encodes it in the container */
  codec?: VideoCodec;
  /** the sound's bits a second, over the quality's */
  audioBitrate?: number;
  /** seconds between key frames (2 by default) */
  keyInterval?: number;
  /** Sound alone (plan D7): WAV at 16, 24 or 32 bits (floats), M4A (AAC) or MP3 where the browser writes it, at 44.1 or 48 kHz; with stems, a file for each kind of sound (voice, music, effects, ambience) beside the mix, all the same length, unmastered */
  sound?: { container: SoundContainer; bits?: 16 | 24 | 32; rate?: 44100 | 48000; stems?: boolean; /** marks to line the files up (plan M14) */ sync?: 'pop' | 'markers' };
  /** a film's sound tracks: the mix, then each stem as a track of its own (plan M14) */
  stemTracks?: boolean;
  /** Animated picture (plan D9): an animated WebP or AVIF, an APNG, a sprite sheet (PNG and JSON); the quality of the lossy ones, the times it plays */
  animated?: { type: AnimatedType; quality?: number; loop?: number };
  /** Image (plan D6): its type and quality (JPEG, WebP, AVIF), or a contact sheet of this many frames across the film */
  image?: { type: ImageType; quality?: number; sheet?: number; maxBytes?: number; leastWidth?: number };
  /** the film without its sound (a website's background, plan D8) */
  mute?: boolean;
  /** GIF: the dithering (plan D5) */
  dither?: GifDither;
  /** GIF: times the film plays, 0 forever */
  loop?: number;
  /** the file the person chose at the click (the system's dialog): written as the export goes (plan D4) */
  picked?: FileSystemFileHandle | null;
}

export interface WebExportResult {
  blob: Blob; ext: string; warnings: string[];
  /** a film's weight as estimated before its frames (plan D3), bytes */
  estimate?: number;
  /** the name of the file the person chose, written already (plan D4) */
  savedAs?: string;
  /** a film read back and set beside the render (plan D10) */
  check?: ExportCheck;
  /** the captions as a file of their own, when they go apart (plan D17) */
  subtitles?: { blob: Blob; ext: string };
}

/** what an export says of the film's weight as it goes: the bytes encoded so far, and the weight it now expects (corrected by the real rate after 60 frames) */
export interface ExportWeight { bytes: number; estimate: number }

/** the layer that stopped an export: which, in which composition, when, and why */
export interface FailedLayer { id: string; name?: string; compId: string; t: number; reason: string;
  /** the file that stopped it (plan D12): every layer using it is left out, and the file with them */
  asset?: string }

/** an export stopped by one layer: its message says which, when and why; the dialog can export again without it */
export class LayerExportError extends Error {
  readonly layer: FailedLayer;
  constructor(layer: FailedLayer) {
    super(t('export.layerFailed', { layer: layer.name || layer.id, time: layer.t.toFixed(2), cause: layer.reason }));
    this.name = 'LayerExportError';
    this.layer = layer;
  }
}

/** the document without a file that cannot be read: the layers using it hidden, their mention of it emptied, the file left out (a copy) */
function withoutAsset(doc: TrammeDoc, assetId: string): TrammeDoc {
  const copy = structuredClone(doc);
  const empty = (v: unknown): unknown => (v === assetId ? null : Array.isArray(v) ? v.map(empty) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, empty(x)])) : v);
  for (const comp of Object.values(copy.compositions)) {
    for (const l of Object.values(comp.layers)) {
      if (!JSON.stringify(l.props ?? {}).includes(`"${assetId}"`)) continue;
      l.visible = false;
      l.props = empty(l.props) as typeof l.props;
    }
  }
  delete copy.assets[assetId];
  return copy;
}

/** the document with one layer hidden, for an export made without it (the document itself is left as it is) */
export function withoutLayer(doc: TrammeDoc, layer: { id: string; compId: string; asset?: string }, fallbackComp: string): TrammeDoc {
  if (layer.asset) return withoutAsset(doc, layer.asset);
  // a failure while drawing does not know its composition: the one being exported, else the first that has the layer
  const compId = doc.compositions[layer.compId]?.layers[layer.id] ? layer.compId
    : doc.compositions[fallbackComp]?.layers[layer.id] ? fallbackComp
      : Object.keys(doc.compositions).find((c) => doc.compositions[c].layers[layer.id]);
  if (!compId) return doc;
  const copy = structuredClone(doc);
  copy.compositions[compId].layers[layer.id].visible = false;
  return copy;
}

const mixAudio = async (r: Renderer, span?: { from: number; to: number }) => {
  try { return await mixExportAudio(r, span); }
  catch (e) { if (e instanceof ExportAudioError) throw new Error(t('export.soundSourceUnreadable', { asset: e.asset }), { cause: e }); throw e; }
};

export type SoundContainer = 'wav' | 'm4a' | 'mp3';

/** a sound in a file of its kind: WAV at its depth, or AAC in an M4A, or MP3 (plan D7) */
async function soundFile(buf: AudioBuffer, container: SoundContainer, bits: 16 | 24 | 32): Promise<Blob> {
  if (container === 'wav') return new Blob([encodeWav(buf, bits) as BlobPart], { type: 'audio/wav' });
  const codec = container === 'mp3' ? 'mp3' : 'aac';
  if (!(await encodableAudio(codec, { numberOfChannels: buf.numberOfChannels, sampleRate: buf.sampleRate }))) throw new Error(t('export.soundCodecMissing', { format: container.toUpperCase() }));
  const target = new BufferTarget();
  const output = new Output({ format: container === 'mp3' ? new Mp3OutputFormat() : new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const audio = new AudioBufferSource({ codec, quality: new Quality({ bitrate: container === 'mp3' ? 256_000 : 192_000 }) });
  output.addAudioTrack(audio);
  await output.start();
  await audio.add(buf);
  await output.finalize();
  return new Blob([target.buffer!], { type: container === 'mp3' ? 'audio/mpeg' : 'audio/mp4' });
}

/** the sound alone: the mix, or the mix and its stems in a ZIP */
async function soundExport(r: Renderer, opts: WebExportOptions, span?: { from: number; to: number }): Promise<WebExportResult> {
  const o = opts.sound ?? { container: 'wav' as const }, bits = o.bits ?? 16, rate = o.rate ?? 48000, ext = o.container;
  const fps = opts.fps ?? r.comp.fps, from = span?.from ?? 0, to = span?.to ?? r.comp.duration;
  const mix = await mixAudio(r, span);
  if (!mix) throw new Error(t('export.noSoundLayerIn'));
  // each file marked the same way to line them up elsewhere (plan M14): a beep before the film, or the markers as cue points
  const file = async (buf: AudioBuffer): Promise<Blob> => {
    let b = await resampleAudio(buf, rate);
    if (o.sync === 'pop') b = bufferOf(withPop(channelsOf(b), b.sampleRate, fps), b.sampleRate);
    const blob = await soundFile(b, o.container, bits);
    if (o.sync !== 'markers' || o.container !== 'wav') return blob;
    return new Blob([wavWithCues(new Uint8Array(await blob.arrayBuffer()), cuesOf(r.comp.markers, from, to, rate)) as BlobPart], { type: 'audio/wav' });
  };
  const warnings = o.sync === 'markers' && o.container !== 'wav' ? [t('export.cuesWavOnly')] : [];
  if (!o.stems) return { blob: await file(mix), ext, warnings };
  const zip = zipStream(null);
  await zip.add(`mix.${ext}`, new Uint8Array(await (await file(mix)).arrayBuffer()));
  for (const role of SOUND_ROLES) {
    const stem = await mixExportAudio(r, span, { only: (c) => c.role === role });
    if (stem) await zip.add(`${role}.${ext}`, new Uint8Array(await (await file(stem)).arrayBuffer()));
  }
  return { blob: await zip.end(), ext: `stems.${ext}.zip`, warnings };
}

const channelsOf = (b: AudioBuffer) => Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i));
function bufferOf(channels: Float32Array[], sampleRate: number): AudioBuffer {
  const out = new AudioBuffer({ length: channels[0].length, numberOfChannels: channels.length, sampleRate });
  channels.forEach((c, i) => out.copyToChannel(c as Float32Array<ArrayBuffer>, i));
  return out;
}

/** the stems as more sound tracks of a film, after the mix (plan M14): one a role heard, named after it */
async function stemTracksOf(r: Renderer, span?: { from: number; to: number }): Promise<{ name: string; buf: AudioBuffer }[]> {
  const out: { name: string; buf: AudioBuffer }[] = [];
  for (const role of SOUND_ROLES) {
    const buf = await mixExportAudio(r, span, { only: (c) => c.role === role });
    if (buf) out.push({ name: t(ROLE_TRACK[role]), buf });
  }
  return out;
}
const ROLE_TRACK: Record<(typeof SOUND_ROLES)[number], string> = { voice: m('export.trackVoice'), music: m('export.trackMusic'), effect: m('export.trackEffects'), ambience: m('export.trackAmbience') };

const cancelled = () => new DOMException(t('export.exportCancelled'), 'AbortError');
const aborted = (signal?: AbortSignal) => { if (signal?.aborted) throw cancelled(); };

/** how long one step of the encoder (a frame, the end of the file) may take before it is taken as stalled */
const ENCODE_LIMIT = 60_000;
export type ImageType = 'png' | 'jpeg' | 'webp' | 'avif';
export type AnimatedType = 'webp' | 'apng' | 'avif' | 'sprites';

/** frames a second at most for an animated picture (a WebP or APNG delay counts in milliseconds; past 30 a picture only grows) */
const ANIMATED_FPS = 30;

/** an animated picture from the film's frames (plan D9) */
async function animatedExport(a: { frames: number; f0: number; fps: number; W: number; H: number; readFrame: (f: number) => Promise<Uint8Array>; opts: WebExportOptions; comp: { background?: unknown } }): Promise<WebExportResult> {
  const { frames, f0, fps, W, H, readFrame, opts } = a, kind = opts.animated?.type ?? 'webp', loop = opts.animated?.loop ?? 0;
  if (kind === 'avif') return animatedAvif(a);
  const step = Math.max(1, Math.round(fps / ANIMATED_FPS)), delay = (1000 * step) / fps, total = Math.ceil(frames / step);
  const { animatedWebp, apng, spriteSheetJson } = await import('./anim/containers.ts');
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!;
  const warnings = step > 1 ? [t('export.animatedFpsDown', { from: fps, to: Math.round(fps / step) })] : [];
  if (kind === 'sprites') {
    // a grid as square as the count allows, at most 8192 px a side (what GPUs load): the frames made smaller if needed
    const cols = Math.ceil(Math.sqrt(total)), rows = Math.ceil(total / cols);
    const k = Math.min(1, 8192 / (cols * W), 8192 / (rows * H)), w = Math.floor(W * k), h = Math.floor(H * k);
    canvas.width = cols * w; canvas.height = rows * h;
    const tmp = document.createElement('canvas'); tmp.width = W; tmp.height = H;
    for (let i = 0, f = f0; i < total; i++, f += step) {
      aborted(opts.signal);
      tmp.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(await readFrame(f)), W, H), 0, 0);
      ctx.drawImage(tmp, (i % cols) * w, Math.floor(i / cols) * h, w, h);
      opts.onProgress?.(i + 1, total);
    }
    const png = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'));
    if (!png) throw new Error(t('export.pngFailed'));
    const zip = zipStream(null);
    await zip.add('sprites.png', new Uint8Array(await png.arrayBuffer()));
    await zip.add('sprites.json', new TextEncoder().encode(JSON.stringify(spriteSheetJson('sprites', total, cols, w, h, delay, { width: canvas.width, height: canvas.height }), null, 1)));
    if (k < 1) warnings.push(t('export.spritesSmaller', { size: `${w}×${h}` }));
    return { blob: await zip.end(), ext: 'sprites.zip', warnings };
  }
  canvas.width = W; canvas.height = H;
  const mime = kind === 'webp' ? 'image/webp' : 'image/png', parts: Uint8Array[] = [];
  for (let i = 0, f = f0; i < total; i++, f += step) {
    aborted(opts.signal);
    ctx.putImageData(new ImageData(new Uint8ClampedArray(await readFrame(f)), W, H), 0, 0);
    const b = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, mime, kind === 'webp' ? opts.animated?.quality ?? 0.85 : undefined));
    if (!b || b.type !== mime) throw new Error(t('export.animatedTypeMissing', { type: kind === 'webp' ? 'WebP' : 'PNG' }));
    parts.push(new Uint8Array(await b.arrayBuffer()));
    opts.onProgress?.(i + 1, total, { bytes: parts.reduce((n, p) => n + p.length, 0), estimate: Math.round((parts.reduce((n, p) => n + p.length, 0) / (i + 1)) * total) });
  }
  const bytes = kind === 'webp' ? animatedWebp(parts, W, H, delay, loop) : apng(parts, delay, loop);
  return { blob: new Blob([bytes as BlobPart], { type: mime }), ext: kind === 'webp' ? 'webp' : 'png', warnings };
}

/**
 * An animated AVIF, where the browser encodes AV1: the frames as one AV1 film and, when any pixel is
 * not opaque, their transparency as a second (the alpha as grey), joined into an AVIF image sequence.
 */
async function animatedAvif(a: { frames: number; f0: number; fps: number; W: number; H: number; readFrame: (f: number) => Promise<Uint8Array>; opts: WebExportOptions }): Promise<WebExportResult> {
  const { frames, f0, fps, W, H, readFrame, opts } = a;
  if (!(await animatedSupported('avif', W, H))) throw new Error(t('export.animatedMissing', { type: 'AVIF' }));
  const bitrate = opts.bitrate ?? videoBitrate(opts.level ?? DEFAULT_EXPORT_LEVEL, W, H, fps, 'av1');
  const film = async (b: number) => {
    const target = new BufferTarget(), output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
    const source = new VideoSampleSource({ codec: 'av1', quality: new Quality({ bitrate: b }), keyFrameInterval: 2, alpha: 'discard' });
    output.addVideoTrack(source, { frameRate: fps });
    await output.start();
    return { add: async (rgba: Uint8Array, k: number) => { const sample = new VideoSample(rgba, { format: 'RGBA', codedWidth: W, codedHeight: H, timestamp: k / fps, duration: 1 / fps }); await source.add(sample); sample.close(); },
      done: async () => { await output.finalize(); return new Uint8Array(target.buffer!); } };
  };
  // the transparency takes a fifth of the picture's bitrate: a grey picture with few edges
  const colour = await film(bitrate), alpha = await film(Math.max(100_000, Math.round(bitrate / 5)));
  let transparent = false;
  const grey = new Uint8Array(W * H * 4);
  for (let k = 0; k < frames; k++) {
    aborted(opts.signal);
    const rgba = await readFrame(f0 + k);
    for (let i = 0; i < rgba.length; i += 4) { const al = rgba[i + 3]; if (al < 255) transparent = true; grey[i] = grey[i + 1] = grey[i + 2] = al; grey[i + 3] = 255; }
    await colour.add(rgba, k);
    await alpha.add(grey, k);
    opts.onProgress?.(k + 1, frames);
  }
  const { avifSequence } = await import('./anim/containers.ts');
  const bytes = avifSequence(await colour.done(), transparent ? await alpha.done() : undefined);
  return { blob: new Blob([bytes as BlobPart], { type: 'image/avif' }), ext: 'avif', warnings: [] };
}

/** whether this browser makes this kind of animated picture at this size (AVIF needs an AV1 encoder) */
export async function animatedSupported(kind: AnimatedType, width: number, height: number): Promise<boolean> {
  // a WebP from the canvas (Safari writes a PNG in its place)
  if (kind === 'webp') { const c = document.createElement('canvas'); c.width = c.height = 1; return c.toDataURL('image/webp').startsWith('data:image/webp'); }
  if (kind !== 'avif') return true;
  if (typeof VideoEncoder === 'undefined') return false;
  try { return !!(await VideoEncoder.isConfigSupported({ codec: 'av01.0.08M.08', width, height, bitrate: 2e6 })).supported; } catch { return false; }
}
const IMAGE_MIME: Record<ImageType, string> = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif' };
/** a time under a contact sheet's frame: 1:05.20 */
const fmtTime = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;

/**
 * A picture brought under a weight (plan S14.4): a lossy type is written less finely, down to 0.6, then the picture is
 * made smaller, a sixth at a time, never narrower than `least`; the first that fits, or the lightest tried.
 */
export async function squeeze(canvas: HTMLCanvasElement, most: number, quality: number | null, least: number, encodeAs: (c: HTMLCanvasElement, q: number | undefined) => Promise<Blob | null>): Promise<{ blob: Blob | null; quality: number | null; width: number; height: number }> {
  let best: { blob: Blob | null; quality: number | null; width: number; height: number } = { blob: null, quality, width: canvas.width, height: canvas.height };
  const keep = (b: Blob | null, q: number | null, w: number, h: number) => { if (b && (!best.blob || b.size < best.blob.size)) best = { blob: b, quality: q, width: w, height: h }; return !!b && b.size <= most; };
  let q = quality;
  if (q !== null) for (const step of [0.85, 0.78, 0.7, 0.6].filter((x) => x < (quality ?? 1))) { q = step; if (keep(await encodeAs(canvas, q), q, canvas.width, canvas.height)) return best; }
  for (let k = 5 / 6; Math.round(canvas.width * k) >= least; k *= 5 / 6) {
    const w = Math.round(canvas.width * k), h = Math.round(canvas.height * k), small = document.createElement('canvas');
    small.width = w; small.height = h;
    const g = small.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(canvas, 0, 0, w, h);
    if (keep(await encodeAs(small, q ?? undefined), q, w, h)) return best;
  }
  return best;
}

/** what the file target gathers before it writes (plan D4): memory stays at about this much, whatever the film's length */
const STREAM_CHUNK = 16 << 20;

/** a hardware encoder that stopped answering (Media Foundation on some integrated GPUs): the export starts over in software */
class EncoderStalled extends Error {}

/** a step of the encoder: the cancel button ends it at once, and one that never finishes is a stall rather than a wait for ever */
function encoderStep<T>(p: Promise<T>, signal?: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const stop = () => reject(cancelled());
    if (signal?.aborted) { stop(); return; }
    signal?.addEventListener('abort', stop, { once: true });
    const timer = setTimeout(() => reject(new EncoderStalled(t('export.encoderStalled', { s: ENCODE_LIMIT / 1000 }))), ENCODE_LIMIT);
    p.then(resolve, reject).finally(() => { clearTimeout(timer); signal?.removeEventListener('abort', stop); });
  });
}

/** seconds of film in a segment (plan D11): what a crash may cost, what a pause waits for at most */
const SEGMENT_SECONDS = 10;

/**
 * The segments of a film joined into its file, their packets copied as they are (no encoding again),
 * the sound encoded with them; each segment dropped once copied. The file goes where a film goes
 * (plan D4): the phone's exports folder, the file chosen at the click, the private storage, or memory.
 */
async function joinSegments(store: SegmentStore, a: { container: 'mp4' | 'webm'; fps: number; frames: number; estimate: number; picked?: FileSystemFileHandle | null; sound: AudioBuffer | null; stems?: { name: string; buf: AudioBuffer }[]; audioCodec: 'aac' | 'opus'; audioBps: number; subtitles?: { vtt: string; language: string }; signal?: AbortSignal; onSaved: (name: string | undefined) => void }): Promise<Blob> {
  const webm = a.container === 'webm';
  // on a phone the film goes to a file as it is written: the MP4 is patched in place, so no fast start
  const device = platform === 'android' ? await deviceTarget(`export-${Date.now().toString(36)}.${a.container}`) : null;
  // the segments are dropped as they are copied: the room the film needs is what they do not hold already
  const sink = device ? null : await exportSink(`film.${a.container}`, { picked: a.picked, estimate: Math.max(0, a.estimate - (store.lasting ? store.bytes() : 0)) });
  const target = device?.target ?? (sink ? new StreamTarget(sink.writable, { chunked: true, chunkSize: STREAM_CHUNK }) : new BufferTarget());
  const output = new Output({ format: webm ? new WebMOutputFormat() : new Mp4OutputFormat({ fastStart: device || sink ? false : 'in-memory' }), target });
  let video: EncodedVideoPacketSource | null = null, audio: AudioBufferSource | null = null;
  const stemSources: { src: AudioBufferSource; buf: AudioBuffer }[] = [];
  try {
    for (let i = 0; i < store.state.segments.length; i++) {
      aborted(a.signal);
      const input = new Input({ source: new MemorySource(await store.get(i)), formats: ALL_FORMATS });
      try {
        const track = await input.getPrimaryVideoTrack();
        if (!track?.codec) throw new Error(t('export.segmentUnreadable', { n: i + 1 }));
        if (!video) {
          video = new EncodedVideoPacketSource(track.codec);
          output.addVideoTrack(video, { frameRate: a.fps });
          if (a.sound) { audio = new AudioBufferSource({ codec: a.audioCodec, quality: new Quality({ bitrate: a.audioBps }) }); output.addAudioTrack(audio, a.stems?.length ? { name: t('export.trackMix') } : undefined); }
          // each stem a track of its own after the mix, which players take first
          if (a.sound) for (const stem of a.stems ?? []) { const src = new AudioBufferSource({ codec: a.audioCodec, quality: new Quality({ bitrate: a.audioBps }) }); output.addAudioTrack(src, { name: stem.name, disposition: { default: false } }); stemSources.push({ src, buf: stem.buf }); }
          // the captions as the film's subtitle track (plan D17), written whole before the pictures
          const subs = a.subtitles ? new TextSubtitleSource('webvtt') : null;
          if (subs) output.addSubtitleTrack(subs, { languageCode: a.subtitles!.language, name: t('export.subtitleTrack') });
          await output.start();
          if (subs) { await encoderStep(subs.add(a.subtitles!.vtt), a.signal); subs.close(); }
        }
        const config = i === 0 ? await track.getDecoderConfig() : null;
        const offset = store.state.segments[i].from / a.fps;
        let first = true;
        for await (const packet of new EncodedPacketSink(track).packets()) {
          await encoderStep(video.add(packet.clone({ timestamp: packet.timestamp + offset }), first && config ? { decoderConfig: config } : undefined), a.signal);
          first = false;
        }
      } finally { input.dispose(); }
      await store.drop(i);
    }
    if (!video) throw new Error(t('export.segmentUnreadable', { n: 1 }));
    if (audio && a.sound) await encoderStep(audio.add(a.sound), a.signal);
    for (const x of stemSources) await encoderStep(x.src.add(x.buf), a.signal);
    await encoderStep(output.finalize(), a.signal);
  } catch (e) {
    output.cancel().catch(() => {}).finally(() => { void sink?.abort(); });
    throw e;
  }
  a.onSaved(sink?.savedAs);
  return device ? await device.finish() : sink ? await sink.finish() : new Blob([(target as BufferTarget).buffer!], { type: webm ? 'video/webm' : 'video/mp4' });
}

/** an export; on a phone the screen stays on while it runs (device.ts) */
export async function exportInBrowser(doc: TrammeDoc, base: string, format: WebFormat, opts: WebExportOptions): Promise<WebExportResult> {
  keepAwake(true);
  try {
    // the captions apart (plan D17): a file beside the film and a track in an MP4 or a WebM; out of the picture when they go apart only
    const subs = opts.subtitles && opts.subtitles.mode !== 'burned' && SUBTITLED.has(format) && hasCaptions(doc, opts.compId) ? await subtitlesOf(doc, base, opts.compId, opts.range, opts.subtitles.format) : null;
    const film = subs && opts.subtitles!.mode === 'separate' ? withoutCaptions(doc) : doc;
    const o: WebExportOptions = subs && subs.track.cues.length ? { ...opts, subtitleTrack: { vtt: toVtt(subs.track.cues), language: trackLanguage(subs.track.language) } } : opts;
    let r: WebExportResult;
    if (format === 'wav' || !hasWebScene(film)) r = await exportOnce(film, base, format, o);
    else {
      // a web scene is drawn from its own frame, frame by frame (webscene-snapshot.ts): a picture, never a vector,
      // and on the page only (an isolated project draws in its sandbox, which has no frames)
      if (format === 'lottie' || format === 'svg' || !opts.projectId) throw new Error(t('export.websceneNotHere'));
      // the sound of the scene's own media, as the command line adds it (plan N17.1)
      const sounded = await withSceneSounds(film, base);
      // an isolated project draws in its sandbox, which cannot ask a scene for its picture: each scene's frames are
      // captured here first and saved as pictures of the project, as the command line does (plan N17.2)
      const projectId = opts.projectId;
      r = sandboxedDoc(film)
        ? await exportOnce(await withSceneFrames(projectId, sounded, o.registry), base, format, o)
        : await withSceneCapture(projectId, sounded, () => exportOnce(sounded, base, format, o));
    }
    if (!subs) return r;
    if (!subs.track.cues.length) return { ...r, warnings: [...r.warnings, t('export.noSubtitles')] };
    return { ...r, subtitles: { blob: new Blob([subs.file.text], { type: `${subs.file.mime};charset=utf-8` }), ext: subs.file.ext } };
  } finally { keepAwake(false); }
}

/** the formats a film's captions can go apart from: the films, the picture sequences and the sound */
const SUBTITLED = new Set<WebFormat>(['mp4', 'webm', 'gif', 'animated', 'png', 'wav']);

/** the captions of the part exported, read from their transcripts, as a track and as a file */
async function subtitlesOf(doc: TrammeDoc, base: string, compId: string, range: [number, number] | undefined, format: SubtitleFormat) {
  const transcripts = new Map<string, unknown>();
  await Promise.all(Object.values(doc.compositions[compId]?.layers ?? {}).filter((l) => l.type === 'captions').map(async (l) => {
    const id = l.props?.transcript, a = typeof id === 'string' ? doc.assets[id] : undefined;
    if (!a || transcripts.has(id as string)) return;
    try { const r = await fetch(new URL(a.src, base)); if (r.ok) transcripts.set(id as string, await r.json()); } catch { /* a transcript not read gives no subtitles */ }
  }));
  const track = subtitleTrack(doc, compId, (id) => transcripts.get(id) ?? null, range);
  return { track, file: subtitleFile(doc, compId, track, format) };
}

/** whether a project file has sound, and how long it lasts, read by ranges */
const probeSound = (base: string) => async (file: string): Promise<SoundProbe> => {
  const input = new Input({ source: new UrlSource(new URL(file, base).href, { fetchFn: fetchVideoRange }), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryAudioTrack();
    return { audio: !!track, duration: track ? await input.computeDuration() : 0 };
  } catch { return { audio: false, duration: 0 }; } finally { input.dispose(); }
};

/** the film with the sound of its web scenes' media as audio layers, by the code the command line uses (plan N17.1) */
export async function withSceneSounds(doc: TrammeDoc, base: string): Promise<TrammeDoc> {
  const next = structuredClone(doc);
  let added = 0;
  for (const [compId, comp] of Object.entries(doc.compositions)) {
    for (const [id, l] of Object.entries(comp.layers)) {
      const folder = l.type === 'webscene' ? l.props?.folder : null;
      if (typeof folder !== 'string' || !folder) continue;
      const read = (file: string) => fetch(new URL(`${folder}/${file}`, base)).then((r) => (r.ok ? r.text() : '')).catch(() => '');
      let entry = 'index.html';
      try { entry = String(JSON.parse(await read('scene.json')).entry ?? entry); } catch { /* the default entry */ }
      added += await addSceneSounds(next, compId, id, id, folder, await read(entry), probeSound(base));
    }
  }
  return added ? next : doc;
}

/**
 * The film with each web scene's frames captured and saved as pictures under renders/webscene/ (the folder the
 * command line uses), its layer listing them: what an isolated project's sandbox can draw.
 */
export async function withSceneFrames(projectId: string, doc: TrammeDoc, registry: Registry): Promise<TrammeDoc> {
  const next = structuredClone(doc), evaluator = new Evaluator(doc, registry);
  for (const [compId, comp] of Object.entries(next.compositions)) {
    for (const [id, l] of Object.entries(comp.layers)) {
      const folder = l.type === 'webscene' ? l.props?.folder : null;
      if (typeof folder !== 'string' || !folder || (Array.isArray(l.props?.frames) && l.props.frames.length)) continue;
      const read = await api.readText(projectId, `${folder}/scene.json`).catch(() => null);
      const duration = Number((read ? JSON.parse(read.text) : {}).duration) || comp.duration;
      const fps = Number(l.props?.fps) || 30, size = (l.props?.size as [number, number]) ?? [comp.width, comp.height];
      const count = Math.max(1, Math.ceil(duration * fps - 1e-6)), ids: string[] = [];
      for (let i = 0; i < count; i++) {
        const params = (evaluator.layerAt(id, (l.in ?? 0) + i / fps, compId).props.$params ?? {}) as Record<string, number | string | boolean>;
        const bitmap = await snapshotScene(projectId, doc, { folder, t: i / fps, size, params });
        const c = new OffscreenCanvas(bitmap.width, bitmap.height);
        c.getContext('2d')!.drawImage(bitmap, 0, 0);
        bitmap.close();
        const name = `frame_${String(i + 1).padStart(5, '0')}.png`, src = `renders/webscene/editor-${id}/${name}`;
        await api.writeAny(projectId, src, await c.convertToBlob({ type: 'image/png' }));
        const asset = `webscene-editor-${id}-${i}`;
        next.assets[asset] = { type: 'image', src } as never;
        ids.push(asset);
      }
      comp.layers[id] = { ...l, props: { ...l.props, frames: ids } };
    }
  }
  return next;
}

const hasWebScene = (doc: TrammeDoc) => Object.values(doc.compositions).some((comp) => Object.values(comp.layers).some((layer) => layer.type === 'webscene'));

/** an isolated project's SVG still or Lottie file, converted in its sandbox */
/** an SVG still, an animated SVG or a Lottie file: converted in the sandbox for an isolated project, beside a renderer otherwise (its layers drawn by code recorded or drawn as pictures, plan D16) */
async function vectorExport(doc: TrammeDoc, base: string, format: 'svg' | 'lottie', opts: WebExportOptions): Promise<WebExportResult> {
  const vector = { ...(opts.outlineText ? { text: 'outline' as const } : {}), ...(opts.animatedSvg ? { animated: true } : {}) };
  let answer: { text: string; warnings: string[] };
  if (sandboxedDoc(doc)) answer = await sandboxVector(pluginHost(base), doc, base, format, opts.t ?? 0, opts.compId, vector);
  else {
    // the sandboxed nodes' vector exports are computed in the sandbox first: the conversion reads them synchronously
    await primeSandboxExports(doc, opts.registry, opts.t ?? 0);
    const canvas = document.createElement('canvas');
    const r = await Renderer.open(doc, opts.registry, base, canvas, { ...editorRenderer(false, opts.compId), scale: 1 });
    try { answer = await vectorWithRenderer(r, base, format, opts.t ?? 0, opts.compId, vector); }
    finally { r.dispose(true); }
  }
  aborted(opts.signal);
  const { text, warnings } = answer;
  return format === 'lottie'
    ? { blob: new Blob([text], { type: 'application/json' }), ext: 'lottie.json', warnings }
    : { blob: new Blob([text], { type: 'image/svg+xml' }), ext: 'svg', warnings };
}

async function exportOnce(doc: TrammeDoc, base: string, format: WebFormat, opts: WebExportOptions): Promise<WebExportResult> {
  if (format === 'lottie' || format === 'svg') return vectorExport(doc, base, format, opts);

  const canvas = document.createElement('canvas');
  // the flag: the whole picture — plugins, modifiers, effects, simulations — is evaluated and drawn in the sandbox
  const sandboxed = sandboxedDoc(doc);
  // under the flag the sandbox owns the plugins' modules: its declarations feed the registry, nothing loads on the page
  if (sandboxed) await ensureDeclared(pluginHost(base), moduleItemsOf(doc, base));
  // plugin tools and checks stay where the editor put them (the sandbox); an export runs render-time code only
  const r = await Renderer.open(doc, opts.registry, base, canvas, { ...editorRenderer(sandboxed, opts.compId), scale: opts.scale ?? 1 });
  const sandboxHost = () => pluginHost(base);
  try {
    const fps = opts.fps ?? r.comp.fps, { duration } = r.comp;
    // the part of the film to render, in frames (the whole film without a range)
    const span = frameSpan(fps, duration, opts.range), f0 = span.f0;
    // the render size (the width is rounded to a multiple of 8)
    const W = canvas.width, H = canvas.height;
    if (format === 'wav') return await soundExport(r, opts, opts.range && span ? { from: span.from, to: span.to } : undefined);
    // the watermark: drawn at the frame's size for each frame's time (the logo opens now and then), laid over it by the renderer
    if (opts.watermark ?? await (await import('./watermark.ts')).watermarkForExport()) r.stamp = await watermarkStamp(W, H);
    // a film for review (plan D18): the name and the time over it, the time the composition's
    if (opts.review) r.stamp = (await import('./review-stamp.ts')).reviewStamp(W, H, opts.review, fps, r.stamp as ((t: number) => CanvasImageSource) | null) ?? r.stamp;
    const frames = span.f1 - span.f0;
    // straight RGBA of frame f (alpha kept)
    const rgba = new Uint8Array(W * H * 4);
    // the sandbox's picture, read as pixels
    const readBack = document.createElement('canvas');
    readBack.width = W; readBack.height = H;
    const readCtx = readBack.getContext('2d', { willReadFrequently: true })!;
    // every video frame exact before reading it; a frame whose pictures never come stops the export rather than hang it
    // a loss of the graphics card while a frame is drawn or read: the frame waits for it and is made again (renderAndRead)
    // a pause holds a picture's frames before the next one (a film ends its segment instead, plan D11)
    const holds = format !== 'mp4' && format !== 'webm';
    const hold = async () => {
      const held = holds ? opts.paused?.() : null;
      if (held) { opts.onPaused?.(true); await held; opts.onPaused?.(false); aborted(opts.signal); }
    };
    const complete = async <T,>(f: number, toFbo: boolean, read: () => T): Promise<T> => {
      await hold();
      try { return await drawExact(r, f, fps, { ...profileFrameOptions(opts.profile, opts.samples), toFbo, signal: opts.signal }, read); }
      catch (e) {
        if (e instanceof LayerError) throw new LayerExportError({ id: e.layerId, name: e.layerName, compId: e.compId, t: e.t, reason: e.reason.message });
        if (e instanceof GpuLostError) throw new Error(t('export.gpuGone', { frame: f, s: Math.round(e.waited / 1000) }));
        if (e instanceof FrameNeverReady) throw new Error(t('export.frameNeverReady', { frame: f, time: e.time.toFixed(2), s: SETTLE_LIMIT / 1000 }));
        throw e;
      }
    };
    /** the sandbox's frame f: videos decoded here, then one renderFrame, read as pixels */
    const sandboxFrame = async (f: number) => {
      aborted(opts.signal);
      await hold();
      const time = f / fps;
      await r.bringImages(time);
      ensureSandboxDoc(sandboxHost(), { doc, docUrl: base, loaded: (id) => { try { return r.assets.get(id); } catch { return null; } } });
      const c = doc.compositions[r.compId];
      const pic = await renderSandboxFrame(sandboxHost(), r, { compId: r.compId, t: time, scale: 1, width: c.width, height: c.height, ...profileFrameOptions(opts.profile, opts.samples) }, { export: true });
      if (pic.err) throw pic.layer ? new LayerExportError(pic.layer) : new Error(pic.err);
      if (!pic.bitmap) throw new Error(t('export.frameNeverReady', { frame: f, time: time.toFixed(2), s: SETTLE_LIMIT / 1000 }));
      return pic.bitmap as ImageBitmap;
    };
    // frame f as straight RGBA, into `into` (the export's own buffer when none)
    const readPixels = async (f: number, into: Uint8Array = rgba) => {
      if (sandboxed) {
        const bmp = await sandboxFrame(f);
        try { readCtx.drawImage(bmp, 0, 0, W, H); if (r.stamp) readCtx.drawImage(r.stamp(f / fps) as CanvasImageSource, 0, 0, W, H); }
        finally { bmp.close(); }
        into.set(readCtx.getImageData(0, 0, W, H).data);
        return into;
      }
      await complete(f, true, () => readRendered(r, 'rgba', into));
      return into;
    };
    // each frame read is shown to who follows the export (a small picture of it, plan D11)
    const readFrame = async (f: number, into?: Uint8Array) => { const px = await readPixels(f, into); opts.onFrame?.(f - f0, { rgba: px, width: W, height: H }); return px; };

    if (format === 'animated') return await animatedExport({ frames, f0, fps, W, H, readFrame, opts, comp: r.comp });

    if (format === 'image') {
      const kind = opts.image?.type ?? 'png', mime = IMAGE_MIME[kind];
      const out = document.createElement('canvas'), ctx = out.getContext('2d')!;
      const put = (px: Uint8Array, x: number, y: number) => ctx.putImageData(new ImageData(new Uint8ClampedArray(px), W, H), x, y);
      const n = opts.image?.sheet ?? 0;
      if (n > 1) {
        // a contact sheet: n frames across the part rendered, each with its time under it
        const cols = Math.ceil(Math.sqrt((n * H) / W * 1.6)), rows = Math.ceil(n / cols);
        // each frame at most 480 px wide, at least 160
        const cell = Math.round(Math.min(480, Math.max(160, W / cols))), ch = Math.round((H * cell) / W);
        const pad = Math.round(cell * 0.04), label = Math.max(14, Math.round(cell * 0.09));
        out.width = cols * (cell + pad) + pad; out.height = rows * (ch + label + pad * 2) + pad;
        ctx.fillStyle = '#111'; ctx.fillRect(0, 0, out.width, out.height);
        const tmp = document.createElement('canvas'); tmp.width = W; tmp.height = H;
        const tctx = tmp.getContext('2d')!;
        for (let i = 0; i < n; i++) {
          aborted(opts.signal);
          const f = f0 + ((i + 0.5) * frames) / n;
          tctx.putImageData(new ImageData(new Uint8ClampedArray(await readFrame(f)), W, H), 0, 0);
          const x = pad + (i % cols) * (cell + pad), y = pad + Math.floor(i / cols) * (ch + label + pad * 2);
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(tmp, x, y, cell, ch);
          ctx.fillStyle = '#ddd'; ctx.font = `${Math.round(label * 0.8)}px system-ui, sans-serif`; ctx.textBaseline = 'top';
          ctx.fillText(fmtTime(f / fps), x, y + ch + pad * 0.6);
          opts.onProgress?.(i + 1, n);
        }
      } else {
        out.width = W; out.height = H;
        put(await readFrame((opts.t ?? 0) * fps), 0, 0);
        // a picture without transparency: the composition's colour under what is transparent
        if (kind === 'jpeg') { ctx.globalCompositeOperation = 'destination-over'; ctx.fillStyle = typeof r.comp.background === 'string' ? r.comp.background : '#000000'; ctx.fillRect(0, 0, W, H); }
      }
      const encodeAs = (c: HTMLCanvasElement, q: number | undefined) => new Promise<Blob | null>((ok) => c.toBlob(ok, mime, kind === 'png' ? undefined : q));
      let blob = await encodeAs(out, opts.image?.quality ?? 0.92);
      if (!blob) throw new Error(t('export.pngFailed'));
      // a weight not to pass (a thumbnail, plan S14.4): a lossy picture less fine first, then smaller, never under its least width
      const most = opts.image?.maxBytes, fitted: string[] = [];
      if (most && blob.size > most) {
        const first = blob.size;
        const tried = await squeeze(out, most, kind === 'png' ? null : opts.image?.quality ?? 0.92, opts.image?.leastWidth ?? 1, encodeAs);
        if (tried.blob) blob = tried.blob;
        fitted.push(blob.size <= most
          ? t('export.imageFitted', { mb: +(most / 1e6).toFixed(1), was: +(first / 1e6).toFixed(1), ...{ how: tried.width < out.width ? `${tried.width}×${tried.height}` : `${Math.round((tried.quality ?? 1) * 100)} %` } })
          : t('export.imageTooHeavy', { mb: +(most / 1e6).toFixed(1), size: +(blob.size / 1e6).toFixed(1) }));
      }
      // a type this browser does not write (AVIF in some): it writes PNG, said so
      const got = (Object.keys(IMAGE_MIME) as ImageType[]).find((k) => IMAGE_MIME[k] === blob.type) ?? 'png';
      const ext = `${n > 1 ? 'sheet.' : ''}${got === 'jpeg' ? 'jpg' : got}`;
      return { blob, ext, warnings: [...(got !== kind ? [t('export.imageTypeMissing', { type: kind.toUpperCase() })] : []), ...fitted] };
    }

    if (format === 'png') {
      // the archive written as the pictures come, never whole in memory (plan D4)
      const sink = await exportSink('frames.png.zip', { picked: opts.picked });
      const zip = zipStream(sink);
      const c2 = document.createElement('canvas');
      c2.width = W; c2.height = H;
      const ctx = c2.getContext('2d')!;
      // the PNG destination (plan D19): each frame a picture of the archive, written while the next is drawn
      try {
        await exportFrames({
          f0, f1: f0 + frames, kind: 'rgba', width: W, height: H, signal: opts.signal,
          draw: async (f, buf) => { await readFrame(f, buf!); },
          output: {
            write: async (px, k) => {
              ctx.putImageData(new ImageData(new Uint8ClampedArray(px!), W, H), 0, 0);
              const png = await new Promise<Blob>((res, rej) => c2.toBlob((b) => (b ? res(b) : rej(new Error(t('export.pngFailed')))), 'image/png'));
              await zip.add(`${String(k).padStart(5, '0')}.png`, new Uint8Array(await png.arrayBuffer()));
            },
          },
          onProgress: (done) => opts.onProgress?.(done, frames),
        });
      } catch (e) { await sink?.abort(); throw e; }
      return { blob: await zip.end(), ext: 'png.zip', warnings: [], ...(sink?.savedAs ? { savedAs: sink.savedAs } : {}) };
    }

    if (format === 'gif') {
      // GIF delays are in hundredths of a second: at most 50 frames a second
      const base = Math.ceil(fps / 50);
      // made scene by scene in its own thread (plan D5); under a weight, lighter by steps (colours, frames, size), the frames drawn again
      const { gifWriter } = await import('./gif/client.ts');
      const { GIF_LIGHTER, shrinkFrame } = await import('./gif/encoder.ts');
      const ladder = opts.maxBytes ? GIF_LIGHTER : GIF_LIGHTER.slice(0, 1);
      let bytes: Uint8Array | null = null, used: (typeof GIF_LIGHTER)[number] = ladder[0];
      for (const rung of ladder) {
        used = rung;
        const step = base * rung.step, delay = (1000 * step) / fps, total = Math.ceil(frames / step);
        const w = Math.max(2, Math.round(W * rung.shrink)), h = Math.max(2, Math.round(H * rung.shrink));
        const gif = await gifWriter({ width: w, height: h, delay, dither: opts.dither ?? 'none', loop: opts.loop ?? 0, colors: rung.colors });
        let over = false;
        try {
          for (let k = 0, i = 0; k < frames; k += step, i++) {
            aborted(opts.signal);
            await gif.add(shrinkFrame(await readFrame(f0 + k), W, H, w, h));
            opts.onProgress?.(i + 1, total, { bytes: gif.bytes, estimate: i > 4 ? Math.round((gif.bytes / (i + 1)) * total) : gif.bytes });
            // past the weight already: the next step, without finishing this one
            if (opts.maxBytes && rung !== ladder[ladder.length - 1] && gif.bytes > opts.maxBytes) { over = true; break; }
          }
        } catch (e) { gif.close(); throw e; }
        if (over) { gif.close(); continue; }
        bytes = await gif.finish();
        if (!opts.maxBytes || bytes.length <= opts.maxBytes) break;
      }
      const warnings: string[] = [];
      if (base > 1) warnings.push(t('export.fromFpsBroughtDown', { from: fps, to: Math.round(fps / base) }));
      if (opts.maxBytes && used !== ladder[0]) warnings.push(t('export.gifLighter', { colors: used.colors, size: `${Math.round(W * used.shrink)}×${Math.round(H * used.shrink)}`, fps: +(fps / (base * used.step)).toFixed(1) }));
      if (opts.maxBytes && bytes!.length > opts.maxBytes) warnings.push(t('export.gifStillHeavy', { mb: (bytes!.length / 1e6).toFixed(1), max: (opts.maxBytes / 1e6).toFixed(1) }));
      return { blob: new Blob([bytes as BlobPart], { type: 'image/gif' }), ext: 'gif', warnings };
    }

    if (typeof VideoEncoder === 'undefined') throw new Error(t('export.webcodecsUnavailableInThis'));
    if (!encoderKnown(format === 'webm' ? 'webm' : 'mp4', W, H)) opts.onPreparing?.();
    const sound = opts.mute ? null : await mixAudio(r, opts.range && span);
    const stems = sound && opts.stemTracks ? await stemTracksOf(r, opts.range && span) : undefined;
    const audioFallback = format === 'mp4' && !!sound && !(await encodableAudio('aac', { numberOfChannels: sound.numberOfChannels, sampleRate: sound.sampleRate }));
    const webm = format === 'webm' || audioFallback;
    // 10 bits: a codec this browser encodes so, the frames read at 16 bits; a plugin's sandbox draws at 8, so its films stay at 8
    const tenBit = opts.depth === 10 && (format === 'mp4' || webm);
    const deep = tenBit && !sandboxed ? await encodableDeep(webm ? 'webm' : 'mp4', W, H) : null;
    if (tenBit && !sandboxed && !deep) throw new Error(t('export.noTenBit'));
    const deepWarn = tenBit && sandboxed ? [t('export.tenBitPlugins')] : [];
    const planes = deep ? new Uint16Array(W * H * 1.5) : null;
    // the codec asked for first, when the container takes it
    const fits = (c: VideoCodec) => (webm ? ['vp9', 'vp8', 'av1'] : ['avc', 'hevc', 'vp9', 'av1']).includes(c);
    const codecs = videoCodecsOf(webm ? 'webm' : 'mp4');
    const codec = (opts.codec && fits(opts.codec) && opts.codec !== codecs[0] ? await encodableVideo([opts.codec], { width: W, height: H }) : null)
      ?? await encodableVideo(codecs, { width: W, height: H });
    if (!codec) throw new Error(t('export.noVideoCodecAvailable', { w: W, h: H }));
    const audioCodec = webm ? 'opus' : 'aac';
    // the bitrate and the weight it makes (plan D3): a quality, a bitrate given, or a weight not to pass
    const level = opts.level ?? DEFAULT_EXPORT_LEVEL, seconds = frames / fps;
    const audioBps = sound ? opts.audioBitrate ?? audioBitrate(level, audioCodec) : 0;
    // a weight not to pass lowers the quality's bitrate, never raises it (a platform's 4 GB is no aim)
    const levelBps = videoBitrate(level, W, H, fps, deep?.codec ?? codec);
    const videoBps = opts.bitrate ?? (opts.maxBytes ? Math.min(levelBps, bitrateForBytes(opts.maxBytes, seconds, audioBps)) : levelBps);
    const estimate = estimateBytes(seconds, videoBps, audioBps * (1 + (stems?.length ?? 0)));
    const keyFrameInterval = opts.keyInterval ?? 2;
    // segments of about ten seconds, a whole number of key frame intervals (plan D11)
    const keyFrames = Math.max(1, Math.round(keyFrameInterval * fps)), segFrames = keyFrames * Math.max(1, Math.round(SEGMENT_SECONDS / keyFrameInterval));
    const container = webm ? 'webm' : 'mp4';
    const encode = async (hardwareAcceleration: 'no-preference' | 'prefer-software'): Promise<Blob> => {
      // the film in segments, kept where they survive the page: a pause ends one, a crash loses none written (plan D11)
      const signature = JSON.stringify({ container, W, H, fps, f0, frames, codec, deep: deep?.full ?? null, videoBps, keyFrameInterval, sandboxed, hardwareAcceleration });
      const store = await openSegments(opts.resume?.id ?? `export-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, signature, opts.resume?.job);
      let next = store.state.segments.at(-1)?.to ?? 0;
      // the bytes encoded so far: the weight expected is corrected by them after 60 frames
      let bytes = store.bytes();
      const counted = (packet: { data: Uint8Array }) => { bytes += packet.data.byteLength; };
      const weight = (done: number): ExportWeight => ({ bytes, estimate: done >= 60 && bytes > 0 ? Math.round((bytes / done) * frames * 1.01 + (audioBps * seconds) / 8) : estimate });
      if (next > 0) opts.onProgress?.(next, frames, weight(next));
      // pictures of the render, kept to be set beside the file's (plan D10; a 10-bit film is checked without them)
      const sampled = new Set(deep ? [] : sampledFrames(frames)), thumbs: ExportThumb[] = [];
      const quality = new Quality({ bitrate: videoBps });
      /** frames [from, to) as a film of their own; a pause ends it at the frame reached */
      const segment = async (from: number, to: number): Promise<{ bytes: Uint8Array; end: number }> => {
        const target = new BufferTarget();
        const output = new Output({ format: webm ? new WebMOutputFormat() : new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
        // H.264 written from its stream (avc.ts); its packets counted all the same
        const avc = codec === 'avc' && !deep && !webm ? AVC_FROM_STREAM : null;
        const onEncodedPacket = (packet: EncodedPacket, meta?: EncodedVideoChunkMetadata) => { counted(packet); avc?.onEncodedPacket(packet, meta); };
        // 10 bits: I420P10 planes from the 16-bit frame; MP4: the visible canvas (opaque); WebM: straight RGBA frames, alpha kept
        const video = deep
          ? new VideoSampleSource({ codec: deep.codec, fullCodecString: deep.full, quality, keyFrameInterval, hardwareAcceleration, onEncodedPacket })
          : webm
          ? new VideoSampleSource({ codec, quality, keyFrameInterval, alpha: 'keep', hardwareAcceleration, onEncodedPacket })
          : new CanvasSource(canvas, { codec, quality, keyFrameInterval, hardwareAcceleration, onEncodedPacket, ...(avc ? { onEncoderConfig: avc.onEncoderConfig } : {}) });
        output.addVideoTrack(video, { frameRate: fps });
        await output.start();
        // the WebCodecs destination (plan D19): 16 bits read for 10-bit planes, RGBA for alpha, the canvas itself for an opaque film
        const kind: FrameKind = deep ? 'rgba64' : video instanceof VideoSampleSource ? 'rgba' : 'canvas';
        let k = from;
        try {
          k = (await exportFrames({
            f0: f0 + from, f1: f0 + to, kind, width: W, height: H, signal: opts.signal, inFlight: 1,
            // a pause ends the segment at the frame reached
            stop: () => !!opts.paused?.(),
            draw: async (f, buf) => {
              if (kind === 'rgba64') await complete(f, true, () => readRendered(r, 'rgba64', buf));
              else if (kind === 'rgba') await readFrame(f, buf!);
              else if (sandboxed) blitSandboxFrame(r, await sandboxFrame(f), f / fps, false);
              else await complete(f, false, () => null);
            },
            output: {
              write: async (buf, i) => {
                const k = from + i, ts = i / fps;
                if (kind === 'rgba64') {
                  const sample = new VideoSample(i420p10(new Uint16Array(buf!.buffer), W, H, planes!), { format: 'I420P10', codedWidth: W, codedHeight: H, timestamp: ts, duration: 1 / fps });
                  await encoderStep((video as VideoSampleSource).add(sample), opts.signal);
                  sample.close();
                } else if (kind === 'rgba') {
                  if (sampled.has(k)) thumbs.push({ frame: k, rgb: thumbOf({ rgba: buf!, width: W, height: H }, W, H) });
                  const sample = new VideoSample(buf!, { format: 'RGBA', codedWidth: W, codedHeight: H, timestamp: ts, duration: 1 / fps });
                  await encoderStep((video as VideoSampleSource).add(sample), opts.signal);
                  sample.close();
                } else {
                  if (sampled.has(k)) thumbs.push({ frame: k, rgb: thumbOf(canvas, W, H) });
                  await encoderStep((video as CanvasSource).add(ts, 1 / fps), opts.signal);
                  opts.onFrame?.(k, canvas);
                }
                opts.onProgress?.(k + 1, frames, weight(k + 1));
              },
            },
          })).end - f0;
          await encoderStep(output.finalize(), opts.signal);
        } catch (e) {
          // not awaited: a stalled encoder would hold the error back
          output.cancel().catch(() => {});
          throw e;
        }
        return { bytes: new Uint8Array(target.buffer!), end: k };
      };
      try {
        while (next < frames) {
          const seg = await segment(next, Math.min(frames, next + segFrames));
          await store.put(seg.bytes, next, seg.end);
          next = seg.end;
          // paused: the segment under way is written, the encoder let go; the next one starts on the way back
          const held = opts.paused?.();
          if (held && next < frames) { opts.onPaused?.(true); await held; opts.onPaused?.(false); aborted(opts.signal); }
        }
        opts.onWriting?.();
        const blob = await joinSegments(store, { container, fps, frames, estimate, picked: opts.picked, sound, stems, audioCodec, audioBps, subtitles: opts.subtitleTrack, signal: opts.signal, onSaved: (name) => { savedAs = name; } });
        await store.close();
        // the file read back: a difference is said and the file kept (plan D10)
        opts.onVerifying?.();
        check = await verifyExport(blob, { width: W, height: H, fps, frames, sound: !!sound, thumbs });
        aborted(opts.signal);
        return blob;
      } catch (e) {
        // stopped or failed: its segments go (a crash, which runs no code, keeps them to be taken up again)
        await store.close();
        throw e;
      }
    };
    const ext = container;
    let savedAs: string | undefined, check: ExportCheck | undefined;
    const audioWarn = audioFallback ? [t('export.webmForSound')] : [];
    const done = (blob: Blob, warnings: string[]): WebExportResult => ({ blob, ext, estimate, ...(savedAs ? { savedAs } : {}), ...(check ? { check } : {}), warnings: [...audioWarn, ...deepWarn, ...warnings] });
    if (opts.software) return done(await encode('prefer-software'), [t('export.softwareChosen')]);
    try {
      return done(await encode('no-preference'), deep ? [t('export.tenBitWith', { codec: deep.label })] : []);
    } catch (e) {
      if (!(e instanceof EncoderStalled)) throw e;
      // the hardware encoder stalled: the whole film again, encoded in software (slower, but it finishes)
      opts.onProgress?.(0, frames);
      return done(await encode('prefer-software'), [t('export.softwareEncoder', { s: ENCODE_LIMIT / 1000 })]);
    }
  } finally {
    // the graphics card given back at once: a page holds only so many contexts, and the preview needs its own
    r.dispose(true);
  }
}
