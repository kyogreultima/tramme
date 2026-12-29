// An animated picture read as a video without sound (plan N2): a GIF, an
// animated WebP, an APNG or an animated AVIF decoded frame by frame by the
// browser (ImageDecoder, WebCodecs), each frame kept as a bitmap with its own
// length, its transparency kept, looping for as long as the layer lasts.

import type { VideoAsset } from '@tramme/core';

/** a frame that says it lasts nothing plays for a tenth of a second, as browsers show it */
const SHORT = 0.02, DEFAULT = 0.1;
/** pictures longer than this are not kept frame by frame (a cap on memory): the rest is dropped */
const MAX_FRAMES = 1500;

/** the picture types ImageDecoder is asked with, by the file's first bytes */
export function animatedType(b: Uint8Array): string | null {
  const ascii = (at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));
  if (ascii(0, 3) === 'GIF') return 'image/gif';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return 'image/webp';
  if (b[0] === 0x89 && ascii(1, 3) === 'PNG') return 'image/png';
  if (ascii(4, 4) === 'ftyp') return 'image/avif';
  return null;
}

/** the time inside a loop of `lengths` that `t` falls on, and the frame it shows */
export function frameIndexAt(starts: number[], total: number, t: number): number {
  if (!starts.length || total <= 0) return 0;
  let at = t % total;
  if (at < 0) at += total;
  let lo = 0, hi = starts.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= at) lo = mid; else hi = mid - 1; }
  return lo;
}

export class AnimatedPictureFrames implements VideoAsset {
  width = 0;
  height = 0;
  duration = 0;
  hasAudio = false;
  private frames: ImageBitmap[] = [];
  private starts: number[] = [];

  static async open(url: string): Promise<AnimatedPictureFrames> {
    if (typeof ImageDecoder === 'undefined') throw new Error('this browser cannot play an animated picture (no ImageDecoder)');
    const r = await fetch(url);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const bytes = new Uint8Array(await r.arrayBuffer()), type = animatedType(bytes);
    if (!type) throw new Error('not an animated picture');
    const decoder = new ImageDecoder({ data: bytes, type });
    const out = new AnimatedPictureFrames();
    try {
      await decoder.tracks.ready;
      const count = Math.min(MAX_FRAMES, decoder.tracks.selectedTrack?.frameCount ?? 1);
      let at = 0;
      for (let i = 0; i < count; i++) {
        const frame = (await decoder.decode({ frameIndex: i })).image;
        const seconds = (frame.duration ?? 0) / 1e6 >= SHORT ? (frame.duration ?? 0) / 1e6 : DEFAULT;
        if (!i) { out.width = frame.displayWidth; out.height = frame.displayHeight; }
        out.frames.push(await createImageBitmap(frame));
        frame.close();
        out.starts.push(at);
        at += seconds;
      }
      out.duration = at;
      return out;
    } catch (e) { out.dispose(); throw e; } finally { decoder.close(); }
  }

  frameAt(t: number): { image: CanvasImageSource | null; exact: boolean } {
    return { image: this.frames[frameIndexAt(this.starts, this.duration, t)] ?? null, exact: true };
  }

  /** every frame is decoded when the picture opens */
  request(): Promise<void> { return Promise.resolve(); }

  dispose() {
    for (const f of this.frames) f.close();
    this.frames = [];
  }
}
