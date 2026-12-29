// What a file brought into a project is checked for on the way in (plan C17), so it never fails
// later in silence: a video or a sound whose codec this browser cannot decode (ProRes, H.265 on
// some machines…) is refused at once with what to do; an animated GIF or WebP, which a picture
// layer shows still, is offered as a video, made here from its frames.

import { ALL_FORMATS, BlobSource, BufferTarget, CanvasSource, Input, Mp4OutputFormat, Output, Quality } from 'mediabunny';
import { encodableVideo } from './encoders.ts';
import { extensionOf, formatOf, PICTURES_CONVERTED } from '@tramme/project';
import { readTiff } from '@tramme/interop';
import { AVC_FROM_STREAM } from './avc.ts';
import { canvas } from './perception.ts';
import { t } from './i18n/index.ts';

/** what the player finds in a media file: its picture and its sound, each with its codec and whether this browser decodes it */
export interface MediaProbe {
  video?: { codec: string | null; decodable: boolean };
  audio?: { codec: string | null; decodable: boolean };
  /** the player could not read the file at all */
  unreadable?: true;
}

/** the file read by the player, its tracks tried; null where this browser cannot decode anything (no WebCodecs), so nothing can be told */
export async function probeMedia(file: Blob): Promise<MediaProbe | null> {
  if (typeof VideoDecoder === 'undefined' && typeof AudioDecoder === 'undefined') return null;
  let input: Input | undefined;
  try {
    input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    const v = await input.getPrimaryVideoTrack(), a = await input.getPrimaryAudioTrack();
    return {
      ...(v ? { video: { codec: v.codec ?? null, decodable: await v.canDecode() } } : {}),
      ...(a ? { audio: { codec: a.codec ?? null, decodable: await a.canDecode() } } : {}),
    };
  } catch {
    return { unreadable: true };
  } finally { input?.dispose(); }
}

/** the extension a container is kept under, by the type the player reads in it */
const EXT_OF_MIME: Record<string, string> = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm', 'video/x-matroska': 'mkv', 'video/MP2T': 'ts', 'video/mp2t': 'ts', 'audio/mp4': 'm4a', 'audio/webm': 'weba', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/wave': 'wav', 'audio/x-wav': 'wav', 'audio/mpeg': 'mp3', 'audio/flac': 'flac', 'audio/aac': 'aac' };

/**
 * A file whose name says nothing a project takes (no extension, a wrong one)
 * read by its first bytes (plan N1): a video when the player finds pictures
 * in it, a sound when it finds sound alone, with the extension its container
 * is kept under; null when it holds neither.
 */
export async function mediaByContent(file: Blob): Promise<{ kind: 'video' | 'audio'; ext: string } | null> {
  let input: Input | undefined;
  try {
    input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    const mime = (await input.getFormat()).mimeType.split(';')[0], v = await input.getPrimaryVideoTrack(), a = await input.getPrimaryAudioTrack();
    if (!v && !a) return null;
    const kind = v ? 'video' : 'audio';
    // a container the project does not keep (Ogg video, AVI…) is not given another's name
    const ext = EXT_OF_MIME[mime] ?? EXT_OF_MIME[mime.toLowerCase()];
    if (!ext) return null;
    // a sound alone in a video's container is kept under the sound's extension
    return { kind, ext: kind === 'audio' && ext === 'mp4' ? 'm4a' : kind === 'audio' && ext === 'webm' ? 'weba' : kind === 'audio' && ext === 'mkv' ? 'weba' : ext };
  } catch { return null; } finally { input?.dispose(); }
}

/** a file brought in, renamed after what it holds when its name says nothing a project takes and its bytes are a video or a sound; as it was otherwise */
export async function knownName(file: File): Promise<File> {
  if (formatOf(file.name)) return file;
  if (PICTURES_CONVERTED.includes(extensionOf(file.name))) return (await pictureAsPng(file)) ?? file;
  const found = await mediaByContent(file);
  return found ? new File([file], `${file.name.replace(/\.[^./]*$/, '') || 'media'}.${found.ext}`, { type: file.type, lastModified: file.lastModified }) : file;
}

