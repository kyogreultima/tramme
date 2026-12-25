// An animated GIF made scene by scene (plan D5). One palette for each scene, made
// from one frame in ten (a cut, a frame unlike the one before, starts a scene), so
// that a part of the picture that does not move keeps its colours; the pixels
// that did not change since the frame before are left transparent, the frame
// before showing through, so a still area never flickers and the file is lighter;
// a choice of dithering (none, ordered, error diffusion); a frame that changes
// nothing lengthens the one before. A film with transparent pixels is written
// frame by frame whole (a pixel that turns transparent must clear). It runs on
// RGBA frames only: in a worker (gif/worker.ts), or on the page when there is none.

import { GIFEncoder, nearestColorIndex, quantize } from 'gifenc';

export type GifDither = 'none' | 'bayer' | 'diffusion';

export interface GifOptions {
  width: number;
  height: number;
  /** ms a frame, exact (33.33… at 30 fps): GIF counts in hundredths, so each frame is written to the hundredth its end falls on, and the film keeps its length (plan E8) */
  delay: number;
  dither?: GifDither;
  /** times the film plays: 0 forever (the default), 1 once */
  loop?: number;
  /** colours of a palette, 2 to 256 */
  colors?: number;
}

/** one sampled pixel in this many, for a palette and for a cut */
const SAMPLE_STEP = 7;
/** a frame whose sampled pixels differ by more than this on average (0..255) from the one before starts a scene */
const CUT = 40;
/** a change smaller than this on every channel is no change (a still area's noise) */
const STILL = 2;
/** a shown colour this close (squared, over the nearest one's) to what a pixel asks is kept: no change written */
const KEEP = 3 * 4 * 4;
/** a scene's frames taken for its palette: one in this many */
const PALETTE_EVERY = 10;
/** a scene is written by this many frames at most (memory) */
const MAX_SCENE = 120;

const BAYER8 = (() => {
  const m = [[0, 32, 8, 40, 2, 34, 10, 42], [48, 16, 56, 24, 50, 18, 58, 26], [12, 44, 4, 36, 14, 46, 6, 38], [60, 28, 52, 20, 62, 30, 54, 22], [3, 35, 11, 43, 1, 33, 9, 41], [51, 19, 59, 27, 49, 17, 57, 25], [15, 47, 7, 39, 13, 45, 5, 37], [63, 31, 55, 23, 61, 29, 53, 21]];
  return Float32Array.from(m.flat(), (v) => (v + 0.5) / 64 - 0.5);
})();

/** the nearest colour of a palette for an RGB value, remembered by its 6 bits a channel */
function nearestOf(palette: number[][], transparent: number) {
  const opaque = palette.map((c, i) => (i === transparent ? [1e9, 1e9, 1e9] : c));
  const memo = new Int16Array(1 << 18).fill(-1);
  return (r: number, g: number, b: number) => {
    const key = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
    let i = memo[key];
    if (i < 0) memo[key] = i = nearestColorIndex(opaque, [r, g, b]);
    return i;
  };
}

const clamp8 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

export class GifScenes {
  private gif = GIFEncoder();
  private scene: Uint8Array[] = [];
  /** the last frame written: what a transparent pixel shows */
  private shown: Uint8Array | null = null;
  /** the colours a player shows now (the palettes' colours), RGB */
  private colors: Uint8Array | null = null;
  /** the frame held back, its delay still growing while frames change nothing */
  private held: { index: Uint8Array; palette: number[][]; transparent: number; end: number; rect: [number, number, number, number] } | null = null;
  /** ms from the film's start to the end of the last frame laid out, and to the end of the last frame written (whole hundredths) */
  private clock = 0;
  private written = 0;
  private first = true;
  private frames = 0;

  private o: GifOptions;
  constructor(o: GifOptions) { this.o = o; }

  /** a frame, RGBA at the GIF's size: kept with its scene, the scene written when the next one starts */
  add(rgba: Uint8Array) {
    const last = this.scene[this.scene.length - 1];
    if (last && (this.scene.length >= MAX_SCENE || differs(last, rgba) > CUT)) this.flush();
    this.scene.push(rgba);
    this.frames++;
  }

  /** the bytes written so far (the frames held in the scene not counted) */
  get bytes() { return this.gif.bytesView().length; }

  /** the file */
  finish(): Uint8Array {
    this.flush();
    this.release(false);
    this.gif.finish();
    return this.gif.bytes();
  }

