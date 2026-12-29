// ffmpeg side: encoders for raw frames streamed from the render page, with
// the document's sound, already mixed by the page (the mixer of the editor).
// Two qualities: fast (the default, for the web and social networks: the
// encoder's quick preset) and master (the slow preset, the smallest file for
// the best picture, for a film that is edited or archived further).
//   mp4   H.264 High, BT.709, AAC-LC 320 kb/s (frames in YUV 4:2:0)
//   mov   ProRes 4444 with alpha, PCM audio (frames in straight RGBA); with alphaCodec hevc, HEVC with
//         alpha from the Mac's VideoToolbox (Safari, QuickTime), AAC audio
//   webm  VP9 with alpha, Opus audio
//   gif   two-pass palette, no audio
//   png   numbered PNG sequence with alpha, no audio

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import ffmpegPath from 'ffmpeg-static';
import { audioBitrate, ffmetadata, rateArg, videoBitrate, type Chapter, type ExportLevel } from '@tramme/core';
import type { HardwareEncoder } from './hardware.ts';

export const FFMPEG = ffmpegPath as unknown as string;
export type VideoFormat = 'mp4' | 'mov' | 'webm' | 'gif' | 'png';
export const VIDEO_FORMATS: VideoFormat[] = ['mp4', 'mov', 'webm', 'gif', 'png'];

/** pixel layout the page must send for a format: at 10 bits, 16-bit RGBA read from the half-float frame */
export const frameKind = (f: VideoFormat, depth: 8 | 10 = 8): 'yuv' | 'rgba' | 'rgba64' => (depth === 10 ? 'rgba64' : f === 'mp4' ? 'yuv' : 'rgba');

/** the formats that take 10 bits: H.265 Main 10 (mp4), ProRes 4444 (mov), VP9 profile 2 (webm), 16-bit PNG */
export const DEEP_FORMATS: VideoFormat[] = ['mp4', 'mov', 'webm', 'png'];

const COLOR = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];

/** an HDR signal: PQ (HDR10) or HLG, in BT.2020 (the page writes it: Compositor.readRGBA16) */
export type HdrSignal = 'pq' | 'hlg';
/** the formats that carry an HDR signal: H.265 Main 10, ProRes 4444, VP9 profile 2 */
export const HDR_FORMATS: VideoFormat[] = ['mp4', 'mov', 'webm'];
const hdrColor = (hdr: HdrSignal) => ['-colorspace', 'bt2020nc', '-color_primaries', 'bt2020', '-color_trc', hdr === 'pq' ? 'smpte2084' : 'arib-std-b67', '-color_range', 'tv'];
/**
 * x265's HDR tags; PQ adds the HDR10 metadata: a P3 D65 mastering display of 1000 cd/m², and the light
 * levels of a film whose white is the reference white (203) and whose brightest pixel is no brighter
 */
const x265Hdr = (hdr: HdrSignal) => hdr === 'pq'
  ? ':hdr10=1:hdr10-opt=1:repeat-headers=1:colorprim=bt2020:transfer=smpte2084:colormatrix=bt2020nc:master-display=G(13250,34500)B(7500,3000)R(34000,16000)WP(15635,16450)L(10000000,1):max-cll=203,203'
  : ':repeat-headers=1:colorprim=bt2020:transfer=arib-std-b67:colormatrix=bt2020nc';

/** fast: the quick encoder settings (the default); master: the slow ones, the best picture for its size */
export type ExportQuality = 'fast' | 'master';

/** H.264 at each quality: the preset and the CRF (lower is better and bigger) unless one is given */
const H264: Record<ExportQuality, { preset: string; crf: number }> = { fast: { preset: 'veryfast', crf: 18 }, master: { preset: 'slow', crf: 16 } };
/** VP9's speed at each quality (higher is faster) */
const VP9_CPU: Record<ExportQuality, string> = { fast: '4', master: '2' };

