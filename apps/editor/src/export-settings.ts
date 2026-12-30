// The export's quality, size and rate, as the panel sets them (plan D3): kept
// for each project on this device, never in the document (the export renders the
// same document otherwise). The options the export takes, and the weight they
// make, come from the same settings.

import { signal } from '@preact/signals';
import { audioBitrate, bitrateForBytes, type CloudSettings, type Composition, DEFAULT_EXPORT_LEVEL, estimateBytes, type ExportLevel, exportSizeOf, FRAME_RATES, isExportLevel, readCloudSettings, videoBitrate } from '@tramme/core';
import type { VideoCodec } from 'mediabunny';
import type { WebFormat } from './formats.ts';
import type { GifDither } from './gif/encoder.ts';
import type { AnimatedType, ImageType, SoundContainer } from './webexport.ts';
import { BATCH_BY, type BatchBy } from './export-batch.ts';
import { COVER_LEAST_WIDTH, COVER_MOST_BYTES } from './cover.ts';

/** how the bitrate is chosen: by the quality, in Mb/s, or by a weight not to pass */
export type RateBy = 'quality' | 'bitrate' | 'weight';

export interface ExportSettings {
  level: ExportLevel;
  /** 'own': the composition's size (or the destination's); else 2160p…480p, or a percentage */
  size: string;
  codec?: VideoCodec;
  rateBy: RateBy;
  mbps?: number;
  maxMb?: number;
  /** frames a second; none: the composition's (or the destination's) */
  fps?: number;
  audioKbps?: number;
  /** seconds between key frames */
  keyInterval?: number;
  /** GIF (plan D5): the dithering, the times it plays (0 forever), a weight not to pass in MB */
  gifDither?: GifDither;
  gifLoop?: number;
  gifMaxMb?: number;
  /** Image (plan D6): its type, ×1 to ×3, the quality of a lossy type (0.5 to 1), a contact sheet of this many frames */
  imageType?: ImageType;
  imageScale?: number;
  imageQuality?: number;
  sheet?: number;
  /** Sound alone (plan D7): the file's kind, its depth (WAV), its rate, the stems beside the mix */
  soundContainer?: SoundContainer;
  soundBits?: 16 | 24 | 32;
  soundRate?: 44100 | 48000;
  stems?: boolean;
  /** marks to line the sound files up elsewhere (plan M14): a beep before the film, or the markers as cue points of the WAV */
  syncMarks?: 'pop' | 'markers';
  /** a film's stems as sound tracks of their own, after the mix (plan M14) */
  stemTracks?: boolean;
  /** Animated picture (plan D9): its kind, the quality of a lossy kind (0.5 to 1), the times it plays (0 forever) */
  animatedType?: AnimatedType;
  animatedQuality?: number;
  animatedLoop?: number;
  /** a transparent background (plan D15): the composition's background left out of the export, in the formats that keep alpha */
  transparent?: boolean;
  /** SVG (plan D16): the text as outlines, its fonts left out */
  svgOutline?: boolean;
  /** SVG: the whole film as an animated SVG rather than the picture at the playhead */
  svgAnimated?: boolean;
  /** the captions (plan D17): burned in the picture (undefined), apart, or both; and the file they go apart in */
  subtitles?: 'separate' | 'both';
  subtitleFormat?: 'vtt' | 'ass' | 'txt';
  /** the film for review (plan D18): its burn-in, both on unless turned off */
  reviewName?: boolean;
  reviewTimecode?: boolean;
  /** several files (plan D14): cut by markers, scenes, compositions or languages, named from a pattern */
  batchBy?: BatchBy;
  namePattern?: string;
}

export const DEFAULT_EXPORT_SETTINGS: ExportSettings = { level: DEFAULT_EXPORT_LEVEL, size: 'own', rateBy: 'quality' };

/** the sizes the panel offers, by their short side, then percentages */
export const SIZE_CHOICES = ['own', '2160p', '1440p', '1080p', '720p', '480p', '200%', '150%', '75%', '50%', '25%'] as const;
export const FPS_CHOICES = FRAME_RATES;
export const CODEC_CHOICES: { codec: VideoCodec; label: string; containers: WebFormat[] }[] = [
  { codec: 'avc', label: 'H.264', containers: ['mp4'] },
  { codec: 'hevc', label: 'HEVC (H.265)', containers: ['mp4'] },
  { codec: 'av1', label: 'AV1', containers: ['mp4', 'webm'] },
  { codec: 'vp9', label: 'VP9', containers: ['mp4', 'webm'] },
];

export const exportSettings = signal<ExportSettings>(DEFAULT_EXPORT_SETTINGS);

const key = (projectId: string) => `tramme.export.${projectId}`;

