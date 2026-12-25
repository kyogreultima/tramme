// A PNG of straight (not premultiplied) RGBA, written as it is. A canvas keeps
// its pixels premultiplied, so a cut-out saved through one loses the colour of
// its faintest pixels (a pixel at 10 % alpha has a handful of colour levels
// left); written here, every colour comes back as it went in.

import { pngParts, pngRows } from '@tramme/interop';

async function deflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** the PNG file of an image of straight RGBA */
export async function encodePng(rgba: Uint8ClampedArray, w: number, h: number): Promise<Blob> {
  return new Blob(pngParts(w, h, await deflate(pngRows(rgba, w, h))) as BlobPart[], { type: 'image/png' });
}