/**
 * A picture a project does not keep as it is (TIFF, HEIC, BMP) made into a
 * PNG as it comes in (plan N1.4): a TIFF read here, the others by the
 * browser when it knows them; null when neither can, so it is refused with
 * what to do.
 */
export async function pictureAsPng(file: File): Promise<File | null> {
  const name = `${file.name.replace(/\.[^./]*$/, '') || 'picture'}.png`;
  try {
    let c: HTMLCanvasElement | OffscreenCanvas;
    if (/^tiff?$/.test(extensionOf(file.name))) {
      const p = readTiff(new Uint8Array(await file.arrayBuffer()));
      c = new OffscreenCanvas(p.width, p.height);
      (c.getContext('2d') as OffscreenCanvasRenderingContext2D).putImageData(new ImageData(p.rgba as Uint8ClampedArray<ArrayBuffer>, p.width, p.height), 0, 0);
    } else {
      const bitmap = await createImageBitmap(file);
      c = new OffscreenCanvas(bitmap.width, bitmap.height);
      (c.getContext('2d') as OffscreenCanvasRenderingContext2D).drawImage(bitmap, 0, 0);
      bitmap.close();
    }
    const png = await (c as OffscreenCanvas).convertToBlob({ type: 'image/png' });
    return new File([png], name, { type: 'image/png', lastModified: file.lastModified });
  } catch (e) { console.warn('[tramme] picture not read:', (e as Error).message); return null; }
}

/** what to say of a media file before it is imported: a refusal (and why, and what to do), a warning it is imported with, or nothing */
export type MediaVerdict = { refuse: string } | { warn: string } | null;

export function verdictOf(name: string, type: 'video' | 'audio', p: MediaProbe): MediaVerdict {
  const unknown = t('common.unknown');
  if (type === 'video') {
    if (p.unreadable || !p.video) return { refuse: t('panel.videoUnreadableName', { name }) };
    if (!p.video.decodable) return { refuse: t('panel.videoCodecName', { name, codec: p.video.codec ?? unknown }) };
    if (p.audio && !p.audio.decodable) return { warn: t('panel.videoSilentName', { name, codec: p.audio.codec ?? unknown }) };
    return null;
  }
  if (p.unreadable || !p.audio) return { refuse: t('panel.soundUnreadableName', { name }) };
  if (!p.audio.decodable) return { refuse: t('panel.soundCodecName', { name, codec: p.audio.codec ?? unknown }) };
  return null;
}

/** a video or a sound tried before it is imported; null when it plays, or when this browser cannot tell */
export async function checkMedia(file: File, type: 'video' | 'audio'): Promise<MediaVerdict> {
  const p = await probeMedia(file);
  return p ? verdictOf(file.name, type, p) : null;
}

// ── animated pictures ─────────────────────────────────────────

/** an animated GIF or WebP: how many frames, and whether it has transparent parts; null for a still picture or another file */
export function animationOf(b: Uint8Array): { frames: number; alpha: boolean } | null {
  const ascii = (at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));
  if (ascii(0, 3) === 'GIF') return gifAnimation(b);
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return webpAnimation(b, ascii);
  return null;
}

/** a GIF's blocks walked: its pictures counted, its transparency read from the graphic control extensions */
function gifAnimation(b: Uint8Array): { frames: number; alpha: boolean } | null {
  let i = 13, frames = 0, alpha = false;
  const table = (flags: number) => ((flags & 0x80) ? 3 * (1 << ((flags & 7) + 1)) : 0);
  const blocks = () => { while (i < b.length && b[i] !== 0) i += b[i] + 1; i++; };
  if (b.length < 13) return null;
  i += table(b[10]);
  while (i < b.length) {
    const id = b[i];
    if (id === 0x3b) break;
    if (id === 0x21) {
      if (b[i + 1] === 0xf9 && (b[i + 3] & 1)) alpha = true;
      i += 2; blocks();
    } else if (id === 0x2c) {
      frames++;
      i += 10 + table(b[i + 9]) + 1; blocks();
    } else break;
  }
  return frames > 1 ? { frames, alpha } : null;
}

