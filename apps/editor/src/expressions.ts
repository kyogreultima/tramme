// Help for the expressions (plan L16): the words of an expression coloured, what can be typed where the cursor is
// (the layers, their properties, the names an expression sees), its errors said plainly, ready-made expressions, an
// expression turned into keys, and the properties a link may point to.

import { addressDef, EXPRESSION_NAMES, propPath, snap, TRANSFORM_SCHEMA, type Op, type Prop, type PropDef, type Registry, type TrammeDoc } from '@tramme/core';
import { editorEvaluator } from './evaluator.ts';

// ── colours ──────────────────────────────────────────────────
export type ExprTokenKind = 'keyword' | 'number' | 'string' | 'comment' | 'name' | 'math' | 'word' | 'punct' | 'space';
const KEYWORDS = new Set(['const', 'let', 'return', 'if', 'else', 'for', 'while', 'true', 'false', 'null', 'undefined', 'new', 'typeof', 'of', 'in']);
const KNOWN = new Set<string>(EXPRESSION_NAMES);
const TOKEN = /(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|('(?:[^'\\\n]|\\.)*'?|"(?:[^"\\\n]|\\.)*"?|`(?:[^`\\]|\\.)*`?)|(\d+(?:\.\d+)?(?:e[+-]?\d+)?|\.\d+)|([A-Za-z_$][\w$]*)|(\s+)|([^\s\w$'"`])/gy;

/** the expression cut into words, each with what it is (for the colours) */
export function exprTokens(src: string): { text: string; kind: ExprTokenKind }[] {
  const out: { text: string; kind: ExprTokenKind }[] = [];
  TOKEN.lastIndex = 0;
  let m: RegExpExecArray | null, prev = '';
  while (TOKEN.lastIndex < src.length && (m = TOKEN.exec(src))) {
    const [text, com, str, num, word, space] = m;
    const kind: ExprTokenKind = com ? 'comment' : str ? 'string' : num ? 'number' : space ? 'space'
      : word ? (prev === '.' ? (out.at(-2)?.text === 'Math' ? 'math' : 'word') : KEYWORDS.has(word) ? 'keyword' : KNOWN.has(word) ? 'name' : 'word') : 'punct';
    out.push({ text, kind });
    if (kind !== 'space') prev = text;
  }
  return out;
}

// ── completion ───────────────────────────────────────────────
export interface Completion { label: string; insert: string; kind: 'name' | 'math' | 'address' | 'keyword'; detail?: string }

const MATH_NAMES = Object.getOwnPropertyNames(Math).filter((k) => k !== 'random').sort();

/** the addresses another property can be read at or linked to: tokens of the type (links only), transforms, properties */
export function linkAddresses(doc: TrammeDoc, compId: string, registry: Registry, type?: PropDef['type'], tokens = true): string[] {
  const out: string[] = [];
  if (type && tokens) {
    const tokenType = type === 'paint' ? 'color' : type;
    for (const [n, tk] of Object.entries(doc.tokens ?? {})) if (tk.type === tokenType) out.push(`@${n}`);
  }
  const c = doc.compositions[compId];
  for (const [id, l] of Object.entries(c?.layers ?? {})) {
    for (const [n, d] of Object.entries(TRANSFORM_SCHEMA)) if (!type || d.type === type) out.push(`${id}.transform.${n}`);
    if (registry.hasNode(l.type)) for (const [n, d] of Object.entries(registry.node(l.type).props)) if (!type || d.type === type) out.push(`${id}.${n}`);
  }
  return out;
}

/**
 * What can be typed at `at`: inside the quotes of prop('…') the addresses of the composition, after « Math. » its
 * functions, elsewhere the names an expression sees. `from`..`at` is the part already typed, replaced by the choice.
 */
