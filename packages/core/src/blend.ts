// Blend modes (plan J11): how a layer's colours mix with what is under it. The canvas does the first seventeen itself
// (the W3C compositing modes); the last six it cannot (subtract, divide, linear light, vivid light, pin light,
// dissolve): the renderer mixes those itself, pixel by pixel, with the formulas here, which the tests also use to
// check the canvas's own.

import type { BlendMode } from './types.ts';

export const BLEND_MODES = [
  'normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'add',
  'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity',
  'subtract', 'divide', 'linear-light', 'vivid-light', 'pin-light', 'dissolve',
] as const;

/** the modes the canvas cannot do itself: mixed by the renderer */
export const PASS_BLENDS: ReadonlySet<BlendMode> = new Set(['subtract', 'divide', 'linear-light', 'vivid-light', 'pin-light', 'dissolve']);

type RGB = [number, number, number];
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const dodge = (b: number, s: number) => (b === 0 ? 0 : s >= 1 ? 1 : Math.min(1, b / (1 - s)));
const burn = (b: number, s: number) => (b >= 1 ? 1 : s <= 0 ? 0 : 1 - Math.min(1, (1 - b) / s));
const hardLight = (b: number, s: number) => (s <= 0.5 ? b * 2 * s : b + (2 * s - 1) - b * (2 * s - 1));
const softLight = (b: number, s: number) => {
  if (s <= 0.5) return b - (1 - 2 * s) * b * (1 - b);
  const d = b <= 0.25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b);
  return b + (2 * s - 1) * (d - b);
};

/** one channel's mix, for the separable modes (backdrop b, source s, both 0 to 1) */
function separable(mode: BlendMode, b: number, s: number): number {
  switch (mode) {
    case 'multiply': return b * s;
    case 'screen': return b + s - b * s;
    case 'overlay': return hardLight(s, b);
    case 'darken': return Math.min(b, s);
    case 'lighten': return Math.max(b, s);
    case 'color-dodge': return dodge(b, s);
    case 'color-burn': return burn(b, s);
    case 'hard-light': return hardLight(b, s);
    case 'soft-light': return softLight(b, s);
    case 'difference': return Math.abs(b - s);
    case 'exclusion': return b + s - 2 * b * s;
    case 'subtract': return Math.max(0, b - s);
    case 'divide': return s <= 0 ? 1 : Math.min(1, b / s);
    case 'linear-light': return clamp(b + 2 * s - 1);
    case 'vivid-light': return s <= 0.5 ? burn(b, 2 * s) : dodge(b, 2 * s - 1);
    case 'pin-light': return s <= 0.5 ? Math.min(b, 2 * s) : Math.max(b, 2 * s - 1);
    default: return s;
  }
}

// the non-separable modes, as the W3C writes them
const lum = ([r, g, b]: RGB) => 0.3 * r + 0.59 * g + 0.11 * b;
function clipColor(c: RGB): RGB {
  const l = lum(c), n = Math.min(...c), x = Math.max(...c);
  let out = c;
  if (n < 0) out = out.map((v) => l + ((v - l) * l) / (l - n)) as RGB;
  if (x > 1) out = out.map((v) => l + ((v - l) * (1 - l)) / (x - l)) as RGB;
  return out;
}
const setLum = (c: RGB, l: number): RGB => { const d = l - lum(c); return clipColor([c[0] + d, c[1] + d, c[2] + d]); };
const sat = (c: RGB) => Math.max(...c) - Math.min(...c);
function setSat(c: RGB, s: number): RGB {
  const x = Math.max(...c), n = Math.min(...c);
  return c.map((v) => (x > n ? ((v - n) * s) / (x - n) : 0)) as RGB;
}

/** the mix of a source colour over a backdrop colour (0 to 1 each), as the mode has it */
export function blendColor(mode: BlendMode, b: RGB, s: RGB): RGB {
  switch (mode) {
    case 'hue': return setLum(setSat(s, sat(b)), lum(b));
    case 'saturation': return setLum(setSat(b, sat(s)), lum(b));
    case 'color': return setLum(s, lum(b));
    case 'luminosity': return setLum(b, lum(s));
    default: return [separable(mode, b[0], s[0]), separable(mode, b[1], s[1]), separable(mode, b[2], s[2])];
  }
}

/** a stable value in [0, 1) for a pixel: where a dissolving layer shows */
const grain = (x: number, y: number, seed: number) => {
  let h = Math.imul(x * 374761393 + y * 668265263 + seed * 2147483647, 1274126177);
  h ^= h >>> 13; h = Math.imul(h, 1103515245); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

/**
 * A source pixel laid over a backdrop pixel (RGBA, 0 to 255, colours not multiplied by alpha), at `opacity`: the
 * mode's mix where both are, each alone where the other is not. Dissolve shows the source whole or not at all,
 * as often as its opacity, by pixel (x, y).
 */
export function compositePixel(mode: BlendMode, src: ArrayLike<number>, dst: ArrayLike<number>, opacity = 1, x = 0, y = 0, seed = 0): [number, number, number, number] {
  let as = (src[3] / 255) * opacity;
  const ab = dst[3] / 255;
  if (mode === 'dissolve') { as = grain(x, y, seed) < as ? 1 : 0; mode = 'normal'; }
  if (mode === 'add') {
    const ao = Math.min(1, as + ab), c = [0, 1, 2].map((k) => Math.min(1, (src[k] / 255) * as + (dst[k] / 255) * ab));
    return [...c.map((v) => Math.round((ao ? v / ao : 0) * 255)), Math.round(ao * 255)] as [number, number, number, number];
  }
  const Cs: RGB = [src[0] / 255, src[1] / 255, src[2] / 255], Cb: RGB = [dst[0] / 255, dst[1] / 255, dst[2] / 255];
  const B = blendColor(mode, Cb, Cs), ao = as + ab - as * ab;
  const out = [0, 1, 2].map((k) => as * (1 - ab) * Cs[k] + as * ab * B[k] + (1 - as) * ab * Cb[k]);
  return [...out.map((v) => Math.round(clamp(ao ? v / ao : 0) * 255)), Math.round(ao * 255)] as [number, number, number, number];
}
