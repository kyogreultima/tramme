// A film played small, in a loop, on the home screen (plans S1.1 and S3.3): the template tiles and the project cards
// play their film while the pointer is on them. The renderer draws on a canvas of its own (closing it clears that canvas)
// and each frame is copied onto the one shown, so the still stays where the play ends.

import type { Registry, TrammeDoc } from '@tramme/core';
import { Renderer, type RendererOptions } from '@tramme/render';

/** a play under way, stopped by setting `stop` */
export interface Play { stop: boolean }

/** one canvas drawn onto another, the size taken from it */
export function copyFrame(to: HTMLCanvasElement | null, from: HTMLCanvasElement) {
  if (!to) return;
  if (to.width !== from.width || to.height !== from.height) { to.width = from.width; to.height = from.height; }
  to.getContext('2d')!.drawImage(from, 0, 0);
}

/** the film played from its start, over and over, each frame handed to `show`, until the play is stopped; `started` once the first frame is shown */
export async function playLoop(doc: TrammeDoc, reg: Registry, base: string, opts: RendererOptions, seconds: number, run: Play, show: (frame: HTMLCanvasElement) => void, started?: () => void) {
  const work = document.createElement('canvas'), r = await Renderer.open(doc, reg, base, work, opts);
  try {
    let first = true;
    const from = performance.now(), span = Math.max(0.1, seconds);
    while (!run.stop) {
      const at = ((performance.now() - from) / 1000) % span;
      await r.renderComplete(at);
      if (run.stop) break;
      r.render(at);
      show(work);
      if (first) { first = false; started?.(); }
      await new Promise((ok) => requestAnimationFrame(ok));
    }
  } finally { r.dispose(true); }
}