  private flush() {
    const frames = this.scene;
    if (!frames.length) return;
    this.scene = [];
    const { width: W, height: H } = this.o;
    // transparent pixels in the scene: no deltas (a pixel that turns transparent clears)
    let alpha = false;
    for (const f of frames) { for (let i = 3; i < f.length; i += 4 * SAMPLE_STEP) if (f[i] < 128) { alpha = true; break; } if (alpha) break; }
    // the palette: one frame in ten, one pixel in SAMPLE_STEP, one slot kept for transparency
    const picked = frames.filter((_, i) => i % PALETTE_EVERY === 0);
    const sample = new Uint8Array(Math.ceil((W * H) / SAMPLE_STEP) * 4 * picked.length);
    let n = 0;
    for (const f of picked) for (let p = 0; p < W * H; p += SAMPLE_STEP) { sample[n++] = f[p * 4]; sample[n++] = f[p * 4 + 1]; sample[n++] = f[p * 4 + 2]; sample[n++] = 255; }
    const palette = quantize(sample.subarray(0, n), Math.max(2, Math.min(256, this.o.colors ?? 256)) - 1, { format: 'rgb565' }) as number[][];
    const transparent = palette.length;
    palette.push([0, 0, 0]);
    const nearest = nearestOf(palette, transparent);
    const dither = this.o.dither ?? 'none';
    const err = dither === 'diffusion' ? new Float32Array((W + 2) * 3 * 2) : null;
    for (const f of frames) {
      this.clock += this.o.delay;
      // a delta of the frame shown before, within a scene or across one: what did not change stays as shown
      const prev = !alpha && this.shown ? this.shown : null, seen = prev ? this.colors! : null;
      const colors = seen ? new Uint8Array(seen) : new Uint8Array(W * H * 3);
      const index = new Uint8Array(W * H);
      let changed = !prev, x0 = W, y0 = H, x1 = -1, y1 = -1;
      if (err) err.fill(0);
      for (let y = 0; y < H; y++) {
        const row = err ? (y & 1) * (W + 2) * 3 : 0, next = err ? ((y + 1) & 1) * (W + 2) * 3 : 0;
        if (err) err.fill(0, next, next + (W + 2) * 3);
        for (let x = 0; x < W; x++) {
          const p = y * W + x, i = p * 4;
          if (f[i + 3] < 128) { index[p] = transparent; continue; }
          if (prev && Math.abs(f[i] - prev[i]) <= STILL && Math.abs(f[i + 1] - prev[i + 1]) <= STILL && Math.abs(f[i + 2] - prev[i + 2]) <= STILL) { index[p] = transparent; continue; }
          let r = f[i], g = f[i + 1], b = f[i + 2];
          if (dither === 'bayer') { const d = BAYER8[(y & 7) * 8 + (x & 7)] * 24; r = clamp8(r + d); g = clamp8(g + d); b = clamp8(b + d); }
          else if (err) { const e = row + (x + 1) * 3; r = clamp8(r + err[e]); g = clamp8(g + err[e + 1]); b = clamp8(b + err[e + 2]); }
          let k = nearest(r | 0, g | 0, b | 0), c: ArrayLike<number> = palette[k];
          // the colour shown already about as good as the nearest: kept, nothing written
          if (seen) {
            const q = p * 3, dr = r - seen[q], dg = g - seen[q + 1], db = b - seen[q + 2], nr = r - c[0], ng = g - c[1], nb = b - c[2];
            if (dr * dr + dg * dg + db * db <= nr * nr + ng * ng + nb * nb + KEEP) { k = transparent; c = seen.subarray(q, q + 3); }
          }
          index[p] = k;
          if (k !== transparent) {
            changed = true;
            if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
            colors[p * 3] = c[0]; colors[p * 3 + 1] = c[1]; colors[p * 3 + 2] = c[2];
          }
          if (err) {
            const er = r - c[0], eg = g - c[1], eb = b - c[2], e = row + (x + 1) * 3, d = next + (x + 1) * 3;
            err[e + 3] += er * 7 / 16; err[e + 4] += eg * 7 / 16; err[e + 5] += eb * 7 / 16;
            err[d - 3] += er * 3 / 16; err[d - 2] += eg * 3 / 16; err[d - 1] += eb * 3 / 16;
            err[d] += er * 5 / 16; err[d + 1] += eg * 5 / 16; err[d + 2] += eb * 5 / 16;
            err[d + 3] += er / 16; err[d + 4] += eg / 16; err[d + 5] += eb / 16;
          }
        }
      }
      // what is shown now: the colours written where they changed, the frame before elsewhere
      const shown = prev ? new Uint8Array(prev) : new Uint8Array(W * H * 4);
      for (let p = 0; p < W * H; p++) {
        const k = index[p];
        if (k === transparent) continue;
        // the source kept, not the palette's colour: a still area is compared with what it was
        shown[p * 4] = f[p * 4]; shown[p * 4 + 1] = f[p * 4 + 1]; shown[p * 4 + 2] = f[p * 4 + 2]; shown[p * 4 + 3] = 255;
      }
      this.shown = shown;
      this.colors = colors;
      if (!changed && this.held) { this.held.end = this.clock; continue; }
      // the frame before stays in place under this one when it is a delta, which is written over its changed rectangle only
      this.release(!!prev);
      if (prev && x1 >= 0 && (x0 > 0 || y0 > 0 || x1 < W - 1 || y1 < H - 1)) {
        const w = x1 - x0 + 1, h = y1 - y0 + 1, part = new Uint8Array(w * h);
        for (let y = 0; y < h; y++) part.set(index.subarray((y0 + y) * W + x0, (y0 + y) * W + x0 + w), y * w);
        this.held = { index: part, palette, transparent, end: this.clock, rect: [x0, y0, w, h] };
      } else this.held = { index, palette, transparent, end: this.clock, rect: [0, 0, W, H] };
    }
  }

