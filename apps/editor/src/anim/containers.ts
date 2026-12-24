// Animated pictures assembled from still pictures (plan D9): an APNG from PNG
// frames, an animated WebP from WebP frames, a sprite sheet's description. The
// browser encodes each frame (its canvas writes PNG and WebP); these only lay the
// frames' compressed data in the animated container, without decoding them.

/** the CRC-32 of PNG chunks */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(bytes: Uint8Array, crc = 0xffffffff): number {
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
  return crc;
}

interface PngChunk { type: string; data: Uint8Array }
function pngChunks(png: Uint8Array): PngChunk[] {
  const out: PngChunk[] = [], v = new DataView(png.buffer, png.byteOffset, png.byteLength);
  if (png[1] !== 0x50 || png[2] !== 0x4e || png[3] !== 0x47) throw new Error('not a PNG');
  for (let at = 8; at + 8 <= png.length;) {
    const len = v.getUint32(at), type = String.fromCharCode(png[at + 4], png[at + 5], png[at + 6], png[at + 7]);
    out.push({ type, data: png.subarray(at + 8, at + 8 + len) });
    at += 12 + len;
  }
  return out;
}
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length), v = new DataView(out.buffer);
  v.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  v.setUint32(8 + data.length, (crc32(out.subarray(4, 8 + data.length)) ^ 0xffffffff) >>> 0);
  return out;
}
const u32 = (...n: number[]) => { const b = new Uint8Array(n.length * 4), v = new DataView(b.buffer); n.forEach((x, i) => v.setUint32(i * 4, x)); return b; };
const concat = (parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };

/**
 * An APNG from PNG frames of one size: each frame drawn whole over the one before cleared
 * (full transparency kept), `delay` ms each, played `loop` times (0 forever).
 */
export function apng(frames: Uint8Array[], delay: number, loop = 0): Uint8Array {
  if (!frames.length) throw new Error('an APNG needs frames');
  const first = pngChunks(frames[0]), ihdr = first.find((c) => c.type === 'IHDR')!.data;
  const w = new DataView(ihdr.buffer, ihdr.byteOffset).getUint32(0), h = new DataView(ihdr.buffer, ihdr.byteOffset).getUint32(4);
  const parts: Uint8Array[] = [frames[0].subarray(0, 8), chunk('IHDR', ihdr), chunk('acTL', u32(frames.length, loop))];
  let seq = 0;
  // delay as a fraction: ms / 1000
  const fctl = () => { const b = new Uint8Array(26), v = new DataView(b.buffer); v.setUint32(0, seq++); v.setUint32(4, w); v.setUint32(8, h); v.setUint32(12, 0); v.setUint32(16, 0); v.setUint16(20, Math.round(delay)); v.setUint16(22, 1000); b[24] = 1; b[25] = 0; return chunk('fcTL', b); };
  frames.forEach((png, i) => {
    const cs = pngChunks(png);
    parts.push(fctl());
    for (const c of cs.filter((x) => x.type === 'IDAT')) {
      if (i === 0) parts.push(chunk('IDAT', c.data));
      else parts.push(chunk('fdAT', concat([u32(seq++), c.data])));
    }
  });
  parts.push(chunk('IEND', new Uint8Array(0)));
  return concat(parts);
}

interface WebpChunk { fourcc: string; data: Uint8Array }
function webpChunks(webp: Uint8Array): WebpChunk[] {
  const s = (o: number) => String.fromCharCode(webp[o], webp[o + 1], webp[o + 2], webp[o + 3]);
  if (s(0) !== 'RIFF' || s(8) !== 'WEBP') throw new Error('not a WebP');
  const v = new DataView(webp.buffer, webp.byteOffset, webp.byteLength), out: WebpChunk[] = [];
  for (let at = 12; at + 8 <= webp.length;) {
    const size = v.getUint32(at + 4, true);
    out.push({ fourcc: s(at), data: webp.subarray(at + 8, at + 8 + size) });
    at += 8 + size + (size & 1);
  }
  return out;
}
function riffChunk(fourcc: string, data: Uint8Array): Uint8Array {
  const pad = data.length & 1, out = new Uint8Array(8 + data.length + pad), v = new DataView(out.buffer);
  for (let i = 0; i < 4; i++) out[i] = fourcc.charCodeAt(i);
  v.setUint32(4, data.length, true);
  out.set(data, 8);
  return out;
}
const u24 = (n: number) => new Uint8Array([n & 255, (n >> 8) & 255, (n >> 16) & 255]);

