// What this browser's encoders take, asked once a session (plan D2). The first
// question to a hardware encoder can take seconds (it starts); the answer for a
// codec list at a size does not change, so it is kept by (codecs, size), shared
// by every export, proxy and long job of the editor. The export panel asks
// ahead, when it opens, so the export does not wait for it.

import { canEncodeAudio, getFirstEncodableVideoCodec, type AudioCodec, type VideoCodec } from 'mediabunny';
import type { WebFormat } from './formats.ts';

const asked = new Map<string, Promise<unknown>>(), answered = new Set<string>();

/** an answer kept by its key: asked once, forgotten if the question failed (it is asked again) */
function once<T>(key: string, ask: () => Promise<T>): Promise<T> {
  let p = asked.get(key) as Promise<T> | undefined;
  if (!p) {
    p = ask().then((v) => { answered.add(key); return v; }, (e) => { asked.delete(key); throw e; });
    asked.set(key, p);
  }
  return p;
}

const videoKey = (codecs: VideoCodec[], width: number, height: number) => `video|${codecs.join(',')}|${width}x${height}`;

/** the first of these codecs this browser encodes at that size, or null */
export const encodableVideo = (codecs: VideoCodec[], size: { width: number; height: number }): Promise<VideoCodec | null> =>
  once(videoKey(codecs, size.width, size.height), () => getFirstEncodableVideoCodec(codecs, size));

/** whether this browser encodes this sound */
export const encodableAudio = (codec: AudioCodec, opts: { numberOfChannels: number; sampleRate: number }): Promise<boolean> =>
  once(`audio|${codec}|${opts.numberOfChannels}|${opts.sampleRate}`, () => canEncodeAudio(codec, opts));

/** the 10-bit codec of a container at a size, or null */
export const encodableDeep = (container: 'mp4' | 'webm', width: number, height: number) =>
  once(`deep|${container}|${width}x${height}`, async () => (await import('@tramme/render')).deepCodec(container, width, height));

/** the codecs an export of this format tries, in order */
export const videoCodecsOf = (format: WebFormat): VideoCodec[] => (format === 'webm' ? ['vp9', 'vp8', 'av1'] : ['avc', 'vp9', 'av1']);

/** whether the encoder of a film of this format at this size has answered already */
export const encoderKnown = (format: WebFormat, width: number, height: number) => answered.has(videoKey(videoCodecsOf(format), width, height));

/** the encoder of a film of this format at this size asked ahead, without waiting (the export panel, when it opens) */
export function warmEncoder(format: WebFormat, width: number, height: number) {
  if ((format !== 'mp4' && format !== 'webm') || typeof VideoEncoder === 'undefined') return;
  void encodableVideo(videoCodecsOf(format), { width, height }).catch(() => {});
}