  /** the frame held back, written; `under`: the next frame is a delta, drawn over it */
  private release(under: boolean) {
    const h = this.held;
    if (!h) return;
    this.held = null;
    const [x, y, w, hh] = h.rect, at = this.gif.bytesView().length;
    // the frame shown until the hundredth its end falls on: 3, 3, 4 hundredths at 30 fps, never a drift
    const delay = Math.round(h.end / 10) * 10 - this.written;
    this.written += delay;
    this.gif.writeFrame(h.index, w, hh, {
      palette: h.palette, delay, transparent: true, transparentIndex: h.transparent,
      // left in place when the next frame is a delta over it; cleared otherwise (transparent pixels of the film, the loop's start)
      dispose: under ? 1 : 2,
      ...(this.first ? { repeat: this.o.loop === undefined || this.o.loop === 0 ? 0 : this.o.loop === 1 ? -1 : this.o.loop - 1 } : {}),
    });
    // gifenc writes every frame at (0, 0): a rectangle's place set in its image descriptor, after the 8 bytes of its control block
    if (x || y) {
      const out = this.gif.bytesView(), d = at + 8;
      if (out[d] !== 0x2c) throw new Error('GIF: image descriptor not found');
      out[d + 1] = x & 255; out[d + 2] = x >> 8; out[d + 3] = y & 255; out[d + 4] = y >> 8;
    }
    this.first = false;
  }
}

/** how much two frames differ, on their sampled pixels (0..255) */
function differs(a: Uint8Array, b: Uint8Array): number {
  let s = 0, n = 0;
  for (let i = 0; i < a.length; i += 4 * SAMPLE_STEP * 3) { s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); n += 3; }
  return n ? s / n : 0;
}

/** a frame made smaller, each pixel the mean of those it covers (a GIF made lighter to fit a weight) */
export function shrinkFrame(src: Uint8Array, W: number, H: number, w: number, h: number): Uint8Array {
  if (w === W && h === H) return src;
  const out = new Uint8Array(w * h * 4), sx = W / w, sy = H / h;
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * sy), y1 = Math.max(y0 + 1, Math.floor((y + 1) * sy));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * sx), x1 = Math.max(x0 + 1, Math.floor((x + 1) * sx));
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { const i = (yy * W + xx) * 4; r += src[i]; g += src[i + 1]; b += src[i + 2]; a += src[i + 3]; n++; }
      const o = (y * w + x) * 4;
      out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = a / n;
    }
  }
  return out;
}

/** what is given up, in order, to bring a GIF under a weight: colours, then frames, then size */
export const GIF_LIGHTER = [
  { colors: 256, step: 1, shrink: 1 },
  { colors: 128, step: 1, shrink: 1 },
  { colors: 128, step: 2, shrink: 1 },
  { colors: 96, step: 2, shrink: 0.75 },
  { colors: 64, step: 2, shrink: 0.5 },
] as const;
