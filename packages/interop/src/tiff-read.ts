// A TIFF read in the page (plan N1.4): the first picture of the file, in strips,
// uncompressed or packed by LZW, Deflate or PackBits, with or without the
// horizontal predictor; grey, palette, RGB or RGBA at 8 or 16 bits a sample.
// Tiles, planes apart and other compressions are refused by name, so the
// person is told to save the picture as PNG.

import { unzlibSync } from 'fflate';

export interface TiffPicture { width: number; height: number; rgba: Uint8ClampedArray }

const COMPRESSION: Record<number, string> = { 1: 'none', 5: 'LZW', 8: 'Deflate', 32946: 'Deflate', 32773: 'PackBits' };

/** the first picture of a TIFF file as RGBA */
export function readTiff(bytes: Uint8Array): TiffPicture {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const order = String.fromCharCode(bytes[0], bytes[1]);
  if (order !== 'II' && order !== 'MM') throw new Error('not a TIFF file');
  const le = order === 'II';
  const u16 = (o: number) => v.getUint16(o, le), u32 = (o: number) => v.getUint32(o, le);
  if (u16(2) !== 42) throw new Error('not a TIFF file (BigTIFF is not read)');
  const ifd = u32(4), count = u16(ifd), tags = new Map<number, number[]>();
  const SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };
  for (let i = 0; i < count; i++) {
    const e = ifd + 2 + i * 12, tag = u16(e), type = u16(e + 2), n = u32(e + 4), size = (SIZE[type] ?? 1) * n;
    const at = size <= 4 ? e + 8 : u32(e + 8), values: number[] = [];
    for (let k = 0; k < n; k++) values.push(type === 3 || type === 8 ? u16(at + k * 2) : type === 4 || type === 9 ? u32(at + k * 4) : bytes[at + k]);
    tags.set(tag, values);
  }
  const one = (tag: number, d: number) => tags.get(tag)?.[0] ?? d;
  const width = one(256, 0), height = one(257, 0), compression = one(259, 1), photometric = one(262, 1), spp = one(277, 1);
  const bits = tags.get(258)?.[0] ?? 1, predictor = one(317, 1), rowsPerStrip = one(278, height);
  if (!width || !height) throw new Error('TIFF without a size');
  if (tags.has(322)) throw new Error('tiled TIFF');
  if (one(284, 1) !== 1) throw new Error('TIFF with its colours in separate planes');
  if (!COMPRESSION[compression]) throw new Error(`TIFF compression ${compression}`);
  if (bits !== 8 && bits !== 16) throw new Error(`TIFF at ${bits} bits a sample`);
  if (![0, 1, 2, 3].includes(photometric)) throw new Error(`TIFF colours of kind ${photometric}`);
  const offsets = tags.get(273) ?? [], counts = tags.get(279) ?? [];
  const bpp = (spp * bits) / 8, row = width * bpp;
  const raw = new Uint8Array(row * height);
  let filled = 0;
  offsets.forEach((off, s) => {
    const strip = bytes.subarray(off, off + (counts[s] ?? 0));
    const data = compression === 1 ? strip : compression === 5 ? lzw(strip) : compression === 32773 ? packBits(strip) : unzlibSync(strip);
    const rows = Math.min(rowsPerStrip, height - s * rowsPerStrip), want = rows * row;
    raw.set(data.subarray(0, Math.min(want, raw.length - filled)), filled);
    filled += want;
  });
  // the horizontal predictor: each sample the difference with the one to its left
  if (predictor === 2) {
    if (bits === 8) for (let y = 0; y < height; y++) for (let x = bpp; x < row; x++) raw[y * row + x] = (raw[y * row + x] + raw[y * row + x - bpp]) & 255;
    else for (let y = 0; y < height; y++) for (let x = spp; x < width * spp; x++) { const o = y * row + x * 2, p = o - spp * 2, sum = (u(raw, o, le) + u(raw, p, le)) & 65535; raw[o + (le ? 0 : 1)] = sum & 255; raw[o + (le ? 1 : 0)] = sum >> 8; }
  }
  const sample = (i: number) => (bits === 8 ? raw[i] : raw[i * 2 + (le ? 1 : 0)]);
  const map = tags.get(320), rgba = new Uint8ClampedArray(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    const s = p * spp, o = p * 4;
    if (photometric === 2) { rgba[o] = sample(s); rgba[o + 1] = sample(s + 1); rgba[o + 2] = sample(s + 2); rgba[o + 3] = spp > 3 ? sample(s + 3) : 255; }
    else if (photometric === 3 && map) { const k = sample(s), n = map.length / 3; rgba[o] = map[k] >> 8; rgba[o + 1] = map[n + k] >> 8; rgba[o + 2] = map[2 * n + k] >> 8; rgba[o + 3] = 255; }
    else { const g = photometric === 0 ? 255 - sample(s) : sample(s); rgba[o] = rgba[o + 1] = rgba[o + 2] = g; rgba[o + 3] = spp > 1 ? sample(s + 1) : 255; }
  }
  return { width, height, rgba };
}

const u = (b: Uint8Array, o: number, le: boolean) => (le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]);

/** TIFF's LZW: codes from 9 to 12 bits, most significant bit first, 256 clears, 257 ends */
function lzw(src: Uint8Array): Uint8Array {
  const out: number[] = [];
  let dict: number[][] = [], width = 9, bit = 0, prev: number[] | null = null;
  const reset = () => { dict = Array.from({ length: 258 }, (_, i) => [i]); width = 9; prev = null; };
  reset();
  const next = () => { let c = 0; for (let i = 0; i < width; i++, bit++) c = (c << 1) | ((src[bit >> 3] >> (7 - (bit & 7))) & 1); return c; };
  while (bit + width <= src.length * 8) {
    const code = next();
    if (code === 257) break;
    if (code === 256) { reset(); continue; }
    const entry: number[] = code < dict.length ? dict[code] : prev ? [...prev, prev[0]] : [];
    out.push(...entry);
    if (prev) dict.push([...prev, entry[0]]);
    prev = entry;
    // the width grows one code early, as TIFF writers do
    if (dict.length >= (1 << width) - 1 && width < 12) width++;
  }
  return Uint8Array.from(out);
}

/** PackBits: a run of copies or of literal bytes, each told by a signed count */
function packBits(src: Uint8Array): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < src.length;) {
    const n = (src[i++] << 24) >> 24;
    if (n >= 0) { for (let k = 0; k <= n; k++) out.push(src[i++]); }
    else if (n !== -128) { const b = src[i++]; for (let k = 0; k < 1 - n; k++) out.push(b); }
  }
  return Uint8Array.from(out);
}