/** audio: the mixed sound of the rendered span, a WAV starting at its first frame */
export interface EncoderJob {
  format: VideoFormat; W: number; H: number; fps: number; frames: number; out: string; audio?: string; crf?: number;
  /** fast (default) or master */
  quality?: ExportQuality;
  /** a fast 8-bit H.264 encoded by the machine's video chip (hardware.ts) */
  hardware?: HardwareEncoder | null;
  /** png: the number of the first image (a segment of a parallel export writes its own) */
  startNumber?: number;
  /** bits a channel: 10 writes H.265 Main 10, ProRes from 16-bit frames, VP9 profile 2, 16-bit PNG */
  depth?: 8 | 10;
  /** an HDR signal (10 bits only): the frames come as PQ or HLG in BT.2020 and are tagged so */
  hdr?: HdrSignal;
  /** a quality as the editor names it (plan D3): the video and the sound at its bitrates, in place of the CRF */
  level?: ExportLevel;
  /** mov: the codec carrying the transparency, ProRes 4444 (default) or HEVC with alpha (a Mac's encoder, plan D9) */
  alphaCodec?: AlphaCodec;
}
export type AlphaCodec = 'prores' | 'hevc';
/** HEVC with transparency: the Mac's VideoToolbox encoder (hardware.ts tries it) */
export const HEVC_ALPHA: HardwareEncoder = { name: 'hevc_videotoolbox', args: ['-alpha_quality', '0.75', '-q:v', '65', '-tag:v', 'hvc1'], pixFmt: 'bgra' };

/** the sound's codec in each container */
const AUDIO_CODEC: Partial<Record<VideoFormat, string[]>> = {
  mp4: ['-c:a', 'aac', '-profile:a', 'aac_low', '-b:a', '320k', '-ar', '48000'],
  mov: ['-c:a', 'pcm_s24le', '-ar', '48000'],
  webm: ['-c:a', 'libopus', '-b:a', '192k', '-ar', '48000'],
};

