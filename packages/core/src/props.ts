// Property values: kind detection, token resolution, eases and keyframe
// interpolation. Keys starting with '$' are reserved: a static object value
// (a gradient, a path) never carries $k, $expr or $link.

import { mixColor } from './color.ts';
import { matchPaths } from './path-morph.ts';
import { cubicBezier, lerp, linear, type EaseFn } from './math.ts';
import { isShapedEase, shapedFn } from './eases.ts';
import type { Paint, PathValue, PropType } from './registry.ts';
import type { ColorSpace, EaseSpec, ExprProp, Keyframe, KeyframedProp, LinkProp, ModifierSpec, SplitProp, Token, Vec2 } from './types.ts';

export type PropKind = 'static' | 'keyframes' | 'expression' | 'link' | 'split';

const isPlainObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export function propKind(p: unknown): PropKind {
  if (isPlainObject(p)) {
    if ('$link' in p) return 'link';
    if ('$xy' in p) return 'split';
    if ('$k' in p) return 'keyframes';
    if ('$expr' in p) return 'expression';
  }
  return 'static';
}
/** the value of a static property, raw or in its { $v } form */
export const staticValue = (p: unknown) => (isPlainObject(p) && '$v' in p ? p.$v : p);
/** the modifier stack of a property, if any */
export const modsOf = (p: unknown): ModifierSpec[] | null =>
  isPlainObject(p) && Array.isArray(p.$mod) && p.$mod.length ? (p.$mod as ModifierSpec[]) : null;
export const asKeyframed = (p: unknown) => p as KeyframedProp;
export const asExpr = (p: unknown) => p as ExprProp;
export const asLink = (p: unknown) => p as LinkProp;
export const asSplit = (p: unknown) => p as SplitProp;

// ── tokens ───────────────────────────────────────────────────
export type Tokens = Record<string, Token>;

export function tokenValue(tokens: Tokens, ref: string, depth = 0): unknown {
  const name = ref.startsWith('@') ? ref.slice(1) : ref;
  const tk = tokens[name];
  if (!tk) throw new Error(`unknown token: @${name}`);
  // a token may alias another one
  if (typeof tk.value === 'string' && tk.value.startsWith('@') && depth < 8) return tokenValue(tokens, tk.value, depth + 1);
  return tk.value;
}

/** the project's colours (plan P5.4): its tokens that are colours, in their order, aliases followed; what a chart drawn « in the project's colours » takes */
const palettes = new WeakMap<Tokens, string[]>();
export function projectPalette(tokens: Tokens | undefined): string[] {
  if (tokens && palettes.has(tokens)) return palettes.get(tokens)!;
  const out: string[] = [];
  for (const name of Object.keys(tokens ?? {})) {
    let v: unknown;
    try { v = tokenValue(tokens!, name); } catch { continue; }
    if (typeof v === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v) && !out.includes(v)) out.push(v);
  }
  if (tokens) palettes.set(tokens, out);
  return out;
}

const resolveColor = (v: unknown, tokens: Tokens) =>
  typeof v === 'string' && v.startsWith('@') ? (tokenValue(tokens, v) as string) : v;

/** replace inline colour tokens ('@ink') in colour and paint values */
export function resolveTokens(type: PropType, v: unknown, tokens: Tokens): unknown {
  if (type === 'color') return resolveColor(v, tokens);
  if (type === 'paint') {
    if (typeof v === 'string') return resolveColor(v, tokens);
    // a mesh's colours (plan J9.2)
    if (isPlainObject(v) && v.type === 'mesh' && Array.isArray(v.colors)) return { ...v, colors: (v.colors as string[]).map((c) => resolveColor(c, tokens)) };
    if (isPlainObject(v) && Array.isArray(v.stops)) {
      return { ...v, stops: (v.stops as [number, string][]).map(([o, c]) => [o, resolveColor(c, tokens)]) };
    }
  }
  if (type === 'ease' && typeof v === 'string' && v.startsWith('@')) return tokenValue(tokens, v);
  return v;
}

/** what a default's colour token stands for in a document that does not define it: a new project's own colours */
const DEFAULT_COLORS: Tokens = {
  background: { type: 'color', value: '#0E0F12' },
  text: { type: 'color', value: '#F4F5F7' },
  accent: { type: 'color', value: '#2EC4B6' },
};

/** a schema's default with its tokens resolved: the document's, else a new project's (a default never fails a frame) */
export const resolveDefault = (def: { type: PropType; default: unknown }, tokens: Tokens): unknown =>
  resolveTokens(def.type, def.default, typeof def.default === 'string' && def.default.startsWith('@') && !tokens[def.default.slice(1)] ? { ...DEFAULT_COLORS, ...tokens } : tokens);

