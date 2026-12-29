// Colours as people choose them (plan J14): hue, saturation and brightness for the picker's square, OKLCH for even
// steps of lightness, the colours used last, and the colour under a layer, which its contrast is read against.

import { contrastRatio, fromOklab, parseColor, pointer, staticValue, toCss, toOklab, type Composition, type Op, type TrammeDoc } from '@tramme/core';

/** hue (0 to 360), saturation and brightness (0 to 1) of an sRGB colour (0 to 255) */
export function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const R = r / 255, G = g / 255, B = b / 255, max = Math.max(R, G, B), min = Math.min(R, G, B), d = max - min;
  let h = 0;
  if (d > 0) h = max === R ? ((G - B) / d) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [(h * 60 + 360) % 360, max ? d / max : 0, max];
}

/** an sRGB colour (0 to 255) from its hue, saturation and brightness */
export function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const f = (n: number) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return [f(5) * 255, f(3) * 255, f(1) * 255];
}

/** a colour as the document writes it: #RRGGBB, or rgba() when it lets the picture through */
export function cssOf(r: number, g: number, b: number, a = 1): string {
  const out = toCss([r, g, b, a]);
  return out.startsWith('#') ? out.toUpperCase() : out;
}

/** lightness (0 to 1), chroma and hue (degrees) in OKLCH */
export function toOklch(css: string): [number, number, number] {
  const [r, g, b] = parseColor(css), [L, A, B] = toOklab(r, g, b);
  const C = Math.hypot(A, B);
  return [L, C, C < 1e-4 ? 0 : (Math.atan2(B, A) * 180 / Math.PI + 360) % 360];
}

/** a colour from OKLCH, brought into the screen's colours */
export function fromOklch(L: number, C: number, H: number, a = 1): string {
  const h = (H * Math.PI) / 180, [r, g, b] = fromOklab(L, C * Math.cos(h), C * Math.sin(h));
  return cssOf(r, g, b, a);
}

// ── the colours used last ───────────────────────────────────────
const RECENT_KEY = 'tramme.recentColours', RECENT_MAX = 12;
export function recentColours(): string[] {
  try { const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, RECENT_MAX) : []; } catch { return []; }
}
/** a colour chosen: first of the recent ones, once */
export function rememberColour(css: string) {
  if (!css || css.startsWith('@')) return;
  try { localStorage.setItem(RECENT_KEY, JSON.stringify([css, ...recentColours().filter((c) => c.toLowerCase() !== css.toLowerCase())].slice(0, RECENT_MAX))); } catch { /* private mode */ }
}

// ── contrast ────────────────────────────────────────────────────
/** how readable a colour is over another, as WCAG grades it */
export function contrastLevel(ratio: number): 'AAA' | 'AA' | 'large' | 'low' {
  return ratio >= 7 ? 'AAA' : ratio >= 4.5 ? 'AA' : ratio >= 3 ? 'large' : 'low';
}

interface Box { x: number; y: number; w: number; h: number }

/**
 * The colour under a layer: the nearest layer drawn before it, in its own composition, with a solid fill that covers
 * its middle, else the composition's background (black when it has none).
 */
export function colourUnder(doc: TrammeDoc, compId: string, id: string, boxOf: (id: string) => Box | null, resolve: (v: string) => string): string {
  const c: Composition | undefined = doc.compositions[compId];
  const plate = () => { const bg = c ? staticValue(c.background as never) : null; return typeof bg === 'string' ? resolve(bg) : '#000000'; };
  if (!c?.layers[id]) return plate();
  // the layers in drawing order, groups opened where they stand
  const drawn: string[] = [];
  const walk = (ids: string[]) => { for (const x of ids) { drawn.push(x); if (c.layers[x]?.children) walk(c.layers[x].children!); } };
  walk(c.order);
  const box = boxOf(id), mid = box ? [box.x + box.w / 2, box.y + box.h / 2] : null;
  const inside = (x: string) => { const l = c.layers[x]; return !!l?.children?.includes(id) || (!!l?.children && l.children.some(inside)); };
  for (let k = drawn.indexOf(id) - 1; k >= 0; k--) {
    const x = drawn[k], l = c.layers[x];
    if (!l || l.visible === false || l.children || inside(x)) continue;
    const fill = staticValue(l.props?.fill as never);
    if (typeof fill !== 'string') continue;
    const colour = resolve(fill);
    try { if (parseColor(colour)[3] < 0.95) continue; } catch { continue; }
    const b = boxOf(x);
    if (mid && b && (mid[0] < b.x || mid[0] > b.x + b.w || mid[1] < b.y || mid[1] > b.y + b.h)) continue;
    return colour;
  }
  return plate();
}

/** the contrast between a colour and what is under it, its alpha laid over that */
export function contrastOver(css: string, under: string): number {
  const [r, g, b, a] = parseColor(css), [R, G, B] = parseColor(under);
  return contrastRatio(cssOf(r * a + R * (1 - a), g * a + G * (1 - a), b * a + B * (1 - a)), under);
}

