// Video assets: frames decoded on demand with WebCodecs (Mediabunny), from
// the file served with range requests, so a long video is never loaded whole.
// Playback reads forward from decoders kept open, one per play position in
// use (video-pool.ts); a jump elsewhere starts a new read there. The last few
// frames of each stay at hand (motion blur sub-frames, small steps back), as
// the decoder gave them: a VideoFrame, drawn as it is. Copying each into a
// canvas of the file's size cost a 4K take a third of its frame rate where
// two shots of it overlapped; each frame is closed once no reader keeps it.

import { ALL_FORMATS, BlobSource, CanvasSink, Input, UrlSource, VideoSampleSink, type InputVideoTrack } from 'mediabunny';
import { combScore, grayFrame, INTERLACED, type VideoAsset } from '@tramme/core';
import { KEEP, ReaderPool, type PoolFrame, type ReadKind } from './video-pool.ts';
import { previewVideoBlob, RANGE_PIECE } from './video-cache.ts';
import { shrinkFrame } from './frame-shrink.ts';
import { hdrToSdr, hdrTransferOf, type HdrTransfer } from './hdr-frame.ts';

/** Finish range responses of bounded size so paused decoders do not hold HTTP connections. */
export const fetchVideoRange: typeof fetch = async (input, init) => {
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
  const range = /^bytes=(\d+)-$/.exec(headers.get('range') ?? '');
  if (!range) return fetch(input, init);
  const start = Number(range[1]);
  headers.set('range', `bytes=${start}-${start + RANGE_PIECE - 1}`);
  const response = await fetch(input, { ...init, headers });
  if (response.status !== 206) return response;
  // Without the total size a shortened response could look like the whole
  // file to UrlSource (for example, when CORS hides Content-Range).
  if (!/^bytes \d+-\d+\/\d+$/.test(response.headers.get('content-range') ?? '')) {
    await response.body?.cancel();
    return fetch(input, init);
  }
  const copy = new Response(await response.arrayBuffer(), { status: response.status, statusText: response.statusText, headers: response.headers });
  Object.defineProperties(copy, { url: { value: response.url }, redirected: { value: response.redirected }, type: { value: response.type } });
  return copy;
};

export function assertVideoDimensions(width: number, height: number, maxPixels: number): void {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 || width > 8192 || height > 8192 || width * height > maxPixels) {
    throw new Error('video exceeds 8192 pixels per side or 16 million pixels total');
  }
}

/**
 * The frames kept of a block read for a backwards play (plan N5): about 120 million pixels, so 30 frames of 1080p
 * and 14 of 4K, never fewer than a reader keeps forwards.
 */
export const backKeepFor = (w: number, h: number) => Math.max(KEEP, Math.min(30, Math.round(120e6 / Math.max(1, w * h))));

export class VideoFrames implements VideoAsset {
  width = 0;
  height = 0;
  duration = 0;
  hasAudio = false;
  /** the file's first picture's time: a stream that does not start at zero (MPEG-TS, plan N1.2) is read from it */
  start = 0;
  /** the HDR curve the file is written with (a phone's HLG, PQ), its frames shown in SDR (plan N12.3); null for SDR */
  hdr: HdrTransfer | null = null;
  private input: Input;
  private pool!: ReaderPool<PoolFrame<CanvasImageSource>>;
  /** requests on their way, by time (ms): asked again, the same wait */
  private inflight = new Map<number, Promise<void>>();
  /** times asked for and not found (past the end, a gap): not asked again */
  private missed = new Set<number>();

  private constructor(url: string, blob: Blob | null = null) {
    this.input = new Input({ source: blob ? new BlobSource(blob) : new UrlSource(url, { fetchFn: fetchVideoRange }), formats: ALL_FORMATS });
  }

  static async open(url: string, options: { cache?: boolean; maxPixels?: number } = {}): Promise<VideoFrames> {
    const v = new VideoFrames(url, options.cache ? await previewVideoBlob(url) : null);
    try {
      const track = await v.input.getPrimaryVideoTrack();
      if (!track) throw new Error('no video track');
      if (options.maxPixels) assertVideoDimensions(track.displayWidth, track.displayHeight, options.maxPixels);
      if (!(await track.canDecode())) throw new Error(`video codec not supported by this browser (${track.codec ?? 'unknown'})`);
      v.width = track.displayWidth;
      v.height = track.displayHeight;
      v.start = Math.max(0, await track.getFirstTimestamp());
      v.duration = Math.max(0, (await v.input.computeDuration()) - v.start);
      v.hasAudio = !!(await v.input.getPrimaryAudioTrack());
      v.hdr = hdrTransferOf((await track.getColorSpace().catch(() => null))?.transfer);
      v.pool = new ReaderPool(() => readerOf(track, v.start, v.hdr), undefined, (f) => { if (typeof VideoFrame !== 'undefined' && f.picture instanceof VideoFrame) f.picture.close(); }, backKeepFor(v.width, v.height));
      return v;
    } catch (error) { v.input.dispose(); throw error; }
  }

  /** decoders opened so far (a read starting somewhere: a seek) */
  get seeks() { return this.pool.opened; }