// ── eases ────────────────────────────────────────────────────
const bezierCache = new Map<string, EaseFn>();
/** by the curve's array itself first: a keyframe's ease is found again without a key built */
const bezierOf = new WeakMap<object, EaseFn>();

/** ease function of a segment, or 'hold' */
export function easeFn(spec: EaseSpec | undefined, tokens: Tokens): EaseFn | 'hold' {
  if (spec === undefined || spec === 'linear') return linear;
  if (spec === 'hold') return 'hold';
  if (typeof spec === 'string') return easeFn(tokenValue(tokens, spec) as EaseSpec, tokens);
  let f = bezierOf.get(spec);
  if (f) return f;
  // a spring, steps or points (plan L1); a shape of a later version goes straight, as the document is read-only then
  if (isShapedEase(spec)) { f = shapedFn(spec) ?? linear; bezierOf.set(spec, f); return f; }
  const key = spec.join(',');
  f = bezierCache.get(key);
  if (!f) { f = cubicBezier(spec[0], spec[1], spec[2], spec[3]); bezierCache.set(key, f); }
  bezierOf.set(spec, f);
  return f;
}

// ── interpolation ────────────────────────────────────────────
const lerpVec = (a: number[], b: number[], p: number) => a.map((x, i) => lerp(x, b[i], p));

function lerpPaint(a: Paint, b: Paint, p: number, space: ColorSpace): Paint {
  if (typeof a === 'string' && typeof b === 'string') return mixColor(a, b, p, space);
  // two meshes of one grid: their boxes and each colour mixed (plan J9.2)
  if (isPlainObject(a) && isPlainObject(b) && a.type === 'mesh' && b.type === 'mesh') {
    if (a.columns !== b.columns || a.rows !== b.rows || a.colors.length !== b.colors.length) return p < 1 ? a : b;
    return { ...(p < 0.5 ? a : b), box: lerpVec(a.box, b.box, p) as [number, number, number, number], colors: a.colors.map((c, i) => mixColor(c, b.colors[i], p, space)) };
  }
  // two patterns of one image: moved and scaled between them (plan J9.3)
  if (isPlainObject(a) && isPlainObject(b) && a.type === 'pattern' && b.type === 'pattern') {
    if (a.asset !== b.asset) return p < 1 ? a : b;
    return { ...(p < 0.5 ? a : b), scale: lerp(a.scale, b.scale, p), offset: lerpVec(a.offset, b.offset, p) as Vec2 };
  }
  // two framings of one image: its focus moved (plan J10)
  if (isPlainObject(a) && isPlainObject(b) && a.type === 'image' && b.type === 'image') return a.asset === b.asset ? { ...(p < 0.5 ? a : b), focus: lerpVec(a.focus, b.focus, p) as Vec2 } : p < 1 ? a : b;
  if (isPlainObject(a) && isPlainObject(b) && 'stops' in a && 'stops' in b && a.type === b.type && a.stops.length === b.stops.length) {
    const stops = a.stops.map(([o, c], i) => [lerp(o, b.stops[i][0], p), mixColor(c, b.stops[i][1], p, space)] as [number, string]);
    // the gradient keeps how it mixes its own stops
    const mixes = (p < 0.5 ? a.space : b.space) ? { space: (p < 0.5 ? a.space : b.space)! } : {};
    if (a.type === 'linear' && b.type === 'linear') return { type: 'linear', from: lerpVec(a.from, b.from, p) as Vec2, to: lerpVec(a.to, b.to, p) as Vec2, stops, ...mixes };
    if (a.type === 'radial' && b.type === 'radial') return { type: 'radial', center: lerpVec(a.center, b.center, p) as Vec2, radius: lerp(a.radius, b.radius, p), stops, ...mixes };
    if (a.type === 'conic' && b.type === 'conic') return { type: 'conic', center: lerpVec(a.center, b.center, p) as Vec2, angle: lerp(a.angle, b.angle, p), stops, ...mixes };
  }
  return p < 1 ? a : b;
}

