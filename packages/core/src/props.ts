// Property values: kind detection, token resolution, eases and keyframe
// interpolation. Keys starting with '$' are reserved: a static object value
// (a gradient, a path) never carries $k, $expr or $link.

import { mixColor } from './color.ts';
import { cubicBezier, lerp, linear, type EaseFn } from './math.ts';
import type { Paint, PathValue, PropType } from './registry.ts';
import type { ColorSpace, EaseSpec, ExprProp, Keyframe, KeyframedProp, LinkProp, ModifierSpec, Token, Vec2 } from './types.ts';

export type PropKind = 'static' | 'keyframes' | 'expression' | 'link';

const isPlainObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export function propKind(p: unknown): PropKind {
  if (isPlainObject(p)) {
    if ('$link' in p) return 'link';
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

const resolveColor = (v: unknown, tokens: Tokens) =>
  typeof v === 'string' && v.startsWith('@') ? (tokenValue(tokens, v) as string) : v;

/** replace inline colour tokens ('@ink') in colour and paint values */
export function resolveTokens(type: PropType, v: unknown, tokens: Tokens): unknown {
  if (type === 'color') return resolveColor(v, tokens);
  if (type === 'paint') {
    if (typeof v === 'string') return resolveColor(v, tokens);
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
  if (isPlainObject(a) && isPlainObject(b) && a.type === b.type && a.stops.length === b.stops.length) {
    const stops = a.stops.map(([o, c], i) => [lerp(o, b.stops[i][0], p), mixColor(c, b.stops[i][1], p, space)] as [number, string]);
    // the gradient keeps how it mixes its own stops
    const mixes = (p < 0.5 ? a.space : b.space) ? { space: (p < 0.5 ? a.space : b.space)! } : {};
    if (a.type === 'linear' && b.type === 'linear') return { type: 'linear', from: lerpVec(a.from, b.from, p) as Vec2, to: lerpVec(a.to, b.to, p) as Vec2, stops, ...mixes };
    if (a.type === 'radial' && b.type === 'radial') return { type: 'radial', center: lerpVec(a.center, b.center, p) as Vec2, radius: lerp(a.radius, b.radius, p), stops, ...mixes };
  }
  return p < 1 ? a : b;
}

function lerpPath(a: PathValue, b: PathValue, p: number): PathValue {
  if (a.v.length !== b.v.length) return p < 1 ? a : b;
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
  return interpolate(type, va, resolveTokens(type, b.v, tokens), ease((t - a.t) / (b.t - a.t)), a.space);
}