export function exprCompletions(src: string, at: number, addresses: string[]): { from: number; items: Completion[] } {
  const before = src.slice(0, at);
  const inProp = /\b(prop|track)\(\s*(['"])([^'"]*)$/.exec(before);
  if (inProp) {
    const typed = inProp[3], from = at - typed.length;
    return { from, items: addresses.filter((a) => !a.startsWith('@') && a.toLowerCase().includes(typed.toLowerCase())).slice(0, 40).map((a) => ({ label: a, insert: a, kind: 'address' })) };
  }
  const inToken = /\btoken\(\s*(['"])([^'"]*)$/.exec(before);
  if (inToken) {
    const typed = inToken[2], from = at - typed.length;
    return { from, items: addresses.filter((a) => a.startsWith('@') && a.slice(1).includes(typed)).map((a) => ({ label: a.slice(1), insert: a.slice(1), kind: 'address' })) };
  }
  const math = /\bMath\.([A-Za-z]*)$/.exec(before);
  if (math) return { from: at - math[1].length, items: MATH_NAMES.filter((k) => k.toLowerCase().startsWith(math[1].toLowerCase())).map((k) => ({ label: k, insert: k, kind: 'math' })) };
  const word = /(^|[^\w$.'"])([A-Za-z_$][\w$]*)$/.exec(before);
  if (!word) return { from: at, items: [] };
  const typed = word[2], low = typed.toLowerCase();
  const items: Completion[] = [
    ...EXPRESSION_NAMES.filter((n) => n.toLowerCase().startsWith(low) && n !== typed).map((n): Completion => ({ label: n, insert: n, kind: 'name' })),
    ...[...KEYWORDS].filter((k) => k.startsWith(low) && k !== typed && k.length > typed.length).map((k): Completion => ({ label: k, insert: k, kind: 'keyword' })),
  ];
  return { from: at - typed.length, items };
}

/** the nearest of `names` to a mistyped one, when close enough to be a slip */
export function nearestName(word: string, names: readonly string[] = EXPRESSION_NAMES): string | null {
  const dist = (a: string, b: string) => {
    const d = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let prev = d[0]; d[0] = i;
      for (let j = 1; j <= b.length; j++) { const tmp = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1].toLowerCase() === b[j - 1].toLowerCase() ? 0 : 1)); prev = tmp; }
    }
    return d[b.length];
  };
  let best: string | null = null, bestD = Infinity;
  for (const n of names) { const x = dist(word, n); if (x < bestD) { bestD = x; best = n; } }
  return best && bestD <= Math.max(1, Math.floor(word.length / 3)) ? best : null;
}

// ── errors said plainly ──────────────────────────────────────
export type ExprProblem =
  | { kind: 'unknown'; name: string; near: string | null }
  | { kind: 'random' } | { kind: 'syntax' } | { kind: 'cycle' } | { kind: 'undefinedRead'; what: string }
  | { kind: 'notFunction'; name: string } | { kind: 'shape'; value: string; why: string } | { kind: 'isolated' } | { kind: 'other'; message: string };

/** what went wrong in an expression, from the evaluator's message, for a sentence of the interface */
export function explainExpr(message: string): ExprProblem {
  let m: RegExpExecArray | null;
  if ((m = /(\w+) is not defined/.exec(message))) return { kind: 'unknown', name: m[1], near: nearestName(m[1]) };
  if (/Math\.random/.test(message)) return { kind: 'random' };
  if (/isolated/.test(message)) return { kind: 'isolated' };
  if (/cycle|circular|itself/i.test(message)) return { kind: 'cycle' };
  if ((m = /the expression returns (.*?): (.*)$/.exec(message))) return { kind: 'shape', value: m[1].slice(0, 60), why: m[2] };
  if ((m = /Cannot read propert(?:y|ies) of (undefined|null)(?: \(reading '([^']*)'\))?/.exec(message))) return { kind: 'undefinedRead', what: m[2] ?? '' };
  if ((m = /([\w.]+) is not a function/.exec(message))) return { kind: 'notFunction', name: m[1] };
  if (/invalid expression|Unexpected|missing|Unterminated|SyntaxError/.test(message)) return { kind: 'syntax' };
  return { kind: 'other', message: message.replace(/^[^:]*: expression : /, '') };
}

// ── ready-made expressions ───────────────────────────────────
type Kind = 'number' | 'vec2' | 'string';
export interface ExprPreset { id: string; src: Partial<Record<Kind, string>> }

/**
 * 25 expressions to start from. `$A` is another layer of the composition, `$SELF` the layer itself, `$AUDIO` a
 * sound of the composition: replaced when the expression is put in.
 */
export const EXPR_PRESETS: ExprPreset[] = [
  { id: 'wiggle', src: { number: 'value + (noise(t * 2) - 0.5) * 40', vec2: 'add(value, [(noise(t * 2) - 0.5) * 80, (noise(t * 2, 7) - 0.5) * 80])' } },
  { id: 'sine', src: { number: 'value + Math.sin(t * 2 * Math.PI) * 20', vec2: 'add(value, [0, Math.sin(t * 2 * Math.PI) * 40])' } },
  { id: 'pulse', src: { number: 'value * (1 + Math.sin(t * 4 * Math.PI) * 0.05)', vec2: 'mul(value, 1 + Math.sin(t * 4 * Math.PI) * 0.05)' } },
  { id: 'inertia', src: { number: 'value + Math.exp(-4 * t) * Math.sin(t * 18) * 30', vec2: 'mul(value, 1 + Math.exp(-4 * t) * Math.sin(t * 18) * 0.3)' } },
  { id: 'bounce', src: { number: 'value * (1 - Math.abs(Math.cos(t * 8)) * Math.exp(-3 * t))', vec2: 'add(value, [0, -Math.abs(Math.cos(t * 8)) * 200 * Math.exp(-3 * t)])' } },
  { id: 'counter', src: { number: 'Math.round(linear(t, 0, 2, 0, 100))', string: 'String(Math.round(linear(t, 0, 2, 0, 100)))' } },
  { id: 'thousands', src: { string: "String(Math.round(linear(t, 0, 2, 0, 12500))).replace(/\\B(?=(\\d{3})+(?!\\d))/g, ' ')" } },
  { id: 'percent', src: { string: "Math.round(linear(t, 0, 2, 0, 100)) + ' %'" } },
  { id: 'distance', src: { number: "Math.hypot(...sub(prop('$A.transform.position'), prop('$SELF.transform.position')))", string: "Math.round(Math.hypot(...sub(prop('$A.transform.position'), prop('$SELF.transform.position')))) + ' px'" } },
  { id: 'follow', src: { vec2: "prop('$A.transform.position')" } },
  { id: 'lookAt', src: { number: "const d = sub(prop('$A.transform.position'), prop('$SELF.transform.position'));\nreturn Math.atan2(d[1], d[0]) * 180 / Math.PI;" } },
  { id: 'typed', src: { string: 'value.slice(0, Math.floor(t * 20))' } },
  { id: 'typedCursor', src: { string: "value.slice(0, Math.floor(t * 20)) + (Math.floor(t * 2) % 2 ? '' : '|')" } },
  { id: 'clock', src: { string: "const s = Math.floor(t);\nreturn [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':');" } },
  { id: 'countdown', src: { string: 'String(Math.max(0, Math.ceil(10 - t)))', number: 'Math.max(0, Math.ceil(10 - t))' } },
  { id: 'timer', src: { string: "const cs = Math.floor(t * 100);\nreturn String(Math.floor(cs / 6000)).padStart(2, '0') + ':' + String(Math.floor(cs / 100) % 60).padStart(2, '0') + '.' + String(cs % 100).padStart(2, '0');" } },
  { id: 'blink', src: { number: 'Math.floor(t * 4) % 2 ? 0 : value' } },
  { id: 'jumps', src: { number: 'value + (random(Math.floor(t)) - 0.5) * 100', vec2: 'add(value, [(random(Math.floor(t)) - 0.5) * 200, (random(Math.floor(t) + 0.5) - 0.5) * 200])' } },
  { id: 'spin', src: { number: 'value + t * 90' } },
  { id: 'circle', src: { vec2: 'add(value, [Math.cos(t * 2) * 100, Math.sin(t * 2) * 100])' } },
  { id: 'eight', src: { vec2: 'add(value, [Math.sin(t * 2) * 150, Math.sin(t * 4) * 60])' } },
  { id: 'music', src: { number: "value * (1 + audio('$AUDIO').energy() * 0.5)", vec2: "mul(value, 1 + audio('$AUDIO').pulse(0.2) * 0.15)" } },
  { id: 'centre', src: { vec2: '[comp.width / 2, comp.height / 2]' } },
  { id: 'steps', src: { number: 'Math.round(value / 10) * 10', vec2: 'value.map((x) => Math.round(x / 10) * 10)' } },
  { id: 'inFrame', src: { vec2: '[clamp(value[0], 0, comp.width), clamp(value[1], 0, comp.height)]' } },
];

/** the ready-made expressions that suit a property of this type */
export const presetsFor = (type: PropDef['type']): ExprPreset[] => EXPR_PRESETS.filter((p) => p.src[presetKind(type)!] !== undefined);
const presetKind = (type: PropDef['type']): Kind | null => (type === 'number' ? 'number' : type === 'vec2' ? 'vec2' : type === 'string' || type === 'text' ? 'string' : null);

/** a ready-made expression written for a property: its placeholders replaced by layers of the composition */
export function presetSource(p: ExprPreset, type: PropDef['type'], doc: TrammeDoc, compId: string, layerId: string): string | null {
  const kind = presetKind(type);
  const src = kind && p.src[kind];
  if (!src) return null;
  const c = doc.compositions[compId], ids = c.order ?? Object.keys(c.layers);
  const other = ids.find((id) => id !== layerId) ?? layerId;
  const sound = ids.find((id) => c.layers[id]?.type === 'audio' || c.layers[id]?.type === 'video') ?? Object.keys(doc.assets ?? {}).find((a) => /audio/.test(String((doc.assets as Record<string, { type?: string }>)[a]?.type ?? ''))) ?? 'music';
  return src.replaceAll('$SELF', layerId).replaceAll('$A', other).replaceAll('$AUDIO', sound);
}

// ── an expression turned into keys ───────────────────────────
const near = (a: unknown, b: unknown): boolean => typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-4
  : Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((x, i) => near(x, b[i])) : JSON.stringify(a) === JSON.stringify(b);
const mix = (a: unknown, b: unknown, k: number): unknown => typeof a === 'number' && typeof b === 'number' ? a + (b - a) * k
  : Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x) => typeof x === 'number') ? a.map((x, i) => mix(x, b[i], k)) : null;

/**
 * The property's motion, as the expression (or the link) makes it, written as keys: sampled at each frame of the
 * layer's time, the keys a straight line between their neighbours already gives left out; a value that cannot be
 * mixed (a text, a colour) keeps its steps. Its modifiers are in the values, so they are not kept.
 */
export function bakeOps(doc: TrammeDoc, registry: Registry, compId: string, layerId: string, name: string): Op[] {
  const c = doc.compositions[compId], l = c?.layers[layerId];
  if (!l) return [];
  const ev = editorEvaluator(doc, registry), address = `${layerId}.${name}`;
  const t0 = Math.max(0, l.in ?? 0), t1 = Math.min(c.duration, l.out ?? c.duration), fps = c.fps;
  const samples: { t: number; v: unknown }[] = [];
  for (let f = Math.round(t0 * fps); f <= Math.round(t1 * fps); f++) {
    const t = snap(Math.min(f / fps, t1), fps);
    try { samples.push({ t, v: structuredClone(ev.value(address, t, compId)) }); } catch { return []; }
  }
  if (!samples.length) return [];
  const mixable = mix(samples[0].v, samples[0].v, 0) !== null;
  const keys = samples.filter((s, i) => {
    if (i === 0 || i === samples.length - 1) return true;
    const a = samples[i - 1], b = samples[i + 1];
    if (!mixable) return !near(s.v, a.v);
    return !near(mix(a.v, b.v, (s.t - a.t) / (b.t - a.t)), s.v);
  });
  const prop: Prop = keys.length === 1 ? keys[0].v as Prop : { $k: keys.map((k) => ({ t: k.t, v: k.v, ease: mixable ? 'linear' : 'hold' })) } as Prop;
  return [{ op: getOrAdd(doc, propPath(compId, layerId, name)), path: propPath(compId, layerId, name), value: prop }];
}
const getOrAdd = (doc: TrammeDoc, path: string): 'replace' | 'add' => {
  let cur: unknown = doc;
  for (const part of path.split('/').slice(1).map((p) => p.replace(/~1/g, '/').replace(/~0/g, '~'))) { if (cur === null || typeof cur !== 'object') return 'add'; cur = (cur as Record<string, unknown>)[part]; }
  return cur === undefined ? 'add' : 'replace';
};

/** the type of the property at an address, for a wire drawn to it */
export const addressType = (doc: TrammeDoc, registry: Registry, compId: string, address: string): PropDef['type'] | null =>
  addressDef(doc, registry, doc.compositions[compId], address)?.type ?? null;
