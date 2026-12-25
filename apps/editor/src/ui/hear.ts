// Listening to a sound of the gallery while the pointer rests on its tile (plan F13.1): one sound at a
// time, its samples read once and kept, stopped as soon as the pointer or the focus leaves.

import type { SoundEntry } from '@tramme/core';
import { samplesOf } from '../sound.ts';

let ctx: AudioContext | null = null;
let playing: { id: string; source?: AudioBufferSourceNode; asked: AbortController } | null = null;
const kept = new Map<string, Promise<AudioBuffer>>();

/** the sound being heard, if any (for a test and the tile's mark) */
export const heard = () => playing?.id ?? null;

/** starts this sound, stopping the one heard before */
export function hear(e: SoundEntry) {
  stopHearing();
  const asked = new AbortController(), now = { id: e.id, asked } as NonNullable<typeof playing>;
  playing = now;
  let samples = kept.get(e.id);
  if (!samples) { samples = samplesOf(e, asked.signal); kept.set(e.id, samples); samples.catch(() => kept.delete(e.id)); }
  void samples.then((buffer) => {
    if (playing !== now) return;
    ctx ??= new AudioContext();
    void ctx.resume().catch(() => {});
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.onended = () => { if (playing === now) playing = null; };
    source.start();
    now.source = source;
  }).catch(() => { if (playing === now) playing = null; });
}

/** stops the sound heard, if any */
export function stopHearing() {
  if (!playing) return;
  try { playing.source?.stop(); } catch { /* already over */ }
  playing = null;
}