/** ffmpeg's arguments to encode raw frames read on stdin */
export function encoderArgs({ format, W, H, fps, frames, out, audio, crf, startNumber = 0, depth = 8, quality = 'fast', hardware, hdr, level, alphaCodec }: EncoderJob): string[] {
  if (depth === 10 && !DEEP_FORMATS.includes(format)) throw new Error(`${format} has no 10-bit form (${DEEP_FORMATS.join(', ')})`);
  if (hdr && (depth !== 10 || !HDR_FORMATS.includes(format))) throw new Error(`HDR is written at 10 bits in ${HDR_FORMATS.join(', ')}`);
  const color = hdr ? hdrColor(hdr) : COLOR;
  const deep = depth === 10;
  const dur = (frames / fps).toFixed(6);
  const pix = deep ? ['-pix_fmt', 'rgba64le'] : format === 'mp4' ? ['-pix_fmt', 'yuv420p', ...COLOR] : ['-pix_fmt', 'rgba'];
  const accelerated = format === 'mp4' && !deep && quality === 'fast' && crf === undefined && level === undefined ? hardware : null;
  // a quality: the bitrate the editor gives it, held within a buffer of two seconds' worth (a CRF given wins)
  const rated = level && crf === undefined ? (codec: string) => { const b = videoBitrate(level, W, H, fps, codec); return ['-b:v', String(b), '-maxrate', String(Math.round(b * 1.5)), '-bufsize', String(b * 2)]; } : null;
  const sound = (container: 'mp4' | 'webm') => (level ? [...AUDIO_CODEC[container]!.filter((_, i, a) => a[i - 1] !== '-b:a' && a[i] !== '-b:a'), '-b:a', `${audioBitrate(level, container === 'webm' ? 'opus' : 'aac') / 1000}k`] : AUDIO_CODEC[container]!);
  const args = ['-y', '-hide_banner', '-loglevel', 'error', ...(accelerated?.inputArgs ?? []), '-f', 'rawvideo', ...pix, '-s', `${W}x${H}`, '-r', rateArg(fps), '-i', '-'];
  const withAudio = !!audio && (format === 'mp4' || format === 'mov' || format === 'webm');
  if (withAudio) args.push('-i', audio, '-map', '0:v', '-map', '1:a');
  else if (format !== 'gif') args.push('-map', '0:v');
  // swscale names the BT.2020 non-constant-luminance matrix bt2020 (bt2020nc is unknown before ffmpeg 7)
  const toTv = ['-vf', `scale=out_color_matrix=${hdr ? 'bt2020' : 'bt709'}:out_range=tv`];
  switch (format) {
    case 'mp4':
      // 10 bits: H.265 Main 10, tagged hvc1 (QuickTime, Safari)
      if (deep) { args.push(...toTv, '-c:v', 'libx265', '-preset', quality === 'master' ? 'slow' : 'fast', ...(rated?.('hevc') ?? ['-crf', String(crf ?? 16)]), '-profile:v', 'main10', '-pix_fmt', 'yuv420p10le', ...color, '-tag:v', 'hvc1', '-x265-params', `log-level=error${hdr ? x265Hdr(hdr) : ''}`, ...(withAudio ? sound('mp4') : []), '-t', dur, '-movflags', '+faststart', out); break; }
      if (accelerated) {
        args.push('-c:v', accelerated.name, ...accelerated.args, '-pix_fmt', accelerated.pixFmt, ...COLOR, '-g', String(fps * 2),
          ...(withAudio ? AUDIO_CODEC.mp4! : []), '-t', dur, '-movflags', '+faststart', out);
        break;
      }
      args.push('-c:v', 'libx264', '-preset', H264[quality].preset, ...(rated?.('avc') ?? ['-crf', String(crf ?? H264[quality].crf)]), '-profile:v', 'high', '-pix_fmt', 'yuv420p', ...COLOR, '-g', String(fps * 2), '-bf', '2',
        ...(withAudio ? sound('mp4') : []), '-t', dur, '-movflags', '+faststart', out);
      break;
    case 'mov':
      // HEVC with alpha: what Safari plays with its transparency, 8 bits, the sound in AAC
      if (alphaCodec === 'hevc') {
        if (deep) throw new Error('HEVC with transparency is written at 8 bits');
        args.push('-c:v', HEVC_ALPHA.name, ...HEVC_ALPHA.args, '-pix_fmt', HEVC_ALPHA.pixFmt, ...COLOR, '-g', String(fps * 2),
          ...(withAudio ? sound('mp4') : []), '-t', dur, '-movflags', '+faststart', out);
        break;
      }
      args.push(...toTv, '-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le', '-alpha_bits', '16', '-vendor', 'apl0', ...color,
        ...(withAudio ? AUDIO_CODEC.mov! : []), '-t', dur, out);
      break;
    case 'webm':
      // 10 bits: VP9 profile 2, without its alpha (VP9 carries no 10-bit alpha)
      args.push(...toTv, '-c:v', 'libvpx-vp9', ...(deep ? ['-profile:v', '2', '-pix_fmt', 'yuv420p10le'] : ['-pix_fmt', 'yuva420p']), ...(rated?.('vp9') ?? ['-b:v', '0', '-crf', '22']), '-deadline', 'good', '-cpu-used', VP9_CPU[quality], '-row-mt', '1', ...color,
        ...(withAudio ? sound('webm') : []), '-t', dur, out);
      break;
    case 'gif':
      args.push('-filter_complex', '[0:v]split[a][b];[a]palettegen=reserve_transparent=1:stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a:diff_mode=rectangle', '-loop', '0', out);
      break;
    case 'png':
      args.push('-f', 'image2', '-start_number', String(startNumber), '-c:v', 'png', '-pix_fmt', deep ? 'rgba64be' : 'rgba', path.join(out, '%05d.png'));
      break;
  }
  return args;
}

export class EncoderError extends Error {}