/** a project's settings as last chosen on this device; the defaults otherwise (and for anything unreadable) */
export function loadExportSettings(projectId: string): ExportSettings {
  try {
    const v = JSON.parse(localStorage.getItem(key(projectId)) ?? 'null') as Partial<ExportSettings> | null;
    if (!v || typeof v !== 'object') return DEFAULT_EXPORT_SETTINGS;
    const num = (x: unknown, lo: number, hi: number) => (typeof x === 'number' && x >= lo && x <= hi ? x : undefined);
    return {
      level: isExportLevel(v.level) ? v.level : DEFAULT_EXPORT_LEVEL,
      size: typeof v.size === 'string' && (SIZE_CHOICES as readonly string[]).includes(v.size) ? v.size : 'own',
      codec: CODEC_CHOICES.some((c) => c.codec === v.codec) ? v.codec : undefined,
      rateBy: v.rateBy === 'bitrate' || v.rateBy === 'weight' ? v.rateBy : 'quality',
      mbps: num(v.mbps, 0.1, 500), maxMb: num(v.maxMb, 0.1, 100_000), fps: num(v.fps, 1, 240), audioKbps: num(v.audioKbps, 32, 512), keyInterval: num(v.keyInterval, 0.1, 60),
      gifDither: v.gifDither === 'bayer' || v.gifDither === 'diffusion' ? v.gifDither : undefined, gifLoop: num(v.gifLoop, 0, 100), gifMaxMb: num(v.gifMaxMb, 0.1, 1000),
      imageType: v.imageType === 'jpeg' || v.imageType === 'webp' || v.imageType === 'avif' ? v.imageType : undefined, imageScale: num(v.imageScale, 1, 3), imageQuality: num(v.imageQuality, 0.3, 1), sheet: num(v.sheet, 0, 64),
      soundContainer: v.soundContainer === 'm4a' || v.soundContainer === 'mp3' ? v.soundContainer : undefined, soundBits: v.soundBits === 24 || v.soundBits === 32 ? v.soundBits : undefined, soundRate: v.soundRate === 44100 ? 44100 : undefined, stems: v.stems === true ? true : undefined, syncMarks: v.syncMarks === 'pop' || v.syncMarks === 'markers' ? v.syncMarks : undefined, stemTracks: v.stemTracks === true ? true : undefined,
      animatedType: v.animatedType === 'avif' || v.animatedType === 'apng' || v.animatedType === 'sprites' ? v.animatedType : undefined, animatedQuality: num(v.animatedQuality, 0.3, 1), animatedLoop: num(v.animatedLoop, 0, 100),
      transparent: v.transparent === true ? true : undefined,
      svgOutline: v.svgOutline === true ? true : undefined,
      svgAnimated: v.svgAnimated === true ? true : undefined,
      subtitles: v.subtitles === 'separate' || v.subtitles === 'both' ? v.subtitles : undefined,
      subtitleFormat: v.subtitleFormat === 'vtt' || v.subtitleFormat === 'ass' || v.subtitleFormat === 'txt' ? v.subtitleFormat : undefined,
      reviewName: v.reviewName === false ? false : undefined, reviewTimecode: v.reviewTimecode === false ? false : undefined,
      batchBy: BATCH_BY.includes(v.batchBy as BatchBy) ? v.batchBy : undefined, namePattern: typeof v.namePattern === 'string' && v.namePattern.length <= 200 ? v.namePattern : undefined,
    };
  } catch { return DEFAULT_EXPORT_SETTINGS; }
}

export function saveExportSettings(projectId: string, s: ExportSettings) {
  exportSettings.value = s;
  try { localStorage.setItem(key(projectId), JSON.stringify(s)); } catch { /* private mode, or full: the defaults next time */ }
}

/** the export's options from the settings, for a composition (and a destination's size and rate, plan D1) */
export function exportOptionsOf(s: ExportSettings, c: Composition, target?: { scale: number; fps: number } | null, format?: WebFormat) {
  const sized = s.size === 'own' ? null : exportSizeOf(c.width, c.height, s.size);
  // a picture: ×1 to ×3 over the size chosen (plan D6)
  const scale = (sized?.scale ?? target?.scale ?? 1) * (format === 'image' && !s.sheet ? s.imageScale ?? 1 : 1);
  return {
    scale: scale === 1 ? undefined : scale,
    fps: s.fps ?? target?.fps,
    width: Math.round(c.width * scale), height: Math.round(c.height * scale),
    level: s.level, codec: s.codec, keyInterval: s.keyInterval,
    audioBitrate: s.audioKbps ? s.audioKbps * 1000 : undefined,
    bitrate: s.rateBy === 'bitrate' && s.mbps ? Math.round(s.mbps * 1e6) : undefined,
    maxBytes: format === 'gif' ? (s.gifMaxMb ? Math.round(s.gifMaxMb * 1e6) : undefined) : s.rateBy === 'weight' && s.maxMb ? Math.round(s.maxMb * 1e6) : undefined,
    dither: s.gifDither, loop: s.gifLoop,
    // a film's thumbnail kept to what the platforms take (plan S14.4)
    image: { type: c.cover && !s.sheet && s.imageType !== 'jpeg' ? 'png' : s.imageType ?? 'png', quality: s.imageQuality, sheet: s.sheet, ...(c.cover && !s.sheet ? { maxBytes: COVER_MOST_BYTES, leastWidth: COVER_LEAST_WIDTH } : {}) },
    sound: { container: s.soundContainer ?? 'wav', bits: s.soundBits, rate: s.soundRate, stems: s.stems, sync: s.syncMarks },
    stemTracks: (format === 'mp4' || format === 'webm') && s.stemTracks ? true : undefined,
    animated: { type: s.animatedType ?? 'webp', quality: s.animatedQuality, loop: s.animatedLoop },
    outlineText: format === 'svg' && s.svgOutline ? true : undefined,
    animatedSvg: format === 'svg' && s.svgAnimated ? true : undefined,
    subtitles: s.subtitles ? { mode: s.subtitles, format: s.subtitleFormat ?? 'srt' } as const : undefined,
  };
}

