// What a vector export needs of the renderer for layers drawn by code (plan
// D16): the host their drawing runs with, a real canvas's text measure, the
// pixels of a picture they draw, and the layer's own picture where its
// drawing has no vector form. Used by the page's renderer and by the plugins'
// sandbox, each with its own host and drawing environment.

import type { CodeDrawing, EvaluatedLayer, LayerPicture } from '@tramme/core';
import { drawNode, inkBox, type DrawEnv, type HostFactory } from './canvas2d.ts';

/** the largest side of a layer's picture, in pixels */
export const PICTURE_SIDE = 4096;

export interface VectorScope {
  /** the hosts of a composition's layers at time t */
  host(compId: string, t: number): HostFactory;
  /** the environment its layers are drawn with at time t */
  env(compId: string, t: number): DrawEnv;
  /** the loaded content of a JSON asset (analyses), as the scope's evaluator reads it */
  data?(assetId: string): unknown;
}

type Canvas2D = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

function scratch(w: number, h: number): Canvas2D {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c.getContext('2d', { willReadFrequently: true })!;
}

/** the size of something drawImage takes */
function sourceSize(src: unknown): [number, number] | null {
  const s = src as { displayWidth?: number; displayHeight?: number; naturalWidth?: number; naturalHeight?: number; videoWidth?: number; videoHeight?: number; width?: number; height?: number };
  const w = s.displayWidth ?? s.naturalWidth ?? s.videoWidth ?? s.width, h = s.displayHeight ?? s.naturalHeight ?? s.videoHeight ?? s.height;
  return typeof w === 'number' && typeof h === 'number' && w > 0 && h > 0 ? [w, h] : null;
}

/** the smallest rectangle holding the picture's visible pixels (a picture with nothing visible keeps one pixel) */
function trim(data: Uint8ClampedArray, w: number, h: number): { x: number; y: number; w: number; h: number } {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? { x: 0, y: 0, w: 1, h: 1 } : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

export function codeDrawing(scope: VectorScope): CodeDrawing {
  let measurer: Canvas2D | null = null;
  return {
    host: (L, compId, t) => scope.host(compId, t)(L.id),
    ...(scope.data ? { data: scope.data } : {}),
    measure: (font, text, letterSpacing = '0px') => {
      measurer ??= scratch(1, 1);
      measurer.font = font;
      if ('letterSpacing' in measurer) measurer.letterSpacing = letterSpacing as CanvasRenderingContext2D['letterSpacing'];
      return measurer.measureText(text);
    },
    pixels: (src) => {
      const size = sourceSize(src);
      if (!size) return null;
      const [w, h] = size.map((v) => Math.min(PICTURE_SIDE, Math.round(v)));
      const ctx = scratch(w, h);
      try { ctx.drawImage(src as CanvasImageSource, 0, 0, w, h); return { rgba: ctx.getImageData(0, 0, w, h).data, width: w, height: h }; }
      catch { return null; }
    },
    picture: (L: EvaluatedLayer, compId: string, t: number, area: LayerPicture['box']): LayerPicture | null => {
      const env = { ...scope.env(compId, t), scale: [1, 1] as [number, number] };
      const box = inkBox(L, env) ?? area;
      if (!(box.w > 0) || !(box.h > 0)) return null;
      // a box larger than a picture can be is drawn smaller, over the same rectangle
      const k = Math.min(1, PICTURE_SIDE / box.w, PICTURE_SIDE / box.h);
      const w = Math.max(1, Math.ceil(box.w * k)), h = Math.max(1, Math.ceil(box.h * k));
      const ctx = scratch(w, h);
      ctx.scale(k, k);
      ctx.translate(-box.x, -box.y);
      drawNode(ctx as CanvasRenderingContext2D, L, env);
      const data = ctx.getImageData(0, 0, w, h).data, r = trim(data, w, h);
      const rgba = new Uint8ClampedArray(r.w * r.h * 4);
      for (let y = 0; y < r.h; y++) rgba.set(data.subarray(((r.y + y) * w + r.x) * 4, ((r.y + y) * w + r.x + r.w) * 4), y * r.w * 4);
      return { rgba, width: r.w, height: r.h, box: { x: box.x + r.x / k, y: box.y + r.y / k, w: r.w / k, h: r.h / k } };
    },
  };
}
