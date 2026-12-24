// A film exported in the browser, read back before it is called done (plan D10): its
// frame count, its length to a frame, its size, its sound and the sound's length, and
// pictures of it set beside the engine's (first, last and some between: no picture
// further than 25 dB from the render, no black frame where the render is not black).
// A difference is said, the file kept, and the export can be made again in software.
// The command line checks its own films the same way (packages/cli/src/verify-media.ts).

import { ALL_FORMATS, AudioBufferSink, BlobSource, Input, VideoSampleSink } from 'mediabunny';
import { t } from './i18n/index.ts';

/** the width of the pictures compared (the height follows the film's proportions) */
export const THUMB_W = 160;
/** the least likeness between a picture of the file and the render's */
export const MIN_PSNR = 25;
/** at most this many pictures compared, first and last among them */
const SAMPLES = 30;

/** a frame of the render, made small and laid over black */
export interface ExportThumb { frame: number; rgb: Uint8ClampedArray }

export interface ExportCheck {
  ok: boolean;
  /** what differs, said for the person */
  problems: string[];
  frames: number; duration: number; width: number; height: number;
  /** the sound's length in seconds, null without sound */
  audio: number | null;
  /** the lowest likeness found, dB (Infinity when the pictures are equal) */
  psnr: number;
}

/** the frames whose pictures are compared: the first, the last, and evenly between */
export function sampledFrames(frames: number): number[] {
  if (frames <= SAMPLES) return Array.from({ length: frames }, (_, i) => i);
  return [...new Set(Array.from({ length: SAMPLES }, (_, i) => Math.round((i * (frames - 1)) / (SAMPLES - 1))))];
}

export const thumbHeight = (W: number, H: number) => Math.max(1, Math.round((THUMB_W * H) / W));

let board: OffscreenCanvasRenderingContext2D | null = null;
const thumbBoard = (w: number, h: number) => {
  if (!board || board.canvas.width !== w || board.canvas.height !== h) board = new OffscreenCanvas(w, h).getContext('2d', { alpha: false, willReadFrequently: true })!;
  board.fillStyle = '#000'; board.fillRect(0, 0, w, h);
  return board;
};

/** a picture made small over black: a canvas, or a frame's straight RGBA (its colour weighed by its alpha, as a player shows it) */
export function thumbOf(src: CanvasImageSource | { rgba: Uint8Array; width: number; height: number }, W: number, H: number): Uint8ClampedArray {
  const w = THUMB_W, h = thumbHeight(W, H), ctx = thumbBoard(w, h);
  if ('rgba' in src) {
    const over = new Uint8ClampedArray(src.rgba.length);
    for (let i = 0; i < over.length; i += 4) { const a = src.rgba[i + 3] / 255; over[i] = src.rgba[i] * a; over[i + 1] = src.rgba[i + 1] * a; over[i + 2] = src.rgba[i + 2] * a; over[i + 3] = 255; }
    const full = new OffscreenCanvas(src.width, src.height);
    full.getContext('2d')!.putImageData(new ImageData(over, src.width, src.height), 0, 0);
    ctx.drawImage(full, 0, 0, w, h);
  } else ctx.drawImage(src, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h).data;
}

/** the likeness of two pictures of the same size, over their colour (dB; Infinity when equal) */
export function psnr(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  let sum = 0, n = 0;
  for (let i = 0; i < a.length; i += 4) for (let c = 0; c < 3; c++) { const d = a[i + c] - b[i + c]; sum += d * d; n++; }
  return sum === 0 ? Infinity : 10 * Math.log10((255 * 255) / (sum / n));
}

/** a picture's mean brightness, 0 to 255 */
export function brightness(a: Uint8ClampedArray): number {
  let sum = 0;
  for (let i = 0; i < a.length; i += 4) sum += 0.2126 * a[i] + 0.7152 * a[i + 1] + 0.0722 * a[i + 2];
  return sum / (a.length / 4);
}

const time = (s: number) => `${s.toFixed(2)} s`;

/** reads the film back and sets it beside what was rendered */
export async function verifyExport(blob: Blob, want: { width: number; height: number; fps: number; frames: number; sound: boolean; thumbs: ExportThumb[] }): Promise<ExportCheck> {
  const problems: string[] = [];
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  const check: ExportCheck = { ok: false, problems, frames: 0, duration: 0, width: 0, height: 0, audio: null, psnr: Infinity };
  try {
    const video = await input.getPrimaryVideoTrack();
    if (!video) throw new Error(t('export.check.noVideo'));
    const seconds = want.frames / want.fps, frame = 1 / want.fps;
    check.width = video.displayWidth; check.height = video.displayHeight;
    check.frames = (await video.computePacketStats()).packetCount;
    check.duration = await video.computeDuration();
    if (check.frames !== want.frames) problems.push(t('export.check.frames', { got: check.frames, want: want.frames }));
    if (Math.abs(check.duration - seconds) > frame + 1e-3) problems.push(t('export.check.duration', { got: time(check.duration), want: time(seconds) }));
    if (check.width !== want.width || check.height !== want.height) problems.push(t('export.check.size', { got: `${check.width}×${check.height}`, want: `${want.width}×${want.height}` }));
    // the sound: there, decodable, as long as the film (to a tenth of a second: an encoder's priming)
    const audio = await input.getPrimaryAudioTrack();
    if (want.sound && !audio) problems.push(t('export.check.noSound'));
    if (audio) {
      check.audio = await audio.computeDuration();
      let decoded = false;
      for await (const { buffer } of new AudioBufferSink(audio).buffers()) { if (buffer.length > 0) { decoded = true; break; } }
      if (!decoded) problems.push(t('export.check.noSound'));
      else if (Math.abs(check.audio - seconds) > 0.1) problems.push(t('export.check.soundLength', { got: time(check.audio), want: time(seconds) }));
    }
    // the pictures, decoded at the frames kept from the render
    const w = THUMB_W, h = thumbHeight(want.width, want.height), sink = new VideoSampleSink(video);
    const start = await video.getFirstTimestamp();
    const thumbs = want.thumbs.filter((x) => x.frame < check.frames);
    let i = 0;
    for await (const sample of sink.samplesAtTimestamps(thumbs.map((x) => start + (x.frame + 0.25) * frame))) {
      const ref = thumbs[i++];
      if (!sample) { problems.push(t('export.check.missingFrame', { time: time(ref.frame * frame) })); continue; }
      const ctx = thumbBoard(w, h);
      sample.draw(ctx, 0, 0, w, h);
      sample.close();
      const got = ctx.getImageData(0, 0, w, h).data, db = psnr(got, ref.rgb);
      check.psnr = Math.min(check.psnr, db);
      if (brightness(got) < 4 && brightness(ref.rgb) >= 16) problems.push(t('export.check.black', { time: time(ref.frame * frame) }));
      else if (db < MIN_PSNR) problems.push(t('export.check.differs', { time: time(ref.frame * frame), db: db.toFixed(1) }));
    }
  } catch (e) {
    problems.push(t('export.check.unreadable', { error: (e as Error).message }));
  } finally { input.dispose(); }
  check.ok = problems.length === 0;
  return check;
}