/** the weight a film of `seconds` would have with these options, bytes (null for a format whose weight is not a bitrate) */
export function estimateOf(format: WebFormat, o: ReturnType<typeof exportOptionsOf>, fps: number, seconds: number, sound: boolean): number | null {
  if (format !== 'mp4' && format !== 'webm') return null;
  const audioBps = sound ? o.audioBitrate ?? audioBitrate(o.level, format === 'webm' ? 'opus' : 'aac') : 0;
  const levelBps = videoBitrate(o.level, o.width, o.height, fps, o.codec ?? (format === 'webm' ? 'vp9' : 'avc'));
  const videoBps = o.bitrate ?? (o.maxBytes ? Math.min(levelBps, bitrateForBytes(o.maxBytes, seconds, audioBps)) : levelBps);
  return estimateBytes(seconds, videoBps, audioBps);
}

/** whether a format keeps transparency as chosen: WebM (8 bits), PNG, GIF, the animated pictures, an image but JPEG; never MP4 */
export function keepsAlpha(format: WebFormat, s: Pick<ExportSettings, 'imageType'>, depth: 8 | 10 = 8): boolean {
  if (format === 'webm') return depth === 8;
  if (format === 'image') return (s.imageType ?? 'png') !== 'jpeg';
  return format === 'png' || format === 'gif' || format === 'animated';
}

/** the document with a composition's background left out (core, export-settings.ts: the command line and the online render use it too) */
export { transparentDoc } from '@tramme/core';

/**
 * What the online render is asked for from the panel (plan D20): the film's
 * kind, quality, size, rate, part and transparency, as core reads them; and
 * the panel's choices it does not take, to say so before it is asked.
 */
export function cloudRequestOf(format: WebFormat, s: ExportSettings, opts: { range?: [number, number]; depth?: 8 | 10; samples?: string } = {}): { settings: CloudSettings; render?: 'fast'; unsupported: CloudUnsupported[] } {
  const unsupported: CloudUnsupported[] = [];
  const kind = (['mp4', 'webm', 'gif', 'png'] as const).find((f) => f === format);
  if (!kind) unsupported.push('format');
  const asked: CloudSettings = {
    format: kind ?? 'mp4', level: s.level,
    ...(s.size !== 'own' ? { size: s.size } : {}), ...(s.fps ? { fps: s.fps } : {}),
    ...(opts.range ? { from: opts.range[0], to: opts.range[1] } : {}),
    ...(s.transparent ? { transparent: true } : {}),
  };
  const settings = readCloudSettings(asked);
  if (asked.transparent && !settings.transparent) unsupported.push('transparent');
  if (kind === 'mp4' || kind === 'webm') {
    if (s.codec && s.codec !== (kind === 'webm' ? 'vp9' : 'avc')) unsupported.push('codec');
    if (s.rateBy !== 'quality') unsupported.push('rate');
    if (s.keyInterval) unsupported.push('keyInterval');
    if (s.audioKbps) unsupported.push('audio');
    if (opts.depth === 10) unsupported.push('depth');
  }
  if (kind === 'gif' && (s.gifDither || s.gifLoop !== undefined || s.gifMaxMb)) unsupported.push('gif');
  if (s.subtitles) unsupported.push('subtitles');
  if (opts.samples && opts.samples !== 'doc' && opts.samples !== 'fast') unsupported.push('blur');
  return { settings, ...(opts.samples === 'fast' ? { render: 'fast' as const } : {}), unsupported };
}

/** a panel choice the online render does not take */
export type CloudUnsupported = 'format' | 'transparent' | 'codec' | 'rate' | 'keyInterval' | 'audio' | 'depth' | 'gif' | 'subtitles' | 'blur';