  frameAt(t: number): { image: CanvasImageSource | null; exact: boolean } {
    const time = Math.min(Math.max(0, t), Math.max(0, this.duration - 1e-3));
    const hit = this.pool.find(time);
    if (hit) return { image: hit.picture, exact: true };
    const missed = this.missed.has(Math.round(time * 1000));
    // the nearest frame decoded, while the right one comes
    const near = this.pool.nearest(time);
    return { image: near?.picture ?? null, exact: missed };
  }

  quickPicture(image: CanvasImageSource, width: number, height: number): CanvasImageSource | null {
    return typeof VideoFrame !== 'undefined' && image instanceof VideoFrame ? shrinkFrame(image, width, height) : null;
  }

  /** decodes the frame shown at t (each reader in order, the readers side by side: video-pool.ts) */
  request(t: number, kind: ReadKind = 'shown'): Promise<void> {
    const time = Math.min(Math.max(0, t), Math.max(0, this.duration - 1e-3));
    const key = Math.round(time * 1000);
    let p = this.inflight.get(key);
    if (!p) {
      p = this.decode(time, kind).catch((e) => { console.warn('[tramme] video:', (e as Error).message); }).finally(() => this.inflight.delete(key));
      this.inflight.set(key, p);
    }
    return p;
  }

  private async decode(t: number, kind: ReadKind) {
    await this.pool.read(t, kind);
    if (!this.pool.find(t)) {
      if (this.missed.size > 200) this.missed.clear();
      this.missed.add(Math.round(t * 1000));
    }
  }

  dispose() {
    this.pool.dispose();
    this.input.dispose();
  }
}

/**
 * A reader's decoder: a sink of its own, yielding the decoder's frames from t,
 * each with its span in the file. A file turned by its metadata (a phone held
 * upright) is drawn turned into a canvas, its canvases a ring larger than the
 * frames kept, so a kept canvas is never reused under us. An HDR file's frames
 * are shown in SDR (hdr-frame.ts), each a frame of its own.
 */
function readerOf(track: InputVideoTrack, start = 0, hdr: HdrTransfer | null = null): (t: number) => AsyncGenerator<PoolFrame<CanvasImageSource>, void, unknown> {
  const sdr = <P extends VideoFrame | HTMLCanvasElement | OffscreenCanvas>(picture: P, timestamp: number): CanvasImageSource => {
    const shown = hdr ? hdrToSdr(picture, hdr, timestamp * 1e6) : null;
    if (!shown) return picture as CanvasImageSource;
    if (picture instanceof VideoFrame) picture.close();
    return shown;
  };
  if (track.rotation) {
    const turned = new CanvasSink(track, { poolSize: KEEP + 3 });
    return async function* (t) {
      for await (const c of turned.canvases(t + start)) yield { timestamp: c.timestamp - start, duration: c.duration, picture: sdr(c.canvas, c.timestamp) };
    };
  }
  const sink = new VideoSampleSink(track);
  return async function* (t) {
    for await (const sample of sink.samples(t + start)) {
      const picture = sdr(sample.toVideoFrame(), sample.timestamp);
      const frame = { timestamp: sample.timestamp - start, duration: sample.duration, picture };
      sample.close();
      yield frame;
    }
  };
}

/** what a video file holds, read from its header (a new project takes its size, cadence and length) */
/**
 * Whether a video is interlaced (plan N12.2): the comb of three of its pictures, taken a quarter, a half and three
 * quarters in, measured at the file's own height (a picture that does not move shows no comb, so the most of the three).
 */
async function combsAt(track: InputVideoTrack, duration: number): Promise<boolean> {
  if (typeof OffscreenCanvas === 'undefined') return false;
  const sink = new CanvasSink(track, { poolSize: 1 }), start = Math.max(0, await track.getFirstTimestamp());
  let most = 0;
  for (const share of [0.25, 0.5, 0.75]) {
    const got = await sink.getCanvas(start + duration * share);
    if (!got) continue;
    const c = got.canvas, w = Math.min(c.width, 960), h = c.height;
    const g = (c as HTMLCanvasElement | OffscreenCanvas).getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!g) continue;
    most = Math.max(most, combScore(grayFrame(g.getImageData(0, 0, w, h).data, w, h)));
  }
  return most > INTERLACED;
}

export async function probeVideo(file: Blob): Promise<{ width: number; height: number; duration: number; fps: number; hasAudio: boolean; decodable: boolean; codec: string | null; interlaced: boolean }> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error('no video track in this file');
    const stats = await track.computePacketStats(120);
    const duration = (await input.computeDuration()) - Math.max(0, await track.getFirstTimestamp());
    const decodable = await track.canDecode();
    return {
      width: track.displayWidth,
      height: track.displayHeight,
      duration,
      fps: stats.averagePacketRate,
      hasAudio: !!(await input.getPrimaryAudioTrack()),
      decodable,
      codec: track.codec ?? null,
      interlaced: decodable && duration > 0 ? await combsAt(track, duration).catch(() => false) : false,
    };
  } finally { input.dispose(); }
}