/** a WebP's chunks read: animated when its VP8X header says so, its frames the ANMF chunks */
function webpAnimation(b: Uint8Array, ascii: (at: number, n: number) => string): { frames: number; alpha: boolean } | null {
  let i = 12, frames = 0, animated = false, alpha = false;
  while (i + 8 <= b.length) {
    const tag = ascii(i, 4), size = b[i + 4] | (b[i + 5] << 8) | (b[i + 6] << 16) | (b[i + 7] << 24);
    if (tag === 'VP8X') { animated = !!(b[i + 8] & 0x02); alpha = !!(b[i + 8] & 0x10); }
    if (tag === 'ANMF') frames++;
    i += 8 + size + (size & 1);
  }
  return animated && frames > 1 ? { frames, alpha } : null;
}

/** an animated picture's first bytes, enough to tell (a GIF's second picture comes early, a WebP says so in its header) */
export async function animatedPicture(file: File): Promise<{ frames: number; alpha: boolean } | null> {
  const ext = extensionOf(file.name);
  if (ext !== 'gif' && ext !== 'webp') return null;
  return animationOf(new Uint8Array(await file.slice(0, Math.min(file.size, 8 << 20)).arrayBuffer()));
}

/**
 * An animated GIF or WebP made into an MP4 video, frame for frame at its own pace (WebCodecs: the
 * browser decodes the picture and encodes the video). Its transparent parts come out black.
 */
export async function animatedToVideo(file: File, progress?: (done: number, total: number) => void): Promise<File> {
  if (typeof ImageDecoder === 'undefined' || typeof VideoEncoder === 'undefined') throw new Error(t('panel.cannotMakeVideoHere'));
  const type = file.type || (extensionOf(file.name) === 'gif' ? 'image/gif' : 'image/webp');
  const decoder = new ImageDecoder({ data: await file.arrayBuffer(), type });
  try {
    await decoder.tracks.ready;
    const total = decoder.tracks.selectedTrack?.frameCount ?? 1;
    const first = (await decoder.decode({ frameIndex: 0 })).image;
    const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
    const W = even(first.displayWidth), H = even(first.displayHeight);
    first.close();
    const codec = await encodableVideo(['avc', 'vp9', 'av1'], { width: W, height: H });
    if (!codec) throw new Error(t('panel.cannotMakeVideoHere'));
    const out = canvas(W, H), target = new BufferTarget();
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
    const video = new CanvasSource(out.c, { codec, quality: new Quality('high'), ...(codec === 'avc' ? AVC_FROM_STREAM : {}) });
    output.addVideoTrack(video);
    await output.start();
    try {
      let at = 0;
      for (let i = 0; i < total; i++) {
        const frame = (await decoder.decode({ frameIndex: i })).image;
        // a frame of no length plays for a tenth of a second, as browsers show it
        const seconds = (frame.duration ?? 0) / 1e6 >= 0.02 ? (frame.duration ?? 0) / 1e6 : 0.1;
        out.g.fillStyle = '#000';
        out.g.fillRect(0, 0, W, H);
        out.g.drawImage(frame, 0, 0, W, H);
        frame.close();
        await video.add(at, seconds);
        at += seconds;
        progress?.(i + 1, total);
      }
      await output.finalize();
    } catch (e) { await output.cancel(); throw e; }
    return new File([target.buffer!], file.name.replace(/\.[^.]+$/, '') + '.mp4', { type: 'video/mp4' });
  } finally { decoder.close(); }
}
