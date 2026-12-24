// The qualities and sizes of an exported film, named the same in the editor, on
// the command line (--quality, --size) and for a render online (plan D3). A
// quality is a bitrate: 4, 8, 14 and 26 Mb/s for a 1080p film at 30 frames a
// second, following the pixels to the power 0.75 and the square root of the rate;
// the file's weight is estimated from it. The default is the highest, the rate
// the export always had (DEC-6). Nothing here changes the document: the size and
// the rate are the export's.

export const EXPORT_LEVELS = ['light', 'normal', 'high', 'max'] as const;
export type ExportLevel = typeof EXPORT_LEVELS[number];
/** the rate every export had before the choice (about 26 Mb/s in 1080p) */
export const DEFAULT_EXPORT_LEVEL: ExportLevel = 'max';

/** Mb/s of each quality for a 1080p film at 30 fps, in H.264 */
const BASE_MBPS: Record<ExportLevel, number> = { light: 4, normal: 8, high: 14, max: 26 };
/** what a codec needs for the same picture, against H.264 */
const CODEC_FACTOR: Record<string, number> = { avc: 1, hevc: 0.6, vp9: 0.6, av1: 0.45, vp8: 1.2 };
/** the sound's kb/s at each quality: AAC (its usual steps) and Opus */
const AUDIO_KBPS: Record<'aac' | 'opus', Record<ExportLevel, number>> = {
  aac: { light: 96, normal: 128, high: 160, max: 192 },
  opus: { light: 64, normal: 96, high: 128, max: 160 },
};

export const isExportLevel = (v: unknown): v is ExportLevel => typeof v === 'string' && (EXPORT_LEVELS as readonly string[]).includes(v);

/** the video's bits a second at a quality, a size and a rate */
export function videoBitrate(level: ExportLevel, width: number, height: number, fps: number, codec = 'avc'): number {
  const pixels = (width * height) / (1920 * 1080);
  return Math.round(BASE_MBPS[level] * 1e6 * pixels ** 0.75 * Math.sqrt(fps / 30) * (CODEC_FACTOR[codec] ?? 1));
}

/** the sound's bits a second at a quality */
export const audioBitrate = (level: ExportLevel, codec: 'aac' | 'opus' = 'aac') => AUDIO_KBPS[codec][level] * 1000;

/** a container's share over its streams */
const OVERHEAD = 1.01;

/** the estimated weight of a film in bytes */
export const estimateBytes = (seconds: number, videoBps: number, audioBps = 0) => Math.round(((videoBps + audioBps) * seconds * OVERHEAD) / 8);

/** the video's bits a second for a file of at most `maxBytes` (a message's limit), its sound counted; never below 100 kb/s */
export const bitrateForBytes = (maxBytes: number, seconds: number, audioBps = 0) => Math.max(100_000, Math.floor((maxBytes * 8) / OVERHEAD / Math.max(seconds, 1e-3) - audioBps));

/** the sizes offered, by their short side */
export const EXPORT_SIZES = [2160, 1440, 1080, 720, 480] as const;

/** a size as it is written: 720p, 4k, or a percentage (50%) */
export type ExportSize = string;

/**
 * The film's size for a written size: "720p" puts its short side at 720 (a portrait film too), "4k"
 * at 2160, "50%" halves it; even sides, as the encoders need. Null for a size that is not one.
 */
export function exportSizeOf(width: number, height: number, size: ExportSize): { width: number; height: number; scale: number } | null {
  const s = size.trim().toLowerCase();
  let scale: number;
  const pct = /^(\d+(?:\.\d+)?)\s*%$/.exec(s), p = /^(\d{3,4})p$/.exec(s);
  if (pct) scale = Number(pct[1]) / 100;
  else if (p) scale = Number(p[1]) / Math.min(width, height);
  else if (s === '4k') scale = 2160 / Math.min(width, height);
  else return null;
  if (!(scale > 0) || scale > 8) return null;
  const even = (v: number) => Math.max(2, Math.round((v * scale) / 2) * 2);
  return { width: even(width), height: even(height), scale: even(width) / width };
}