// ── palettes (plan J14.2) ───────────────────────────────────────
/** the colours a project uses (its layers' properties, keys and gradients, its colour tokens), the most used first */
export function projectColours(doc: TrammeDoc, max = 12): string[] {
  const count = new Map<string, number>();
  const seen = (v: string) => {
    if (!/^(#|rgba?\()/i.test(v.trim())) return;
    let css: string;
    try { const [r, g, b, a] = parseColor(v); css = cssOf(r, g, b, a); } catch { return; }
    count.set(css, (count.get(css) ?? 0) + 1);
  };
  const walk = (x: unknown, depth: number) => {
    if (depth > 12) return;
    if (typeof x === 'string') seen(x);
    else if (Array.isArray(x)) for (const y of x) walk(y, depth + 1);
    else if (x && typeof x === 'object') for (const y of Object.values(x)) walk(y, depth + 1);
  };
  for (const c of Object.values(doc.compositions)) { walk(c.background, 0); for (const l of Object.values(c.layers)) { walk(l.props, 0); walk(l.effects, 0); } }
  for (const t of Object.values(doc.tokens ?? {})) if (t.type === 'color' && typeof t.value === 'string') seen(t.value);
  return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, max).map(([c]) => c);
}

export const HARMONIES = ['complementary', 'analogous', 'triadic', 'split', 'square'] as const;
export type Harmony = (typeof HARMONIES)[number];
/** colours that go with one, by turning its hue in OKLCH (its lightness and chroma kept): the colour itself first */
export function harmony(css: string, kind: Harmony): string[] {
  const [L, C, H] = toOklch(css), [, , , a] = parseColor(css);
  const turns: Record<Harmony, number[]> = { complementary: [0, 180], analogous: [-30, 0, 30], triadic: [0, 120, 240], split: [0, 150, 210], square: [0, 90, 180, 270] };
  const own = cssOf(...(parseColor(css).slice(0, 3) as [number, number, number]), a);
  return turns[kind].map((d) => (d === 0 ? own : fromOklch(L, C, (H + d + 360) % 360, a)));
}

// ── one colour replaced everywhere (plan J14.3) ─────────────────
/** whether two colours are the same but for their opacity */
const sameRgb = (a: string, b: string) => { try { const p = parseColor(a), q = parseColor(b); return Math.round(p[0]) === Math.round(q[0]) && Math.round(p[1]) === Math.round(q[1]) && Math.round(p[2]) === Math.round(q[2]); } catch { return false; } };

/** a value with every colour that is `from` (whatever its opacity) made `to`, each keeping its own opacity; the same value when none is */
function swapped(x: unknown, from: string, to: string, depth = 0): unknown {
  if (depth > 12) return x;
  if (typeof x === 'string') {
    if (!/^(#|rgba?\()/i.test(x.trim()) || !sameRgb(x, from)) return x;
    const [r, g, b, a] = parseColor(to), own = parseColor(x)[3];
    return cssOf(r, g, b, own * a);
  }
  if (Array.isArray(x)) { const out = x.map((y) => swapped(y, from, to, depth + 1)); return out.some((y, k) => y !== x[k]) ? out : x; }
  if (x && typeof x === 'object') {
    let changed = false;
    const out: Record<string, unknown> = {};
    for (const [k, y] of Object.entries(x)) { const z = swapped(y, from, to, depth + 1); if (z !== y) changed = true; out[k] = z; }
    return changed ? out : x;
  }
  return x;
}

/**
 * The changes that make a colour another everywhere: layers' properties (their keys and gradients included), effects
 * and masks, compositions' backgrounds, colour tokens. A reference to a token is left as it is: it follows its token.
 */
export function replaceColourOps(doc: TrammeDoc, from: string, to: string): Op[] {
  const ops: Op[] = [];
  const put = (path: string, was: unknown) => { const now = swapped(was, from, to); if (now !== was) ops.push({ op: 'replace', path, value: now }); };
  for (const [cid, c] of Object.entries(doc.compositions)) {
    if (c.background !== undefined && c.background !== null) put(pointer('compositions', cid, 'background'), c.background);
    for (const [id, l] of Object.entries(c.layers)) {
      for (const [k, v] of Object.entries(l.props ?? {})) put(pointer('compositions', cid, 'layers', id, 'props', k), v);
      (l.effects ?? []).forEach((e, n) => { for (const [k, v] of Object.entries(e.props ?? {})) put(pointer('compositions', cid, 'layers', id, 'effects', String(n), 'props', k), v); });
    }
  }
  for (const [name, tk] of Object.entries(doc.tokens ?? {})) if (tk.type === 'color') put(pointer('tokens', name, 'value'), tk.value);
  return ops;
}

/** how many places use a colour (whatever its opacity), as replaceColourOps would change them */
export const colourUses = (doc: TrammeDoc, css: string): number => replaceColourOps(doc, css, css === '#000000' ? '#000001' : '#000000').length;
