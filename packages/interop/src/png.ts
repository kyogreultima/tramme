// PNG files of straight (not premultiplied) RGBA, written as they are: one
// writer for the editor's cut-outs, its animated pictures and the pictures a
// vector export carries (a canvas keeps its pixels premultiplied, so a picture
// saved through one loses the colour of its faintest pixels).

import { zlibSync } from 'fflate';

const TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();

/** the CRC-32 of PNG chunks */
export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** one PNG chunk: length, type, data, CRC */
export function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length), v = new DataView(out.buffer);
  v.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** the rows with the Sub filter (each byte minus the pixel on its left), a byte of filter type in front of each: smaller once deflated */
export function pngRows(rgba: Uint8Array | Uint8ClampedArray, w: number, h: number): Uint8Array {
  const stride = w * 4, out = new Uint8Array((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    const o = y * (stride + 1), s = y * stride;
    out[o] = 1;
    for (let x = 0; x < stride; x++) out[o + 1 + x] = (rgba[s + x] - (x >= 4 ? rgba[s + x - 4] : 0)) & 255;
  }
  return out;
}

export const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

/** the PNG file's chunks around its compressed rows (`idat`: the zlib stream of pngRows) */
export function pngParts(w: number, h: number, idat: Uint8Array): Uint8Array[] {
  const head = new Uint8Array(13), v = new DataView(head.buffer);
  v.setUint32(0, w); v.setUint32(4, h);
  head[8] = 8; head[9] = 6; // 8 bits, RGBA
  return [PNG_SIGNATURE, pngChunk('IHDR', head), pngChunk('IDAT', idat), pngChunk('IEND', new Uint8Array())];
}

/** the PNG file of an image of straight RGBA, written at once (no stream to wait for: the vector exports run synchronously) */
export function pngFile(rgba: Uint8Array | Uint8ClampedArray, w: number, h: number): Uint8Array {
  const parts = pngParts(w, h, zlibSync(pngRows(rgba, w, h), { level: 6 }));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** straight RGBA from a canvas's premultiplied pixels, as getImageData already gives them: a copy with fully transparent pixels zeroed (smaller once deflated) */
export function cleanTransparent(rgba: Uint8ClampedArray): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  for (let i = 0; i < out.length; i += 4) if (!out[i + 3]) { out[i] = 0; out[i + 1] = 0; out[i + 2] = 0; }
  return out;
}