/**
 * An animated WebP from WebP frames of one size (lossy with their alpha, or lossless), `delay` ms
 * each, played `loop` times (0 forever), each frame replacing the one before.
 */
export function animatedWebp(frames: Uint8Array[], width: number, height: number, delay: number, loop = 0): Uint8Array {
  if (!frames.length) throw new Error('an animated WebP needs frames');
  const bodies = frames.map((f) => webpChunks(f).filter((c) => c.fourcc === 'ALPH' || c.fourcc === 'VP8 ' || c.fourcc === 'VP8L'));
  const alpha = bodies.some((b) => b.some((c) => c.fourcc === 'ALPH' || c.fourcc === 'VP8L'));
  // VP8X: animation, and alpha when a frame has it
  const vp8x = new Uint8Array(10);
  vp8x[0] = 0x02 | (alpha ? 0x10 : 0);
  vp8x.set(u24(width - 1), 4); vp8x.set(u24(height - 1), 7);
  const anim = new Uint8Array(6);
  new DataView(anim.buffer).setUint16(4, loop, true);
  const frameChunks = bodies.map((b) => {
    const head = new Uint8Array(16);
    head.set(u24(0), 0); head.set(u24(0), 3); head.set(u24(width - 1), 6); head.set(u24(height - 1), 9); head.set(u24(Math.round(delay)), 12);
    // no blending (the frame replaces what is under it), no disposal
    head[15] = 0x02;
    return riffChunk('ANMF', concat([head, ...b.map((c) => riffChunk(c.fourcc, c.data))]));
  });
  const body = concat([new TextEncoder().encode('WEBP'), riffChunk('VP8X', vp8x), riffChunk('ANIM', anim), ...frameChunks]);
  return concat([new TextEncoder().encode('RIFF'), (() => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, body.length, true); return b; })(), body]);
}

/** a sprite sheet's description, as the usual "hash" JSON of sprite tools (TexturePacker, Phaser, PixiJS) */
type Rect = { x: number; y: number; w: number; h: number };
export interface SpriteFrame { frame: Rect; rotated: false; trimmed: false; spriteSourceSize: Rect; sourceSize: { w: number; h: number }; duration: number }
export function spriteSheetJson(name: string, count: number, cols: number, w: number, h: number, delay: number, sheet: { width: number; height: number }) {
  const frames: Record<string, SpriteFrame> = {};
  for (let i = 0; i < count; i++) {
    frames[`${name}_${String(i).padStart(4, '0')}`] = { frame: { x: (i % cols) * w, y: Math.floor(i / cols) * h, w, h }, rotated: false, trimmed: false, spriteSourceSize: { x: 0, y: 0, w, h }, sourceSize: { w, h }, duration: Math.round(delay) };
  }
  return { frames, animations: { [name]: Object.keys(frames) }, meta: { app: 'Tramme', image: `${name}.png`, format: 'RGBA8888', size: { w: sheet.width, h: sheet.height }, scale: '1' } };
}

const box = (t: string, ...parts: Uint8Array[]) => { const body = concat(parts), out = new Uint8Array(8 + body.length); new DataView(out.buffer).setUint32(0, out.length); out.set(ascii(t), 4); out.set(body, 8); return out; };
const full = (t: string, version: number, flags: number, ...parts: Uint8Array[]) => box(t, new Uint8Array([version, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255]), ...parts);
const u16 = (...n: number[]) => { const b = new Uint8Array(n.length * 2), v = new DataView(b.buffer); n.forEach((x, i) => v.setUint16(i * 2, x)); return b; };
const ascii = (s: string) => new TextEncoder().encode(s);