/** ffmpeg reading raw frames on stdin; out is the target file (a folder for png) */
export function encoder(job: EncoderJob) {
  const args = encoderArgs(job);
  fs.mkdirSync(job.format === 'png' ? job.out : path.dirname(job.out), { recursive: true });
  const ff = spawn(FFMPEG, args, { stdio: ['pipe', 'inherit', 'pipe'] });
  // ffmpeg's last words, still shown as it says them: a failure names its cause, not the broken pipe it leaves behind
  let said = '';
  ff.stderr.on('data', (chunk: Buffer) => { process.stderr.write(chunk); said = (said + chunk.toString()).slice(-2000); });
  let failure: EncoderError | undefined;
  let closed = false;
  const remember = (message: string) => failure ??= new EncoderError(`ffmpeg failed (${message})`);
  const cause = (fallback: string) => said.trim().split(/\r?\n/).filter(Boolean).join('; ') || fallback;
  ff.on('error', (e) => remember(e.message));
  // a write into an ffmpeg that has quit: its exit says why
  ff.stdin.on('error', () => {});
  const done = new Promise<void>((resolve) => ff.once('close', (code) => {
    closed = true;
    if (code !== 0) remember(cause(`code ${code}`));
    resolve();
  }));
  return {
    get error() { return failure; },
    write: (buf: Buffer) => new Promise<void>((resolve, reject) => {
      if (failure) { reject(failure); return; }
      if (closed) { reject(remember('closed before all frames arrived')); return; }
      ff.stdin.write(buf, (e) => {
        if (!e) { resolve(); return; }
        void done.then(() => reject(remember(cause(e.message))));
      });
    }),
    async end() {
      ff.stdin.end();
      await done;
      if (failure) throw failure;
    },
    async abort() {
      if (!closed) ff.kill();
      await done;
    },
  };
}

/** a film's chapters written into its file, without encoding it again (mp4, mov and webm carry them); nothing to do without chapters or for other formats */
export async function addChapters(format: VideoFormat, file: string, chapters: Chapter[], seconds: number): Promise<void> {
  if (!chapters.length || !(format === 'mp4' || format === 'mov' || format === 'webm')) return;
  const meta = `${file}.chapters.txt`, tmp = `${file}.chapters.${format}`;
  fs.writeFileSync(meta, ffmetadata(chapters, seconds));
  try {
    await new Promise<void>((res, rej) => {
      const ff = spawn(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-i', file, '-i', meta, '-map', '0', '-map_metadata', '1', '-map_chapters', '1', '-c', 'copy', ...(format === 'mp4' ? ['-movflags', '+faststart'] : []), tmp], { stdio: ['ignore', 'inherit', 'inherit'] });
      ff.on('error', rej);
      ff.on('close', (c) => (c === 0 ? res() : rej(new Error(`ffmpeg failed to write the chapters (code ${c})`))));
    });
    fs.renameSync(tmp, file);
  } finally { fs.rmSync(meta, { force: true }); fs.rmSync(tmp, { force: true }); }
}

/**
 * The segments of a parallel export joined into one file without encoding
 * them again (each segment starts on a keyframe of its own), the sound mixed
 * once over the whole film put beside them.
 */
export async function joinSegments(format: VideoFormat, segments: string[], out: string, seconds: number, audio?: string): Promise<void> {
  const list = `${out}.segments.txt`;
  fs.writeFileSync(list, segments.map((s) => `file '${path.resolve(s).replace(/'/g, "'\\''")}'`).join('\n') + '\n');
  const args = ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list];
  const withAudio = !!audio && !!AUDIO_CODEC[format];
  if (withAudio) args.push('-i', audio!, '-map', '0:v', '-map', '1:a');
  else args.push('-map', '0:v');
  args.push('-c:v', 'copy', ...(withAudio ? AUDIO_CODEC[format]! : []), '-t', seconds.toFixed(6), ...(format === 'mp4' ? ['-movflags', '+faststart'] : []), out);
  try {
    await new Promise<void>((res, rej) => {
      const ff = spawn(FFMPEG, args, { stdio: ['ignore', 'inherit', 'inherit'] });
      ff.on('error', rej);
      ff.on('close', (c) => (c === 0 ? res() : rej(new Error(`ffmpeg failed to join the segments (code ${c})`))));
    });
  } finally { fs.rmSync(list, { force: true }); }
}