function lerpPath(a0: PathValue, b0: PathValue, p: number): PathValue {
  // two shapes of different points: made alike first (plan J8)
  const [a, b] = matchPaths(a0, b0);
  if (a.v.length !== b.v.length) return p < 1 ? a0 : b0;
  const mix = (x?: Vec2[], y?: Vec2[]) => (x || y ? a.v.map((_, k) => lerpVec(x?.[k] ?? [0, 0], y?.[k] ?? [0, 0], p) as Vec2) : undefined);
  const out: PathValue = { v: a.v.map((v, k) => lerpVec(v, b.v[k], p) as Vec2), i: mix(a.i, b.i), o: mix(a.o, b.o), closed: a.closed };
  // the other contours, each with its pair when both have as many (plan I7); else the nearer end's
  if (a.contours?.length || b.contours?.length) out.contours = a.contours?.length === b.contours?.length ? a.contours!.map((c, k) => lerpPath(c, b.contours![k], p)) : (p < 0.5 ? a : b).contours;
  return out;
}

/** value between a and b at eased progress p (colours mixed in `space`); types that do not interpolate hold a until the next key */
export function interpolate(type: PropType, a: unknown, b: unknown, p: number, space: ColorSpace = 'srgb'): unknown {
  switch (type) {
    case 'number': return lerp(a as number, b as number, p);
    case 'vec2': return lerpVec(a as number[], b as number[], p);
    case 'color': return mixColor(a as string, b as string, p, space);
    case 'paint': return lerpPaint(a as Paint, b as Paint, p, space);
    case 'path': return lerpPath(a as PathValue, b as PathValue, p);
    default: return p < 1 ? a : b;
  }
}

/** index i of the segment [keys[i], keys[i + 1]) holding t; keys sorted by time */
function segment(keys: Keyframe[], t: number): number {
  let lo = 0, hi = keys.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (keys[mid].t <= t) lo = mid; else hi = mid;
  }
  return lo;
}

export function sampleKeyframes(type: PropType, keys: Keyframe[], t: number, tokens: Tokens): unknown {
  const first = keys[0], last = keys[keys.length - 1];
  if (t <= first.t || keys.length === 1) return resolveTokens(type, first.v, tokens);
  if (t >= last.t) return resolveTokens(type, last.v, tokens);
  const i = segment(keys, t), a = keys[i], b = keys[i + 1];
  const va = resolveTokens(type, a.v, tokens);
  const ease = easeFn(a.ease, tokens);
  if (ease === 'hold') return va;
  const vb = resolveTokens(type, b.v, tokens), p = ease((t - a.t) / (b.t - a.t));
  // a point on a curve through space (plan K8)
  if (type === 'vec2' && (a.bend?.out || b.bend?.in)) return spatialPoint(va as Vec2, vb as Vec2, a.bend?.out, b.bend?.in, p);
  return interpolate(type, va, vb, p, a.space);
}

/** the cubic curve from a to b with a's handle `out` and b's handle `in` (relative to each), at its own parameter u */
export function bendAt(a: Vec2, b: Vec2, out: Vec2 | undefined, inn: Vec2 | undefined, u: number): Vec2 {
  const c1: Vec2 = [a[0] + (out?.[0] ?? 0), a[1] + (out?.[1] ?? 0)], c2: Vec2 = [b[0] + (inn?.[0] ?? 0), b[1] + (inn?.[1] ?? 0)];
  const m = 1 - u, k0 = m * m * m, k1 = 3 * m * m * u, k2 = 3 * m * u * u, k3 = u * u * u;
  return [k0 * a[0] + k1 * c1[0] + k2 * c2[0] + k3 * b[0], k0 * a[1] + k1 * c1[1] + k2 * c2[1] + k3 * b[1]];
}

const ARC_STEPS = 48;
/**
 * The point a share p of the way along the curve from a to b (plan K8): measured by length, so the point moves at an
 * even speed along a bend and the ease alone sets its pace.
 */
export function spatialPoint(a: Vec2, b: Vec2, out: Vec2 | undefined, inn: Vec2 | undefined, p: number): Vec2 {
  if (p <= 0) return a;
  if (p >= 1) return b;
  const len: number[] = [0];
  let prev = a;
  for (let i = 1; i <= ARC_STEPS; i++) { const q = bendAt(a, b, out, inn, i / ARC_STEPS); len.push(len[i - 1] + Math.hypot(q[0] - prev[0], q[1] - prev[1])); prev = q; }
  const total = len[ARC_STEPS];
  if (total < 1e-9) return bendAt(a, b, out, inn, p);
  const want = p * total;
  let i = 1;
  while (i < ARC_STEPS && len[i] < want) i++;
  const f = (want - len[i - 1]) / Math.max(1e-12, len[i] - len[i - 1]);
  return bendAt(a, b, out, inn, (i - 1 + f) / ARC_STEPS);
}