/** an ISO box read for editing: what follows its type up to its children, then its children (containers only) */
interface IsoBox { type: string; head: Uint8Array; kids?: IsoBox[] }
/** the boxes of an MP4 that hold boxes, and the bytes of their own before them */
const HOLDERS: Record<string, number> = { moov: 0, trak: 0, mdia: 0, minf: 0, stbl: 0, dinf: 0, edts: 0, stsd: 8, av01: 78 };
function readBoxes(b: Uint8Array, from = 0, to = b.length): IsoBox[] {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), out: IsoBox[] = [];
  for (let at = from; at + 8 <= to;) {
    let size = v.getUint32(at), head = 8;
    if (size === 1) { size = Number(v.getBigUint64(at + 8)); head = 16; } else if (size === 0) size = to - at;
    if (size < head || at + size > to) throw new Error('AVIF: a box of the MP4 is cut');
    const type = String.fromCharCode(...b.subarray(at + 4, at + 8)), own = HOLDERS[type];
    out.push(own === undefined ? { type, head: b.subarray(at + head, at + size) } : { type, head: b.slice(at + head, at + head + own), kids: readBoxes(b, at + head + own, at + size) });
    at += size;
  }
  return out;
}
const writeBox = (x: IsoBox): Uint8Array => box(x.type, x.head, ...(x.kids ?? []).map(writeBox));
const kid = (x: IsoBox, ...path: string[]): IsoBox => {
  let at = x;
  for (const t of path) { const k = at.kids?.find((y) => y.type === t); if (!k) throw new Error(`AVIF: ${t} not found in the MP4`); at = k; }
  return at;
};
const dv = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** one track of an MP4 written by the export: its moov, its trak, the bytes of its mdat and where they began */
function trackOf(mp4: Uint8Array) {
  const top = readBoxes(mp4), moov = top.find((x) => x.type === 'moov'), mdat = top.find((x) => x.type === 'mdat');
  if (!moov || !mdat) throw new Error('AVIF: the MP4 has no moov or mdat');
  const trak = kid(moov, 'trak'), stbl = kid(trak, 'mdia', 'minf', 'stbl'), entry = kid(stbl, 'stsd', 'av01');
  const ispe = dv(entry.head);
  return { moov, trak, stbl, entry, data: mdat.head, dataAt: mdat.head.byteOffset - mp4.byteOffset, width: ispe.getUint16(24), height: ispe.getUint16(26), av1C: writeBox(kid(entry, 'av1C')) };
}
/** moves a track's chunk offsets by `delta`, and gives its first sample's place and size */
function moveChunks(stbl: IsoBox, delta: number): { first: number; length: number } {
  const co = stbl.kids!.find((x) => x.type === 'stco' || x.type === 'co64');
  const sz = kid(stbl, 'stsz'), szv = dv(sz.head);
  if (!co) throw new Error('AVIF: the MP4 has no chunk offsets');
  const v = dv(co.head), n = v.getUint32(4), wide = co.type === 'co64';
  for (let i = 0; i < n; i++) {
    if (wide) v.setBigUint64(8 + i * 8, v.getBigUint64(8 + i * 8) + BigInt(delta));
    else v.setUint32(8 + i * 4, v.getUint32(8 + i * 4) + delta);
  }
  return { first: wide ? Number(v.getBigUint64(8)) : v.getUint32(8), length: szv.getUint32(4) || szv.getUint32(12) };
}
/** a track made a picture's (plan D9): handler pict (auxv for transparency), its pre_defined field zero (a reader of AVIF refuses QuickTime's mhlr there) */
function pictureTrack(trak: IsoBox, handler: 'pict' | 'auxv', id: number) {
  const hdlr = kid(trak, 'mdia', 'hdlr');
  hdlr.head.fill(0, 4, 8); hdlr.head.set(ascii(handler), 8);
  const tkhd = kid(trak, 'tkhd'), version = tkhd.head[0];
  dv(tkhd.head).setUint32(version === 1 ? 20 : 12, id);
}

