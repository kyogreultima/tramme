// An animated GIF made in its own thread (gif/worker.ts, plan D5), or on the
// page where the thread cannot start (a test page, a browser that refuses it):
// the same encoder either way. Frames go one at a time, each answered, so memory
// holds about one frame on its way.

import { GifScenes, type GifOptions } from './encoder.ts';

export interface GifWriter {
  /** a frame, RGBA at the GIF's size (copied: the caller's buffer is its own again) */
  add(rgba: Uint8Array): Promise<void>;
  /** the bytes written so far */
  readonly bytes: number;
  finish(): Promise<Uint8Array>;
  /** the thread let go (an export stopped) */
  close(): void;
}

/** how long the thread may take to answer it started before the page makes the GIF itself */
const START_LIMIT = 3000;

function onPage(options: GifOptions): GifWriter {
  const gif = new GifScenes(options);
  return {
    async add(rgba) { gif.add(rgba.slice()); },
    get bytes() { return gif.bytes; },
    async finish() { return gif.finish(); },
    close() {},
  };
}

export async function gifWriter(options: GifOptions, url = '/gif-worker.js'): Promise<GifWriter> {
  let worker: Worker;
  try { worker = new Worker(url, { type: 'module' }); } catch { return onPage(options); }
  let waiting: { ok: (m: { type: string; bytes?: unknown; message?: string }) => void; ko: (e: Error) => void } | null = null;
  worker.onmessage = (e) => { const w = waiting; waiting = null; if (e.data.type === 'error') w?.ko(new Error(e.data.message)); else w?.ok(e.data); };
  worker.onerror = (e) => { e.preventDefault(); const w = waiting; waiting = null; w?.ko(new Error(e.message || 'the GIF thread stopped')); };
  const ask = (m: unknown, transfer: Transferable[] = []) => new Promise<{ type: string; bytes?: unknown }>((ok, ko) => { waiting = { ok, ko }; worker.postMessage(m, transfer); });
  const started = await Promise.race([ask({ type: 'start', options }).then(() => true, () => false), new Promise<boolean>((ok) => setTimeout(() => ok(false), START_LIMIT))]);
  if (!started) { worker.terminate(); return onPage(options); }
  let bytes = 0;
  return {
    async add(rgba) {
      const copy = rgba.slice();
      const r = await ask({ type: 'frame', rgba: copy.buffer }, [copy.buffer]);
      bytes = Number(r.bytes) || bytes;
    },
    get bytes() { return bytes; },
    async finish() {
      const r = await ask({ type: 'end' });
      worker.terminate();
      return r.bytes as Uint8Array;
    },
    close() { worker.terminate(); },
  };
}
