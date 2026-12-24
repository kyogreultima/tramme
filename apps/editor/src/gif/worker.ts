// The GIF encoder's own thread, served at /gif-worker.js (plan D5): the palettes,
// the dithering and the compression of an animated GIF away from the page, so the
// editor stays responsive while a GIF is made. It takes RGBA frames and gives the
// file back (gif/client.ts).

import { GifScenes, type GifOptions } from './encoder.ts';

type In = { type: 'start'; options: GifOptions } | { type: 'frame'; rgba: ArrayBuffer } | { type: 'end' };

let gif: GifScenes | null = null;
self.onmessage = (e: MessageEvent<In>) => {
  const m = e.data;
  try {
    if (m.type === 'start') { gif = new GifScenes(m.options); self.postMessage({ type: 'ready' }); return; }
    if (!gif) throw new Error('the GIF was not started');
    if (m.type === 'frame') { gif.add(new Uint8Array(m.rgba)); self.postMessage({ type: 'took', bytes: gif.bytes }); return; }
    const bytes = gif.finish();
    gif = null;
    (self as unknown as { postMessage: (m: unknown, t: Transferable[]) => void }).postMessage({ type: 'done', bytes }, [bytes.buffer]);
  } catch (error) {
    self.postMessage({ type: 'error', message: (error as Error).message });
  }
};