const ALPHA_URN = 'urn:mpeg:mpegB:cicp:systems:auxiliary:alpha\0';

/**
 * MP4s holding one AV1 track each made an AVIF image sequence (plan D9): its ftyp given the brands of
 * one (avis, avif, msf1, miaf…), its track a picture's, a meta box naming the first frame as the still
 * image (what a reader of AVIF pictures needs), and, given the film of its transparency (the alpha as
 * grey), that film as a second track and item marked as the first's alpha (auxv, auxl, auxi, auxC).
 */
export function avifSequence(colour: Uint8Array, alpha?: Uint8Array): Uint8Array {
  const c = trackOf(colour), a = alpha ? trackOf(alpha) : null;
  pictureTrack(c.trak, 'pict', 1);
  const moov = c.moov;
  if (a) {
    pictureTrack(a.trak, 'auxv', 2);
    a.entry.kids!.push({ type: 'auxi', head: concat([new Uint8Array(4), ascii(ALPHA_URN)]) });
    a.trak.kids!.splice(1, 0, { type: 'tref', head: box('auxl', u32(1)) });
    moov.kids!.push(a.trak);
    // the next free track number, after the alpha's
    const mvhd = kid(moov, 'mvhd');
    dv(mvhd.head).setUint32(mvhd.head[0] === 1 ? 108 : 96, 3);
  }
  const ftyp = box('ftyp', ascii('avis'), u32(0), ...['avis', 'avif', 'msf1', 'iso8', 'mif1', 'miaf', 'MA1B'].map(ascii));
  const meta = (at: { first: number; length: number }[]) => full('meta', 0, 0,
    full('hdlr', 0, 0, u32(0), ascii('pict'), new Uint8Array(13)),
    full('pitm', 0, 0, u16(1)),
    full('iloc', 0, 0, new Uint8Array([0x44, 0x00]), u16(at.length), ...at.map((x, i) => concat([u16(i + 1, 0, 1), u32(x.first, x.length)]))),
    full('iinf', 0, 0, u16(at.length), ...at.map((_, i) => full('infe', 2, 0, u16(i + 1, 0), ascii('av01'), new Uint8Array(1)))),
    ...(a ? [full('iref', 0, 0, box('auxl', u16(2, 1, 1)))] : []),
    box('iprp',
      box('ipco', full('ispe', 0, 0, u32(c.width, c.height)), c.av1C, full('pixi', 0, 0, new Uint8Array([3, 8, 8, 8])),
        ...(a ? [a.av1C, full('pixi', 0, 0, new Uint8Array([1, 8])), full('auxC', 0, 0, ascii(ALPHA_URN))] : [])),
      full('ipma', 0, 0, u32(at.length), u16(1), new Uint8Array([3, 0x01, 0x82, 0x03]), ...(a ? [u16(2), new Uint8Array([4, 0x01, 0x84, 0x05, 0x86])] : []))));
  // where the frames go: after ftyp, meta, moov and the mdat's header (their sizes do not depend on the offsets)
  const metaSize = meta(a ? [{ first: 0, length: 0 }, { first: 0, length: 0 }] : [{ first: 0, length: 0 }]).length;
  const data = a ? concat([c.data, a.data]) : c.data, wide = data.length + 8 > 0xffffffff;
  const start = ftyp.length + metaSize + writeBox(moov).length + (wide ? 16 : 8);
  const firsts = [moveChunks(c.stbl, start - c.dataAt)];
  if (a) firsts.push(moveChunks(a.stbl, start + c.data.length - a.dataAt));
  const mdatHead = new Uint8Array(wide ? 16 : 8), mv = dv(mdatHead);
  if (wide) { mv.setUint32(0, 1); mdatHead.set(ascii('mdat'), 4); mv.setBigUint64(8, BigInt(data.length + 16)); }
  else { mv.setUint32(0, data.length + 8); mdatHead.set(ascii('mdat'), 4); }
  return concat([ftyp, meta(firsts), writeBox(moov), mdatHead, data]);
}
