// The frame loop of every export (plan D19): the editor's (WebCodecs, a PNG
// archive, a GIF), the command line's (frames streamed to ffmpeg) and the
// online render's (the command line in a container) draw, read and hand on
// their frames here, so an improvement of one is an improvement of all.
//
//   prepare  the caller opens the Renderer (its size, scale, depth, profile)
//   draw     one exact frame: every picture it waits for came (or the export stops)
//   read     the frame as the destination takes it: YUV 4:2:0, RGBA, RGBA at 16 bits, or the canvas itself
//   encode   the destination's `write`, one frame in flight while the next is drawn
//   check    the destination's own (the file read back), after the loop
//
// Each destination is an output: what it takes, and what it does with a frame.

import type { Renderer, RenderOptions } from './renderer.ts';
import { FIRST_SETTLE_LIMIT } from './renderer.ts';
import { addParts, noParts, perFrame, type FrameParts } from './timing.ts';

/** how a destination takes its frames: planes for ffmpeg, RGBA for pictures and alpha, 16 bits for 10-bit films, the canvas for an encoder that reads it */
export type FrameKind = 'yuv' | 'rgba' | 'rgba64' | 'canvas';

/** the bytes of one frame of a kind (none for the canvas) */
export function frameBytes(kind: FrameKind, width: number, height: number): number {
  return kind === 'rgba64' ? width * height * 8 : kind === 'rgba' ? width * height * 4 : kind === 'yuv' ? (width * height * 3) / 2 : 0;
}

/** a frame that never finished: a video frame or a plugin picture never came (SETTLE_LIMIT); each surface words it */
export class FrameNeverReady extends Error {
  readonly frame: number;
  readonly time: number;
  constructor(frame: number, time: number) {
    super(`frame ${frame} (${time.toFixed(2)} s) never finished: a video frame or a plugin picture did not come`);
    this.name = 'FrameNeverReady';
    this.frame = frame;
    this.time = time;
  }
}

/** the last frame drawn, read into a buffer of the kind (the canvas: nothing to read) */
export function readFrame(r: Renderer, kind: FrameKind, buf: Uint8Array | null, hdr?: 'pq' | 'hlg') {
  if (kind === 'canvas' || !buf) return;
  if (kind === 'rgba64') r.compositor.readRGBA16(new Uint16Array(buf.buffer, buf.byteOffset, buf.byteLength / 2), hdr);
  else if (kind === 'rgba') r.compositor.readRGBA(buf, r.lastSeed);
  else r.compositor.readYUV(buf, r.lastSeed);
}

/**
 * One exact frame of the renderer at frame f, read by `read`: drawn again
 * until every picture it shows is the exact one, the first frame given longer
 * (its decoders start). A frame whose pictures never come stops the export
 * rather than carry a wrong picture.
 */
export async function drawExact<T>(r: Renderer, f: number, fps: number, opts: RenderOptions & { toFbo?: boolean; signal?: AbortSignal; first?: boolean }, read: () => T): Promise<T> {
  const { first, ...rest } = opts;
  const { value } = await r.renderAndRead(f / fps, { ...rest, ...(first ? { settleLimit: FIRST_SETTLE_LIMIT } : {}) }, read);
  if (r.late) throw new FrameNeverReady(f, f / fps);
  return value;
}

/** a destination: what it does with frame k of the loop (its buffer is lent until the next write returns) */
export interface FrameOutput {
  write(frame: Uint8Array | null, k: number): Promise<void>;
}

export interface FrameLoop {
  /** frames [f0, f1) of the film */
  f0: number;
  f1: number;
  kind: FrameKind;
  width: number;
  height: number;
  /** draws frame f and reads it into `buf` (null for the canvas); readback time counted by `readTime` */
  draw: (f: number, buf: Uint8Array | null, readTime: (ms: number) => void) => Promise<void>;
  output: FrameOutput;
  /** the renderer's own times (evaluation, drawing, video), added to the loop's */
  renderer?: { times: FrameParts };
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
  /** asked before each frame after the first: true ends the loop there (a pause, plan D11) */
  stop?: () => boolean;
  /** frames written at once by the destination: 2 lets one be encoded while the next is drawn */
  inFlight?: 1 | 2;
}

/** the loop's figures: ms a frame, where the time went, the frame reached (f1, or where `stop` ended it) */
export interface FrameLoopResult { ms: number; parts: FrameParts; end: number }

const aborted = (signal?: AbortSignal) => { if (signal?.aborted) throw signal.reason ?? new DOMException('stopped', 'AbortError'); };

/**
 * Frames [f0, f1) drawn, read and handed to the output in order, one frame
 * being written while the next is drawn (two buffers, taken in turn). An
 * error of the output stops the loop at the next frame and is the one thrown.
 */
export async function exportFrames(loop: FrameLoop): Promise<FrameLoopResult> {
  const { f0, f1, kind, width, height, output } = loop;
  const size = frameBytes(kind, width, height), depth = loop.inFlight ?? 2;
  const bufs = size ? Array.from({ length: depth }, () => new Uint8Array(size)) : [];
  const parts = noParts();
  if (loop.renderer) loop.renderer.times = noParts();
  const t0 = performance.now();
  let writing: Promise<void> | null = null, f = f0;
  const settle = async () => {
    const s0 = performance.now();
    const w = writing;
    writing = null;
    if (w) await w;
    parts.send += performance.now() - s0;
  };
  try {
    for (; f < f1; f++) {
      aborted(loop.signal);
      // one frame in flight: the frame before is written (and a pause it asked for is seen) before this one is drawn
      if (depth === 1) { await settle(); aborted(loop.signal); }
      if (f > f0 && loop.stop?.()) break;
      const buf = size ? bufs[(f - f0) % depth] : null;
      await loop.draw(f, buf, (ms) => { parts.readback += ms; });
      if (depth > 1) await settle();
      writing = output.write(buf, f - f0);
      // an output that fails at once: said now, not a frame later
      writing.catch(() => {});
      loop.onProgress?.(f - f0 + 1, f1 - f0);
    }
    await settle();
  } catch (e) {
    // the output's own error stands over the loop's (an encoder that stopped makes the next draw fail too)
    if (writing) await (writing as Promise<void>).catch((err) => { throw err; });
    throw e;
  }
  const n = Math.max(1, f - f0);
  return { ms: (performance.now() - t0) / n, parts: perFrame(addParts(parts, loop.renderer?.times ?? {}), n), end: f };
}
