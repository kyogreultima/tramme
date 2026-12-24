// Colours: CSS strings in the document ('#1C1917', '#1C191780', 'rgba(...)'),
// or a token reference ('@ink'). Interpolation happens on straight sRGB
// components by default, as CSS transitions do; in OKLab or OKLCh when a
// gradient or a keyframe asks (plan B23): blue to yellow then stays bright
// and coloured in the middle instead of going through grey.

import { clamp, lerp } from './math.ts';
import type { ColorSpace } from './types.ts';

/** [r, g, b] in 0..255, a in 0..1 */
export type RGBA = [number, number, number, number];

const cache = new Map<string, RGBA>();

export function parseColor(css: string): RGBA {
  const hit = cache.get(css);
  if (hit) return hit;
  const s = css.trim().toLowerCase();
  let out: RGBA | null = null;
  if (s === 'transparent') out = [0, 0, 0, 0];
  else if (s[0] === '#') {
    const h = s.slice(1);
    if (/^[0-9a-f]{3,4}$/.test(h)) {
      const v = [...h].map((c) => parseInt(c + c, 16));
      out = [v[0], v[1], v[2], h.length === 4 ? v[3] / 255 : 1];
    } else if (/^[0-9a-f]{6}([0-9a-f]{2})?$/.test(h)) {
      const v = [0, 2, 4, 6].map((i) => parseInt(h.slice(i, i + 2), 16));
      out = [v[0], v[1], v[2], h.length === 8 ? v[3] / 255 : 1];
    }
  } else {
    const m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/.exec(s);
    if (m) {
      const a = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
      out = [Number(m[1]), Number(m[2]), Number(m[3]), a];
    }
  }
  if (!out) throw new Error(`unreadable color: ${css}`);
  cache.set(css, out);
  return out;
}

/** an sRGB channel (0 to 1) in linear light */
export const srgbToLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
/** a linear channel (0 to 1) back in sRGB, clamped */
export const linearToSrgb = (c: number): number => { const x = Math.min(1, Math.max(0, c)); return x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055; };

export function isColor(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  try { parseColor(v); return true; } catch { return false; }
}

const hex2 = (v: number) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0');

export function toCss([r, g, b, a]: RGBA): string { return toCssRounded([r, g, b, a]); }
function toCssRounded([r, g, b, a]: RGBA): string {
  if (a >= 1) return '#' + hex2(r) + hex2(g) + hex2(b);
  return `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${+clamp(a).toFixed(4)})`;
}

export const COLOR_SPACES: readonly ColorSpace[] = ['srgb', 'oklab', 'oklch'];

/** an sRGB colour (0..255) in OKLab [L, a, b] (Björn Ottosson's) */
export function toOklab(r: number, g: number, b: number): [number, number, number] {
  const R = srgbToLinear(r / 255), G = srgbToLinear(g / 255), B = srgbToLinear(b / 255);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

/** an OKLab colour back in sRGB (0..255), clamped to the screen's colours */
export function fromOklab(L: number, a: number, b: number): [number, number, number] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const R = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, G = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, B = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  return [linearToSrgb(R) * 255, linearToSrgb(G) * 255, linearToSrgb(B) * 255];
}

/** a colour with its fractions kept (a gradient's stops between stops: rounding them would leave flat bands) */
const fineCss = ([r, g, b, a]: RGBA) => `rgba(${+clamp(r, 0, 255).toFixed(3)},${+clamp(g, 0, 255).toFixed(3)},${+clamp(b, 0, 255).toFixed(3)},${+clamp(a).toFixed(4)})`;

/** `fine`: the colour's channels not rounded to whole steps (for a gradient's stops) */
export function mixColor(a: string, b: string, t: number, space: ColorSpace = 'srgb', fine = false): string {
  const toCss = fine ? fineCss : toCssRounded;
  if (t <= 0) return a;
  if (t >= 1) return b;
  const A = parseColor(a), B = parseColor(b);
  const alpha = lerp(A[3], B[3], t);
  if (space === 'srgb') return toCss([lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t), alpha]);
  const p = toOklab(A[0], A[1], A[2]), q = toOklab(B[0], B[1], B[2]);
  if (space === 'oklab') { const [r, g, bl] = fromOklab(lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(p[2], q[2], t)); return toCss([r, g, bl, alpha]); }
  // OKLCh: lightness and chroma straight, the hue around the shorter way; a grey end takes the other end's hue
  const cp = Math.hypot(p[1], p[2]), cq = Math.hypot(q[1], q[2]);
  let hp = Math.atan2(p[2], p[1]), hq = Math.atan2(q[2], q[1]);
  if (cp < 1e-4) hp = hq; else if (cq < 1e-4) hq = hp;
  let dh = hq - hp;
  if (dh > Math.PI) dh -= 2 * Math.PI; else if (dh < -Math.PI) dh += 2 * Math.PI;
  const C = lerp(cp, cq, t), h = hp + dh * t;
  const [r, g, bl] = fromOklab(lerp(p[0], q[0], t), C * Math.cos(h), C * Math.sin(h));
  return toCss([r, g, bl, alpha]);
}

/** the relative luminance of a colour, 0 (black) to 1 (white), as WCAG reads it */
export function luminance(css: string): number {
  const [r, g, b] = parseColor(css);
  const lin = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** how far apart two colours read, 1 (the same) to 21 (black on white), as WCAG measures it: 3 for large shapes, 4.5 for text */
export function contrastRatio(a: string, b: string): number {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
