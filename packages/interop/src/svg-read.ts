// Reading SVG into layers (the inverse of the export): an SVG document becomes
// a tree of groups and shapes, its transforms applied to the points, its
// presentation inherited down the groups, its internal style sheet applied,
// its `use` and `symbol` copies resolved, its lengths in any unit and its
// viewBox mapped as preserveAspectRatio says. A filled path keeps its
// contours together, so a letter keeps its holes; an outline alone splits
// into one contour per shape, so each can draw itself. Arcs become cubic
// Béziers. What it cannot carry is left out and reported (plan J12).

import { applyMat, invertMat, matMul, parseColor, reversedPath, type Mat2D, type Paint, type PathValue } from '@tramme/core';

export interface SvgShape {
  /** one contour, its other contours (holes) under `contours`, in the SVG's root coordinates */
  path: PathValue;
  /** a colour, a gradient in root coordinates (plan J12.2), or null for none */
  fill: Paint;
  stroke: Paint;
  /** the stroke's width in root coordinates (the transforms' scale applied); null without a stroke */
  strokeWidth: number | null;
  lineCap?: 'butt' | 'round' | 'square';
  lineJoin?: 'miter' | 'round' | 'bevel';
  /** dashes: the first dash and gap of stroke-dasharray, and its offset */
  dash?: { length: number; gap: number; offset: number };
  /** the shape's own opacity (its group's goes on the group) */
  opacity?: number;
  /** the element's id, when it carries one */
  id?: string;
  /** its name: an editor's label (Inkscape, Illustrator) or its id */
  name?: string;
}

/** a text element (plan J12.3): its words, its anchor point on the baseline in root coordinates */
export interface SvgText {
  text: string;
  at: [number, number];
  /** degrees, and the type's size in root px (the transforms' scale applied) */
  rotation: number;
  size: number;
  family?: string;
  weight: number;
  italic: boolean;
  /** letter spacing, in em */
  tracking: number;
  fill: Paint;
  align: 'left' | 'center' | 'right';
  opacity?: number;
  name?: string;
}

/** an image element whose picture the file holds (a data URL) */
export interface SvgImage {
  href: string;
  center: [number, number];
  size: [number, number];
  rotation: number;
  fit: 'contain' | 'fill' | 'cover';
  opacity?: number;
  name?: string;
}

/** what cuts an item or changes how it shows, in the project's terms */
export interface SvgExtras {
  /** its clipPath: the outline that cuts it, in root coordinates */
  clip?: PathValue;
  /** its mask's shapes, in order: each shows what it covers (add) or hides it (subtract), at its opacity */
  masks?: { path: PathValue; mode: 'add' | 'subtract'; opacity: number }[];
  /** its filter as the project's effects: a blur, a drop shadow */
  effects?: { type: 'fx.blur' | 'fx.shadow'; props: Record<string, unknown> }[];
}

/** a group of the drawing, or one of its shapes, texts or images */
export type SvgItem = SvgExtras & (
  | { kind: 'group'; name?: string; opacity: number; children: SvgItem[] }
  | { kind: 'shape'; shape: SvgShape }
  | { kind: 'text'; text: SvgText }
  | { kind: 'image'; image: SvgImage });

export interface SvgRead {
  /** every shape, in drawing order (the tree's leaves) */
  shapes: SvgShape[];
  /** the drawing as its groups hold it */
  tree: SvgItem[];
  /** the size the width/height or the viewBox gives, in px (1 = 1) */
  width: number;
  height: number;
  warnings: string[];
}

type Mat = Mat2D; // a b c d e f: x' = a x + c y + e

const IDENTITY: Mat = [1, 0, 0, 1, 0, 0];

const apply = (m: Mat, p: [number, number]): [number, number] => applyMat(m, p);

function applyVec(m: Mat, v: [number, number]): [number, number] {
  return [m[0] * v[0] + m[2] * v[1], m[1] * v[0] + m[3] * v[1]];
}

/** a transform attribute as one matrix, the functions applied right to left as SVG reads them */
function parseTransform(s: string): Mat {
  let m: Mat = IDENTITY;
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g;
  for (const [, name, raw] of s.matchAll(re)) {
    const v = raw.split(/[\s,]+/).filter(Boolean).map(Number);
    let f: Mat = IDENTITY;
    if (name === 'matrix' && v.length >= 6) f = [v[0], v[1], v[2], v[3], v[4], v[5]];
    else if (name === 'translate') f = [1, 0, 0, 1, v[0] || 0, v[1] || 0];
    else if (name === 'scale') f = [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0];
    else if (name === 'rotate') {
      const a = ((v[0] || 0) * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
      f = [cos, sin, -sin, cos, 0, 0];
      if (v.length >= 3) f = matMul(matMul([1, 0, 0, 1, v[1], v[2]], f), [1, 0, 0, 1, -v[1], -v[2]]);
    } else if (name === 'skewX') f = [1, 0, Math.tan(((v[0] || 0) * Math.PI) / 180), 1, 0, 0];
    else if (name === 'skewY') f = [1, Math.tan(((v[0] || 0) * Math.PI) / 180), 0, 1, 0, 0];
    m = matMul(m, f); // the list reads left to right, the rightmost applies first (it was the other way round before plan J12.2)
  }
  return m;
}

const r3 = (x: number) => (Math.round(x * 1000) / 1000) + 0; // + 0 turns a minus zero back

/**
 * An SVG path's d attribute into contours: M m Z z L l H h V v C c S s Q q T t
 * A a, with the commands' implicit repetition, arcs as cubic Béziers (the
 * SVG specification's endpoint to centre, split under 90°), one PathValue
 * per contour, tangents relative to their vertex.
 */
export function parsePathData(d: string): PathValue[] {
  const tokens = d.match(/[MmZzLlHhVvCcSsQqTtAa]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) ?? [];
  const out: PathValue[] = [];
  let cur: PathValue | null = null;
  let cx = 0, cy = 0; // the current point
  let sx = 0, sy = 0; // the contour's start (Z returns there)
  let lastC: [number, number] | null = null, lastQ: [number, number] | null = null; // the last cubic/quad control, for S and T
  let cmd = '';
  let i = 0;
  const num = () => Number(tokens[i++]);
  // an arc's flag is one digit, often written against what follows (a1 1 0 012 2): the rest of the token stays for the next read
  const flag = () => {
    const t = tokens[i] ?? '';
    if (t.length <= 1 || !/^[01]/.test(t)) { i++; return Number(t); }
    tokens[i] = t.slice(1);
    return Number(t[0]);
  };
  const rel = (v: number, base: number) => (cmd === cmd.toLowerCase() ? base + v : v);
  const startContour = (x: number, y: number) => {
    cur = { v: [[r3(x), r3(y)]], closed: false };
    out.push(cur);
    sx = x; sy = y;
    cx = x; cy = y;
  };
  const point = (x: number, y: number, o?: [number, number], tin?: [number, number]) => {
    if (!cur) startContour(cx, cy);
    cx = x; cy = y;
    cur!.v.push([r3(x), r3(y)]);
    const n = cur!.v.length;
    // the out tangent belongs to the vertex the curve leaves (n - 2), the in tangent to the one it reaches (n - 1);
    // a zero tangent is left out, so a curve with one flat side keeps the arrays short
    if (o && (o[0] || o[1])) { const os = (cur!.o ??= []); while (os.length < n - 2) os.push([0, 0]); os[n - 2] = [r3(o[0]), r3(o[1])]; }
    if (tin && (tin[0] || tin[1])) { const ins = (cur!.i ??= []); while (ins.length < n - 1) ins.push([0, 0]); ins.push([r3(tin[0]), r3(tin[1])]); }
  };
  while (i < tokens.length) {
    const t = tokens[i];
    const letter = /[A-Za-z]/.test(t);
    if (letter) { cmd = t; i++; }
    const upper = cmd.toUpperCase(), isRel = cmd !== upper;
    if (upper === 'M') {
      const x = rel(num(), cx), y = rel(num(), cy);
      if (cur) { cur = null; lastC = lastQ = null; }
      startContour(x, y);
      cmd = isRel ? 'l' : 'L'; // a move's following pairs are lines
    } else if (upper === 'L') {
      const x = rel(num(), cx), y = rel(num(), cy);
      lastC = lastQ = null;
      point(x, y);
    } else if (upper === 'H') {
      const x = rel(num(), cx);
      lastC = lastQ = null;
      point(x, cy);
    } else if (upper === 'V') {
      const y = rel(num(), cy);
      lastC = lastQ = null;
      point(cx, y);
    } else if (upper === 'C') {
      const c1: [number, number] = [rel(num(), cx), rel(num(), cy)];
      const c2: [number, number] = [rel(num(), cx), rel(num(), cy)];
      const x = rel(num(), cx), y = rel(num(), cy);
      if (!cur) startContour(cx, cy);
      point(x, y, [c1[0] - cx, c1[1] - cy], [c2[0] - x, c2[1] - y]);
      lastC = c2; lastQ = null;
    } else if (upper === 'S') {
      const c1: [number, number] = lastC ? [2 * cx - lastC[0], 2 * cy - lastC[1]] : [cx, cy];
      const c2: [number, number] = [rel(num(), cx), rel(num(), cy)];
      const x = rel(num(), cx), y = rel(num(), cy);
      if (!cur) startContour(cx, cy);
      point(x, y, [c1[0] - cx, c1[1] - cy], [c2[0] - x, c2[1] - y]);
      lastC = c2; lastQ = null;
    } else if (upper === 'Q') {
      const q: [number, number] = [rel(num(), cx), rel(num(), cy)];
      const x = rel(num(), cx), y = rel(num(), cy);
      if (!cur) startContour(cx, cy);
      // the quadratic elevated to a cubic
      const c1: [number, number] = [cx + (2 / 3) * (q[0] - cx), cy + (2 / 3) * (q[1] - cy)];
      const c2: [number, number] = [x + (2 / 3) * (q[0] - x), y + (2 / 3) * (q[1] - y)];
      point(x, y, [c1[0] - cx, c1[1] - cy], [c2[0] - x, c2[1] - y]);
      lastQ = q; lastC = null;
    } else if (upper === 'T') {
      const q: [number, number] = lastQ ? [2 * cx - lastQ[0], 2 * cy - lastQ[1]] : [cx, cy];
      const x = rel(num(), cx), y = rel(num(), cy);
      if (!cur) startContour(cx, cy);
      const c1: [number, number] = [cx + (2 / 3) * (q[0] - cx), cy + (2 / 3) * (q[1] - cy)];
      const c2: [number, number] = [x + (2 / 3) * (q[0] - x), y + (2 / 3) * (q[1] - y)];
      point(x, y, [c1[0] - cx, c1[1] - cy], [c2[0] - x, c2[1] - y]);
      lastQ = q; lastC = null;
    } else if (upper === 'A') {
      const rx0 = num(), ry0 = num(), rot = num(), large = flag(), sweep = flag();
      const x = rel(num(), cx), y = rel(num(), cy);
      arcToCubics(cx, cy, rx0, ry0, rot, large === 1, sweep === 1, x, y).forEach((cu) => {
        if (!cur) startContour(cx, cy);
        point(cu[3][0], cu[3][1], [cu[1][0] - cu[0][0], cu[1][1] - cu[0][1]], [cu[2][0] - cu[3][0], cu[2][1] - cu[3][1]]);
      });
      lastC = lastQ = null;
    } else if (upper === 'Z') {
      // a number after Z repeats nothing (the path is malformed there): skipped, never read again
      if (!letter) { i++; continue; }
      const c = cur as PathValue | null;
      if (c) { c.closed = true; cur = null; }
      cx = sx; cy = sy;
      lastC = lastQ = null;
    } else {
      // a bare number after M/L/etc.: the command repeats (M becomes L, done above)
      i++;
    }
  }
  return out.filter((p) => p.v.length >= 2);
}

/** an elliptical arc as cubics, its ends (x1,y1) → (x2,y2), by the SVG specification's appendix */
function arcToCubics(x1: number, y1: number, rx0: number, ry0: number, rotDeg: number, large: boolean, sweep: boolean, x2: number, y2: number): [[number, number], [number, number], [number, number], [number, number]][] {
  if (x1 === x2 && y1 === y2) return [];
  let rx = Math.abs(rx0), ry = Math.abs(ry0);
  if (!rx || !ry) return [[[x1, y1], [x1, y1], [x2, y2], [x2, y2]]];
  const phi = (rotDeg * Math.PI) / 180, cos = Math.cos(phi), sin = Math.sin(phi);
  const dx2 = (x1 - x2) / 2, dy2 = (y1 - y2) / 2;
  const x1p = cos * dx2 + sin * dy2, y1p = -sin * dx2 + cos * dy2;
  const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lam > 1) { const s = Math.sqrt(lam); rx *= s; ry *= s; }
  const sign = large !== sweep ? 1 : -1;
  const denom = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  const co = Math.max(0, (rx * rx * ry * ry - denom) / denom);
  const cpx = (sign * Math.sqrt(co) * rx * y1p) / ry, cpy = (-sign * Math.sqrt(co) * ry * x1p) / rx;
  const cx = cos * cpx - sin * cpy + (x1 + x2) / 2, cy = sin * cpx + cos * cpy + (y1 + y2) / 2;
  const ang = (ux: number, uy: number, vx: number, vy: number) => {
    const dot = ux * vx + uy * vy, len = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    let a = Math.acos(Math.min(1, Math.max(-1, dot / (len || 1))));
    if (ux * vy - uy * vx < 0) a = -a;
    return a;
  };
  const th1 = ang(1, 0, (x1p - cpx) / rx, (y1p - cpy) / ry);
  let dth = ang((x1p - cpx) / rx, (y1p - cpy) / ry, (-x1p - cpx) / rx, (-y1p - cpy) / ry);
  if (!sweep && dth > 0) dth -= 2 * Math.PI;
  if (sweep && dth < 0) dth += 2 * Math.PI;
  const n = Math.ceil(Math.abs(dth) / (Math.PI / 2));
  const delta = dth / n;
  const k = (4 / 3) * Math.tan(delta / 4);
  const out: [[number, number], [number, number], [number, number], [number, number]][] = [];
  let t = th1;
  const at = (a: number): [number, number] => [cos * rx * Math.cos(a) - sin * ry * Math.sin(a) + cx, sin * rx * Math.cos(a) + cos * ry * Math.sin(a) + cy];
  const der = (a: number): [number, number] => [-cos * rx * Math.sin(a) - sin * ry * Math.cos(a), -sin * rx * Math.sin(a) + cos * ry * Math.cos(a)];
  let p0 = at(t);
  for (let s = 0; s < n; s++) {
    const t2 = t + delta, p3 = at(t2), d1 = der(t), d2 = der(t2);
    out.push([p0, [p0[0] + k * d1[0], p0[1] + k * d1[1]], [p3[0] - k * d2[0], p3[1] - k * d2[1]], p3]);
    t = t2; p0 = p3;
  }
  return out;
}


// ── a small XML tree ────────────────────────────────────────────────────────

interface El { tag: string; attrs: Record<string, string>; kids: (El | string)[]; parent?: El }

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
const decode = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e: string) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENTITIES[e.toLowerCase()] ?? all));

function attrsOf(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) out[m[1].toLowerCase()] = decode(m[2] ?? m[3] ?? '');
  return out;
}

/** the document as elements (tags and attribute names in lower case, an svg: prefix dropped), text kept for style sheets and text */
function parseXml(text: string): El {
  const root: El = { tag: '#doc', attrs: {}, kids: [] };
  let at = root;
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE(?:[^>[]|\[[\s\S]*?\])*>|<(\/?)([a-zA-Z_][\w:.-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/gi;
  for (const m of text.matchAll(re)) {
    if (m[1] !== undefined) { at.kids.push(m[1]); continue; }
    if (m[6] !== undefined) { at.kids.push(decode(m[6])); continue; }
    if (!m[3]) continue; // a comment, an instruction, a doctype
    const tag = m[3].toLowerCase().replace(/^svg:/, '');
    if (m[2]) { // a close: back to the matching open, a stray close dropped
      let up: El | undefined = at;
      while (up && up.tag !== tag) up = up.parent;
      if (up?.parent) at = up.parent;
      continue;
    }
    const el: El = { tag, attrs: attrsOf(m[4]), kids: [], parent: at };
    at.kids.push(el);
    if (!m[5]) at = el;
  }
  return root;
}

const elements = (el: El): El[] => el.kids.filter((k): k is El => typeof k !== 'string');
const textOf = (el: El): string => el.kids.map((k) => (typeof k === 'string' ? k : textOf(k))).join('');
function* everyElement(el: El): Generator<El> { for (const k of elements(el)) { yield k; yield* everyElement(k); } }

// ── the internal style sheet ────────────────────────────────────────────────

/** one compound selector: a tag, an id, classes */
interface Compound { tag?: string; id?: string; classes: string[] }
interface Rule { chain: Compound[]; specificity: number; order: number; decls: Record<string, string> }

/** the rules of the <style> elements: simple selectors (tag, .class, #id, their compounds, descendants); at-rules and pseudo-classes left out */
function parseCss(css: string, say: (w: string) => void): Rule[] {
  const rules: Rule[] = [];
  let src = css.replace(/\/\*[\s\S]*?\*\//g, '');
  // at-rules: a statement (@import …;) or a block, nested braces counted
  for (let i = src.indexOf('@'); i >= 0; i = src.indexOf('@')) {
    const semi = src.indexOf(';', i), open = src.indexOf('{', i);
    if (open < 0 || (semi >= 0 && semi < open)) { src = src.slice(0, i) + src.slice(semi < 0 ? src.length : semi + 1); continue; }
    let depth = 0, j = open;
    for (; j < src.length; j++) { if (src[j] === '{') depth++; else if (src[j] === '}' && --depth === 0) break; }
    say('style sheet at-rules (@media, @font-face…) left out');
    src = src.slice(0, i) + src.slice(j + 1);
  }
  let order = 0;
  for (const m of src.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const decls = declarations(m[2]);
    for (const raw of m[1].split(',')) {
      const parts = raw.trim().replace(/\s*>\s*/g, ' ').split(/\s+/).filter(Boolean);
      const chain: Compound[] = [];
      let ok = parts.length > 0;
      for (const p of parts) {
        const c = p.match(/^([a-zA-Z*][\w-]*)?((?:[.#][\w-]+)*)$/);
        if (!c) { ok = false; break; }
        const tag = c[1] && c[1] !== '*' ? c[1].toLowerCase() : undefined;
        const bits = c[2].match(/[.#][\w-]+/g) ?? [];
        chain.push({ tag, id: bits.find((b) => b[0] === '#')?.slice(1), classes: bits.filter((b) => b[0] === '.').map((b) => b.slice(1)) });
      }
      if (!ok) { say(`the style selector "${raw.trim().slice(0, 30)}" left out`); continue; }
      const specificity = chain.reduce((s, c) => s + (c.id ? 10000 : 0) + c.classes.length * 100 + (c.tag ? 1 : 0), 0);
      rules.push({ chain, specificity, order: order++, decls });
    }
  }
  return rules.sort((a, b) => a.specificity - b.specificity || a.order - b.order);
}

function declarations(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const d of s.split(';')) {
    const at = d.indexOf(':');
    if (at < 0) continue;
    const k = d.slice(0, at).trim().toLowerCase(), v = d.slice(at + 1).replace(/!important/i, '').trim();
    if (k && v) out[k] = v;
  }
  return out;
}

const fits = (el: El, c: Compound) => (!c.tag || el.tag === c.tag) && (!c.id || el.attrs.id === c.id) && c.classes.every((k) => (el.attrs.class ?? '').split(/\s+/).includes(k));
function matches(el: El, chain: Compound[]): boolean {
  if (!fits(el, chain[chain.length - 1])) return false;
  let up = el.parent, k = chain.length - 2;
  for (; k >= 0 && up; up = up.parent) if (fits(up, chain[k])) k--;
  return k < 0;
}

// ── presentation ────────────────────────────────────────────────────────────

/** the properties a child takes from its parent */
const INHERITED = ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'stroke-dashoffset', 'fill-opacity', 'stroke-opacity', 'fill-rule', 'clip-rule', 'color', 'visibility', 'font-family', 'font-size', 'font-weight', 'font-style', 'text-anchor', 'letter-spacing'];
/** the properties an attribute can set (the others are the element's geometry) */
const PRESENTATION = new Set([...INHERITED, 'opacity', 'display', 'clip-path', 'mask', 'filter', 'stop-color', 'stop-opacity']);
type Style = Record<string, string>;

/** an element's style: its parent's inherited properties, then its presentation attributes, the sheet's rules (by specificity) and its inline style */
function styleOf(el: El, parent: Style, rules: Rule[]): Style {
  const own: Style = {};
  for (const [k, v] of Object.entries(el.attrs)) if (PRESENTATION.has(k)) own[k] = v.trim();
  for (const r of rules) if (matches(el, r.chain)) Object.assign(own, r.decls);
  if (el.attrs.style) Object.assign(own, declarations(el.attrs.style));
  const out: Style = {};
  for (const k of INHERITED) if (parent[k] !== undefined) out[k] = parent[k];
  for (const [k, v] of Object.entries(own)) {
    if (v === 'inherit') { if (parent[k] !== undefined) out[k] = parent[k]; } else out[k] = v;
  }
  return out;
}

/** a name for a layer: an editor's label, else the id */
const nameOf = (el: El): string | undefined => el.attrs['inkscape:label'] || el.attrs['data-name'] || el.attrs.id || undefined;

// ── lengths and viewports ───────────────────────────────────────────────────

const UNITS: Record<string, number> = { '': 1, px: 1, pt: 4 / 3, pc: 16, mm: 96 / 25.4, cm: 96 / 2.54, in: 96, q: 96 / 101.6 };
/** a length in px: its unit, a % of `ref`, an em of `font` px */
function len(s: string | undefined, dflt: number, ref = 100, font = 16): number {
  const m = String(s ?? '').match(/^\s*([-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?)\s*([a-zA-Z%]*)\s*$/);
  if (!m) return dflt;
  const v = Number(m[1]), u = m[2].toLowerCase();
  if (u === '%') return (v * ref) / 100;
  if (u === 'em') return v * font;
  if (u === 'ex') return (v * font) / 2;
  return UNITS[u] !== undefined ? v * UNITS[u] : dflt;
}

const viewBoxOf = (s: string | undefined): number[] | null => {
  const v = (s ?? '').trim().split(/[\s,]+/).map(Number);
  return v.length === 4 && v.every(Number.isFinite) && v[2] > 0 && v[3] > 0 ? v : null;
};

/** a viewBox into a viewport of w × h, as preserveAspectRatio says (uniform and centred by default) */
function viewMat(vb: number[] | null, w: number, h: number, par: string | undefined): Mat {
  if (!vb) return IDENTITY;
  const [align = 'xMidYMid', mode = 'meet'] = (par ?? '').replace(/^\s*defer\s+/, '').trim().split(/\s+/).filter(Boolean);
  if (align === 'none') return [w / vb[2], 0, 0, h / vb[3], (-vb[0] * w) / vb[2], (-vb[1] * h) / vb[3]];
  const s = mode === 'slice' ? Math.max(w / vb[2], h / vb[3]) : Math.min(w / vb[2], h / vb[3]);
  const room = (a: string, free: number) => (a === 'Min' ? 0 : a === 'Max' ? free : free / 2);
  return [s, 0, 0, s, room(align.slice(1, 4), w - vb[2] * s) - vb[0] * s, room(align.slice(5, 8), h - vb[3] * s) - vb[1] * s];
}

// ── reading ─────────────────────────────────────────────────────────────────

/** elements whose content is not drawn where they stand (referenced, or not drawing) */
const NOT_DRAWN = new Set(['defs', 'symbol', 'clippath', 'mask', 'pattern', 'marker', 'style', 'script', 'title', 'desc', 'metadata', 'lineargradient', 'radialgradient', 'filter', 'sodipodi:namedview', 'inkscape:perspective']);
const SHAPES = new Set(['path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon']);
const GROUPS = new Set(['g', 'a', 'switch']);

interface Place { m: Mat; style: Style; vw: number; vh: number; uses: El[] }

/** an SVG document into a tree of groups and shapes, its transforms applied to the points */
export function readSvg(text: string): SvgRead {
  const warnings: string[] = [];
  const say = (w: string) => { if (!warnings.includes(w)) warnings.push(w); };
  const doc = parseXml(text);
  const svg = [...everyElement(doc)].find((e) => e.tag === 'svg') ?? { tag: 'svg', attrs: {}, kids: [] };
  const byId = new Map<string, El>();
  for (const e of everyElement(doc)) if (e.attrs.id && !byId.has(e.attrs.id)) byId.set(e.attrs.id, e);
  const rules = parseCss([...everyElement(doc)].filter((e) => e.tag === 'style').map(textOf).join('\n'), say);

  // the root's size: its width and height, else its viewBox's (a size in % says nothing of the drawing's)
  const sized = (s: string | undefined) => (s && !s.trim().endsWith('%') ? len(s, NaN) : NaN);
  let width = sized(svg.attrs.width), height = sized(svg.attrs.height);
  const vb = viewBoxOf(svg.attrs.viewbox);
  if (vb) {
    if (!Number.isFinite(width) && !Number.isFinite(height)) { width = vb[2]; height = vb[3]; }
    else if (!Number.isFinite(width)) width = (height * vb[2]) / vb[3];
    else if (!Number.isFinite(height)) height = (width * vb[3]) / vb[2];
  } else {
    width = Number.isFinite(width) ? width : 100;
    height = Number.isFinite(height) ? height : 100;
  }
  const rootStyle = styleOf(svg, {}, rules);
  const root: Place = { m: viewMat(vb, width, height, svg.attrs.preserveaspectratio), style: rootStyle, vw: vb ? vb[2] : width, vh: vb ? vb[3] : height, uses: [] };

  const kidsOf = (el: El, at: Place): SvgItem[] => {
    const out: SvgItem[] = [];
    for (const k of elements(el)) {
      out.push(...one(k, at));
      if (el.tag === 'switch' && out.length) break; // a switch draws its first child that it can
    }
    return out;
  };
  const group = (el: El, opacity: number, children: SvgItem[]): SvgItem[] =>
    children.length ? [{ kind: 'group', name: nameOf(el), opacity, children }] : [];

  /** an element and what cuts it or changes how it shows: its clip, its mask, its filter */
  function one(el: El, at: Place): SvgItem[] {
    const items = bare(el, at);
    if (!items.length) return items;
    const style = styleOf(el, at.style, rules);
    const m = el.attrs.transform ? matMul(at.m, parseTransform(el.attrs.transform)) : at.m;
    return dress(style, m, at, items);
  }

  function bare(el: El, at: Place): SvgItem[] {
    if (NOT_DRAWN.has(el.tag)) return [];
    const style = styleOf(el, at.style, rules);
    if (style.display === 'none') return [];
    const m = el.attrs.transform ? matMul(at.m, parseTransform(el.attrs.transform)) : at.m;
    const opacity = frac(style.opacity);
    const font = len(style['font-size'], 16);
    const x = len(el.attrs.x, 0, at.vw, font), y = len(el.attrs.y, 0, at.vh, font);
    if (GROUPS.has(el.tag)) return group(el, opacity, kidsOf(el, { ...at, m, style }));
    if (el.tag === 'svg') { // a nested viewport
      const w = len(el.attrs.width, at.vw, at.vw, font), h = len(el.attrs.height, at.vh, at.vh, font), box = viewBoxOf(el.attrs.viewbox);
      const inner = matMul(matMul(m, [1, 0, 0, 1, x, y]), viewMat(box, w, h, el.attrs.preserveaspectratio));
      return viewport(group(el, opacity, kidsOf(el, { ...at, m: inner, style, vw: box ? box[2] : w, vh: box ? box[3] : h })), matMul(m, [1, 0, 0, 1, x, y]), w, h);
    }
    if (el.tag === 'use') {
      const ref = byId.get((el.attrs.href ?? el.attrs['xlink:href'] ?? '').replace(/^#/, ''));
      if (!ref) { say('a use of an element the file does not hold: left out'); return []; }
      if (at.uses.includes(ref) || at.uses.length > 32) { say('a use that refers to itself: left out'); return []; }
      const placed = matMul(m, [1, 0, 0, 1, x, y]);
      const uses = [...at.uses, ref];
      if (ref.tag === 'symbol') {
        const w = len(el.attrs.width, at.vw, at.vw, font), h = len(el.attrs.height, at.vh, at.vh, font), box = viewBoxOf(ref.attrs.viewbox);
        const inner = matMul(placed, viewMat(box, w, h, ref.attrs.preserveaspectratio));
        const symStyle = styleOf(ref, style, rules);
        return group(el.attrs.id || el.attrs['inkscape:label'] || el.attrs['data-name'] ? el : ref, opacity * frac(symStyle.opacity), kidsOf(ref, { m: inner, style: symStyle, vw: box ? box[2] : w, vh: box ? box[3] : h, uses }));
      }
      const items = one(ref, { ...at, m: placed, style, uses });
      return opacity < 1 || nameOf(el) ? group(el, opacity, items) : items;
    }
    if (style.visibility === 'hidden' || style.visibility === 'collapse') return [];
    if (el.tag === 'text') return textOfEl(el, { ...at, m, style }, opacity, font, x, y);
    if (el.tag === 'image') return imageOf(el, m, opacity, font, at, x, y);
    if (!SHAPES.has(el.tag)) {
      if (el.tag === 'foreignobject') say('foreignObject elements left out');
      return [];
    }
    return shapesOf(el, { ...at, m, style }, opacity, font);
  }

  /** a text element as one text layer: its lines (a tspan placed anew starts one), its type, its anchor */
  function textOfEl(el: El, at: Place, opacity: number, font: number, x: number, y: number): SvgItem[] {
    const { m, style } = at;
    const lines: string[] = [''];
    const walkText = (e: El) => {
      for (const k of e.kids) {
        if (typeof k === 'string') { lines[lines.length - 1] += k; continue; }
        if (k.tag === 'textpath') say('text on a path drawn on a straight line');
        if (k.tag === 'tspan' || k.tag === 'textpath' || k.tag === 'a') {
          // a tspan placed on a line of its own (a y, or a dy) after words starts a new line
          if ((k.attrs.y !== undefined || (k.attrs.dy !== undefined && len(k.attrs.dy, 0) !== 0)) && lines[lines.length - 1].trim()) lines.push('');
          walkText(k);
        }
      }
    };
    walkText(el);
    const text = lines.map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
    if (!text) return [];
    const scale = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
    const color = style.color ?? '#000000';
    const rawFill = style.fill ?? '#000000';
    const w = (style['font-weight'] ?? 'normal').trim();
    const weight = w === 'bold' || w === 'bolder' ? 700 : w === 'lighter' ? 300 : Number.parseFloat(w) || 400;
    const anchor = style['text-anchor'];
    const family = style['font-family']?.split(',')[0].trim().replace(/^['"]|['"]$/g, '');
    const firstX = len(el.attrs.x?.trim().split(/[\s,]+/)[0], x, at.vw, font), firstY = len(el.attrs.y?.trim().split(/[\s,]+/)[0], y, at.vh, font);
    const t: SvgText = {
      text, at: apply(m, [firstX, firstY]).map(r3) as [number, number],
      rotation: r3((Math.atan2(m[1], m[0]) * 180) / Math.PI), size: r3(font * scale),
      weight, italic: /italic|oblique/.test(style['font-style'] ?? ''), tracking: r3(len(style['letter-spacing'], 0, 100, font) / font),
      fill: rawFill.trim() === 'currentColor' ? cssColor(color) : paintOf(rawFill, frac(style['fill-opacity']), 'fill', say),
      align: anchor === 'middle' ? 'center' : anchor === 'end' ? 'right' : 'left',
    };
    if (family) t.family = family;
    if (opacity < 1) t.opacity = opacity;
    const name = nameOf(el);
    if (name) t.name = name;
    return [{ kind: 'text', text: t }];
  }

  /** an image element whose picture is in the file (a data URL), framed as its preserveAspectRatio says */
  function imageOf(el: El, m: Mat, opacity: number, font: number, at: Place, x: number, y: number): SvgItem[] {
    const href = (el.attrs.href ?? el.attrs['xlink:href'] ?? '').trim();
    if (!/^data:image\//i.test(href)) { say('an image linked outside the file left out'); return []; }
    const w = len(el.attrs.width, 0, at.vw, font), h = len(el.attrs.height, 0, at.vh, font);
    if (!(w > 0 && h > 0)) { say('an image without its width and height left out'); return []; }
    const par = el.attrs.preserveaspectratio ?? '';
    const img: SvgImage = {
      href, center: apply(m, [x + w / 2, y + h / 2]).map(r3) as [number, number],
      size: [r3(w * Math.hypot(m[0], m[1])), r3(h * Math.hypot(m[2], m[3]))],
      rotation: r3((Math.atan2(m[1], m[0]) * 180) / Math.PI),
      fit: /^\s*none/.test(par) ? 'fill' : /slice/.test(par) ? 'cover' : 'contain',
    };
    if (opacity < 1) img.opacity = opacity;
    const name = nameOf(el);
    if (name) img.name = name;
    return [{ kind: 'image', image: img }];
  }

  /** the root box of items: their shapes' points (an objectBoundingBox clip's or mask's frame) */
  const boxOf = (items: SvgItem[]): number[] => {
    const pts: [number, number][] = [];
    const add = (list: SvgItem[]) => {
      for (const it of list) {
        if (it.kind === 'shape') for (const c of [it.shape.path, ...(it.shape.path.contours ?? [])]) pts.push(...samples(c));
        else if (it.kind === 'group') add(it.children);
        else if (it.kind === 'image') pts.push([it.image.center[0] - it.image.size[0] / 2, it.image.center[1] - it.image.size[1] / 2], [it.image.center[0] + it.image.size[0] / 2, it.image.center[1] + it.image.size[1] / 2]);
        else pts.push(it.text.at);
      }
    };
    add(items);
    if (!pts.length) return [0, 0, 0, 0];
    const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
  };
  const refOf = (v: string | undefined, tag: string): El | undefined => {
    const id = (v ?? '').match(/url\(\s*['"]?#([^)'"]+)['"]?\s*\)/)?.[1];
    const el = id ? byId.get(id) : undefined;
    return el?.tag === tag ? el : undefined;
  };
  /** the shapes a clipPath or a mask holds, in root coordinates: its own transform, a box's frame when its units say so */
  const contentOf = (holder: El, m: Mat, units: string | undefined, items: SvgItem[], at: Place): SvgShape[] => {
    const box = boxOf(items);
    const frame: Mat = units === 'objectBoundingBox' ? [box[2], 0, 0, box[3], box[0], box[1]] : IDENTITY;
    const own = holder.attrs.transform ? parseTransform(holder.attrs.transform) : IDENTITY;
    const inner = kidsOf(holder, { ...at, m: matMul(matMul(units === 'objectBoundingBox' ? IDENTITY : m, frame), own), style: styleOf(holder, {}, rules) });
    const out: SvgShape[] = [];
    const flat = (list: SvgItem[]) => { for (const it of list) if (it.kind === 'shape') out.push(it.shape); else if (it.kind === 'group') flat(it.children); };
    flat(inner);
    return out;
  };
  /** a contour set turned so the renderer's non-zero fill covers what the shape covers (its outer contour counter-clockwise on screen) */
  const filled = (sh: SvgShape): PathValue[] => {
    const all = [sh.path, ...(sh.path.contours ?? [])].map((c) => ({ ...c, contours: undefined }));
    const outer = signedArea(samples(all[0]));
    return outer >= 0 ? all : all.map(reversedPath);
  };
  /** a filter as the project's effects: a blur, or a drop shadow (feDropShadow, or the offset, blur and merge editors write) */
  const effectsOf = (f: El, m: Mat): SvgExtras['effects'] => {
    const prims = elements(f), scale = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
    const std = (e: El | undefined) => { const v = (e?.attrs.stddeviation ?? '0').trim().split(/[\s,]+/).map(Number).filter(Number.isFinite); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; };
    const shade = (colour: string | undefined, a: number) => { const c = parseColor(cssColor((colour ?? '#000000').trim())); return c ? `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${r3(a * (c[3] ?? 1))})` : `rgba(0, 0, 0, ${r3(a)})`; };
    const shadow = (dx: number, dy: number, s: number, color: string) => {
      const off = applyVec(m, [dx, dy]);
      return [{ type: 'fx.shadow' as const, props: { color, blur: r3(2 * s * scale), offset: [r3(off[0]), r3(off[1])] } }];
    };
    const drop = prims.find((p) => p.tag === 'fedropshadow');
    if (drop) {
      const sty = styleOf(drop, {}, rules);
      return shadow(Number.parseFloat(drop.attrs.dx ?? '2') || 0, Number.parseFloat(drop.attrs.dy ?? '2') || 0, drop.attrs.stddeviation ? std(drop) : 2, shade(sty['flood-color'] ?? drop.attrs['flood-color'], frac(sty['flood-opacity'] ?? drop.attrs['flood-opacity'])));
    }
    const blur = prims.find((p) => p.tag === 'fegaussianblur');
    const offset = prims.find((p) => p.tag === 'feoffset');
    const merge = prims.find((p) => p.tag === 'femerge');
    if (offset && merge && elements(merge).some((n) => n.attrs.in === 'SourceGraphic')) {
      const flood = prims.find((p) => p.tag === 'feflood'), matrix = prims.find((p) => p.tag === 'fecolormatrix'), funcA = prims.find((p) => p.tag === 'fecomponenttransfer') && [...everyElement(prims.find((p) => p.tag === 'fecomponenttransfer')!)].find((e) => e.tag === 'fefunca');
      const values = (matrix?.attrs.values ?? '').trim().split(/[\s,]+/).map(Number);
      const a = flood ? frac(styleOf(flood, {}, rules)['flood-opacity']) : values.length === 20 ? values[18] : funcA ? Number.parseFloat(funcA.attrs.slope ?? '1') || 1 : 0.5;
      return shadow(Number.parseFloat(offset.attrs.dx ?? '0') || 0, Number.parseFloat(offset.attrs.dy ?? '0') || 0, std(blur), shade(flood ? styleOf(flood, {}, rules)['flood-color'] : '#000000', a));
    }
    if (blur && prims.every((p) => p === blur || p.tag === 'femerge' || p.tag === 'feblend' || p.tag === 'fecomposite')) return [{ type: 'fx.blur', props: { radius: r3(std(blur) * scale) } }];
    say('a filter the project has no effect for left out');
    return undefined;
  };
  /** an element's clip, mask and filter put on its items */
  function dress(style: Style, m: Mat, at: Place, items: SvgItem[]): SvgItem[] {
    const extras: SvgExtras = {};
    const clipEl = refOf(style['clip-path'], 'clippath');
    if (style['clip-path'] && style['clip-path'] !== 'none' && !clipEl) say('a clip-path other than a clipPath of the file left out');
    if (clipEl) {
      const shapes = contentOf(clipEl, m, clipEl.attrs.clippathunits, items, at);
      const rule = styleOf(clipEl, {}, rules)['clip-rule'];
      const contours = shapes.flatMap((sh) => (rule === 'evenodd' ? evenOdd([sh.path, ...(sh.path.contours ?? [])].map((c) => ({ ...c, contours: undefined }))) : filled(sh)));
      if (contours.length) extras.clip = contours.length > 1 ? { ...contours[0], contours: contours.slice(1) } : contours[0];
    }
    const maskEl = refOf(style.mask, 'mask');
    if (style.mask && style.mask !== 'none' && !maskEl) say('a mask other than a mask of the file left out');
    if (maskEl) {
      const masks: NonNullable<SvgExtras['masks']> = [];
      for (const sh of contentOf(maskEl, m, maskEl.attrs.maskcontentunits, items, at)) {
        const paint = sh.fill ?? sh.stroke;
        if (paint && typeof paint !== 'string') say('a mask\'s gradient drawn as its middle shade');
        const c = typeof paint === 'string' ? parseColor(paint) : paint && 'stops' in paint ? parseColor(paint.stops[Math.floor(paint.stops.length / 2)][1]) : null;
        // its luminance (the mask's own measure) times its opacity: light shows, dark hides
        const lum = c ? ((0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255) * (c[3] ?? 1) * (sh.opacity ?? 1) : 0;
        const contours = filled(sh);
        const path = contours.length > 1 ? { ...contours[0], contours: contours.slice(1) } : contours[0];
        if (lum >= 0.05) masks.push({ path, mode: 'add', opacity: r3(Math.min(1, lum)) });
        else if (masks.length) masks.push({ path, mode: 'subtract', opacity: 1 });
      }
      // a mask that shows nothing hides the whole item
      extras.masks = masks.length ? masks : [{ path: { v: [[0, 0], [0, 0], [0, 0]], closed: true }, mode: 'add', opacity: 1 }];
    }
    const filterEl = refOf(style.filter, 'filter');
    if (style.filter && style.filter !== 'none' && !filterEl) say('a filter other than a filter of the file left out');
    if (filterEl) { const fx = effectsOf(filterEl, m); if (fx) extras.effects = fx; }
    if (!extras.clip && !extras.masks && !extras.effects) return items;
    return items.map((it) => ({ ...it, ...extras }));
  }

  function shapesOf(el: El, at: Place, opacity: number, font: number): SvgItem[] {
    const { m, style } = at, a = el.attrs;
    const L = (k: string, ref: number) => len(a[k], 0, ref, font);
    const diag = Math.sqrt((at.vw * at.vw + at.vh * at.vh) / 2);
    let contours: PathValue[] = [];
    if (el.tag === 'path') contours = parsePathData(a.d ?? '');
    else if (el.tag === 'circle' || el.tag === 'ellipse') {
      const rx = el.tag === 'circle' ? L('r', diag) : len(a.rx, NaN, at.vw, font), ry = el.tag === 'circle' ? L('r', diag) : len(a.ry, NaN, at.vh, font);
      const rx2 = Number.isFinite(rx) ? rx : ry, ry2 = Number.isFinite(ry) ? ry : rx; // an ellipse's missing radius takes the other (SVG 2)
      if (rx2 > 0 && ry2 > 0) contours = ellipseContours(L('cx', at.vw), L('cy', at.vh), rx2, ry2);
    } else if (el.tag === 'rect') {
      const w = L('width', at.vw), h = L('height', at.vh);
      let rx = len(a.rx, NaN, at.vw, font), ry = len(a.ry, NaN, at.vh, font);
      if (!Number.isFinite(rx) && !Number.isFinite(ry)) { rx = 0; ry = 0; }
      if (!Number.isFinite(rx)) rx = ry;
      if (!Number.isFinite(ry)) ry = rx;
      if (w > 0 && h > 0) contours = rectContours(L('x', at.vw), L('y', at.vh), w, h, Math.max(0, Math.min(rx, w / 2)), Math.max(0, Math.min(ry, h / 2)));
    } else {
      const pts: [number, number][] = [];
      if (el.tag === 'line') pts.push([L('x1', at.vw), L('y1', at.vh)], [L('x2', at.vw), L('y2', at.vh)]);
      else {
        const parts = (a.points ?? '').split(/[\s,]+/).filter(Boolean).map(Number);
        for (let k = 0; k + 1 < parts.length; k += 2) pts.push([parts[k], parts[k + 1]]);
      }
      if (pts.length >= 2) contours = [{ v: pts.map((q) => [r3(q[0]), r3(q[1])] as [number, number]), closed: el.tag === 'polygon' }];
    }
    // the shape's own box, before its transforms: an objectBoundingBox gradient's frame
    const own = contours.flatMap(samples);
    const xs = own.map((q) => q[0]), ys = own.map((q) => q[1]);
    const box = own.length ? [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)] : [0, 0, 0, 0];
    contours = contours.map((p) => ({
      v: p.v.map((q) => apply(m, q).map(r3) as [number, number]),
      // one tangent per vertex, as the document wants them (a missing one is straight)
      i: p.i && p.v.map((_, k) => applyVec(m, p.i![k] ?? [0, 0]).map(r3) as [number, number]),
      o: p.o && p.v.map((_, k) => applyVec(m, p.o![k] ?? [0, 0]).map(r3) as [number, number]),
      closed: p.closed,
    }));
    if (!contours.length) return [];
    // the presentation: currentColor is the colour property, SVG's fill black unless said otherwise
    const color = style.color ?? '#000000';
    const paint = (v: string | undefined) => (v?.trim() === 'currentColor' ? color : v);
    const paintIn = (raw: string | undefined, a: number, which: 'fill' | 'stroke'): Paint => {
      const v = (raw ?? '').trim();
      const ref = v.match(/^url\(\s*['"]?#([^)'"]+)['"]?\s*\)\s*(.*)$/);
      if (!ref) return paintOf(v, a, which, say);
      const target = byId.get(ref[1]);
      if (target && (target.tag === 'lineargradient' || target.tag === 'radialgradient')) return gradientOf(target, m, box, a, color, at);
      // a pattern, or a reference the file does not hold: the fallback colour after it, else none
      say(`a ${which} by reference (${v.slice(0, 44)}): ${ref[2] ? 'its fallback colour drawn' : 'left out'}`);
      return ref[2] ? paintOf(paint(ref[2]), a, which, say) : null;
    };
    const fill = paintIn(paint(style.fill ?? '#000000'), frac(style['fill-opacity']), 'fill');
    const stroke = paintIn(paint(style.stroke), frac(style['stroke-opacity']), 'stroke');
    const scale = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
    const sw = len(style['stroke-width'], 1, diag, font);
    const dashes = (style['stroke-dasharray'] ?? '').split(/[\s,]+/).filter(Boolean).map((d) => len(d, NaN, diag, font)).filter((d) => Number.isFinite(d) && d >= 0);
    const base: Omit<SvgShape, 'path'> = {
      fill, stroke,
      strokeWidth: stroke && sw > 0 ? r3(sw * scale) : null,
      lineCap: style['stroke-linecap'] as SvgShape['lineCap'],
      lineJoin: style['stroke-linejoin'] as SvgShape['lineJoin'],
      id: a.id,
      name: nameOf(el),
    };
    if (stroke && dashes.some((d) => d > 0)) base.dash = { length: r3(dashes[0] * scale), gap: r3((dashes[1] ?? dashes[0]) * scale), offset: r3(len(style['stroke-dashoffset'], 0, diag, font) * scale) };
    if (opacity < 1) base.opacity = opacity;
    if (!fill) return contours.map((path) => ({ kind: 'shape', shape: { path, ...base } }));
    // a filled shape keeps its contours together; the even-odd rule as nested contours turning each way
    const all = style['fill-rule'] === 'evenodd' && contours.length > 1 ? evenOdd(contours) : contours;
    const [first, ...rest] = all;
    return [{ kind: 'shape', shape: { path: rest.length ? { ...first, contours: rest } : first, ...base } }];
  }

  /** what a viewport holds, clipped to it when it reaches beyond (a viewBox sliced, a drawing larger than its frame), as the browser clips it */
  function viewport(items: SvgItem[], m: Mat, w: number, h: number): SvgItem[] {
    if (!items.length) return items;
    const corners = ([[0, 0], [w, 0], [w, h], [0, h]] as [number, number][]).map((q) => apply(m, q).map(r3) as [number, number]);
    const b = boxOf(items), xs = corners.map((q) => q[0]), ys = corners.map((q) => q[1]);
    const within = b[0] >= Math.min(...xs) - 0.5 && b[1] >= Math.min(...ys) - 0.5 && b[0] + b[2] <= Math.max(...xs) + 0.5 && b[1] + b[3] <= Math.max(...ys) + 0.5;
    if (within) return items;
    if (items.length === 1 && items[0].kind === 'group' && !items[0].clip) return [{ ...items[0], clip: { v: corners, closed: true } }];
    return [{ kind: 'group', opacity: 1, children: items, clip: { v: corners, closed: true } }];
  }

  /** a gradient's attribute, its own or one it inherits through href */
  const chainOf = (g: El): El[] => {
    const out: El[] = [];
    for (let at: El | undefined = g; at && !out.includes(at) && out.length < 16; at = byId.get((at.attrs.href ?? at.attrs['xlink:href'] ?? '').replace(/^#/, ''))) out.push(at);
    return out;
  };
  /** an SVG gradient as the document's: its stops, its points mapped through the shape's transforms into root coordinates */
  function gradientOf(g: El, m: Mat, box: number[], alpha: number, color: string, at: Place): Paint {
    const chain = chainOf(g);
    const attr = (k: string) => chain.find((e) => e.attrs[k] !== undefined)?.attrs[k];
    const stopsEl = chain.find((e) => elements(e).some((k) => k.tag === 'stop'));
    let last = 0;
    const stops: [number, string][] = (stopsEl ? elements(stopsEl).filter((k) => k.tag === 'stop') : []).map((st) => {
      const sty = styleOf(st, {}, rules);
      const raw = (sty['stop-color'] ?? '#000000').trim();
      const off = st.attrs.offset ?? '0';
      last = Math.max(last, Math.min(1, Math.max(0, off.trim().endsWith('%') ? Number.parseFloat(off) / 100 : Number.parseFloat(off) || 0)));
      const a = alpha * frac(sty['stop-opacity']);
      const c = cssColor(raw === 'currentColor' ? color : raw);
      return [r3(last), a >= 1 ? c : withAlpha(c, a, say)];
    });
    if (!stops.length) return null; // no stop: nothing is painted
    if (stops.length === 1) return stops[0][1]; // one stop: its colour
    const spread = attr('spreadmethod');
    if (spread && spread !== 'pad') say(`a gradient's ${spread} spread drawn as pad`);
    const bbox = attr('gradientunits') !== 'userSpaceOnUse';
    // a coordinate: a fraction of the box (a % or a number), or a length of the viewport
    const coord = (k: string, dflt: string, ref: number) => {
      const v = attr(k) ?? dflt;
      if (bbox) return v.trim().endsWith('%') ? Number.parseFloat(v) / 100 : Number.parseFloat(v) || 0;
      return len(v, 0, ref);
    };
    const frame: Mat = bbox ? [box[2], 0, 0, box[3], box[0], box[1]] : IDENTITY;
    const own = attr('gradienttransform');
    const M = matMul(matMul(m, frame), own ? parseTransform(own) : IDENTITY);
    const pt = (x: number, y: number) => apply(M, [x, y]).map(r3) as [number, number];
    if (g.tag === 'lineargradient') {
      const p1: [number, number] = [coord('x1', '0%', at.vw), coord('y1', '0%', at.vh)], p2: [number, number] = [coord('x2', '100%', at.vw), coord('y2', '0%', at.vh)];
      const d = [p2[0] - p1[0], p2[1] - p1[1]], dd = d[0] * d[0] + d[1] * d[1];
      const inv = invertMat(M);
      if (!inv || !dd) return stops[stops.length - 1][1];
      // the gradient's value is affine in the plane: its gradient vector in root coordinates, so skews and stretches stay exact
      const gx = (inv[0] * d[0] + inv[1] * d[1]) / dd, gy = (inv[2] * d[0] + inv[3] * d[1]) / dd, gg = gx * gx + gy * gy;
      const from = pt(p1[0], p1[1]);
      return { type: 'linear', from, to: [r3(from[0] + gx / gg), r3(from[1] + gy / gg)], stops };
    }
    const diag = Math.sqrt((at.vw * at.vw + at.vh * at.vh) / 2);
    const c: [number, number] = [coord('cx', '50%', at.vw), coord('cy', '50%', at.vh)], rr = coord('r', '50%', diag);
    const fx = attr('fx'), fy = attr('fy');
    if ((fx !== undefined && coord('fx', '50%', at.vw) !== c[0]) || (fy !== undefined && coord('fy', '50%', at.vh) !== c[1])) say('a radial gradient\'s focal point drawn at its centre');
    const sx = Math.hypot(M[0], M[1]), sy = Math.hypot(M[2], M[3]);
    if (Math.abs(sx - sy) > 0.01 * Math.max(sx, sy)) say('an elliptical radial gradient drawn round');
    return { type: 'radial', center: pt(c[0], c[1]), radius: r3(rr * Math.sqrt(Math.abs(M[0] * M[3] - M[1] * M[2]))), stops };
  }

  const tree = viewport(kidsOf(svg, root), IDENTITY, width, height);
  const shapes: SvgShape[] = [];
  const collect = (items: SvgItem[]) => { for (const it of items) if (it.kind === 'shape') shapes.push(it.shape); else if (it.kind === 'group') collect(it.children); };
  collect(tree);
  return { shapes, tree, width, height, warnings };
}

/** a contour's points along its curves (four per segment), enough to tell inside from outside */
function samples(p: PathValue): [number, number][] {
  const out: [number, number][] = [];
  const n = p.v.length, segs = p.closed ? n : n - 1;
  for (let k = 0; k < segs; k++) {
    const a = p.v[k], b = p.v[(k + 1) % n], o = p.o?.[k] ?? [0, 0], i = p.i?.[(k + 1) % n] ?? [0, 0];
    const c1 = [a[0] + o[0], a[1] + o[1]], c2 = [b[0] + i[0], b[1] + i[1]];
    for (let s = 0; s < 4; s++) {
      const t = s / 4, u = 1 - t;
      out.push([u * u * u * a[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * b[0], u * u * u * a[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * b[1]]);
    }
  }
  return out.length ? out : p.v.map((q) => [q[0], q[1]]);
}
const signedArea = (pts: [number, number][]) => pts.reduce((s, q, k) => { const r = pts[(k + 1) % pts.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0);
function insidePoly(pt: [number, number], poly: [number, number][]): boolean {
  let inside = false;
  for (let k = 0, j = poly.length - 1; k < poly.length; j = k++) {
    const [xi, yi] = poly[k], [xj, yj] = poly[j];
    if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/** the even-odd rule for the renderer's non-zero one: each contour turns one way inside an even number of others, the other way inside an odd number */
function evenOdd(contours: PathValue[]): PathValue[] {
  const polys = contours.map(samples);
  return contours.map((c, k) => {
    const depth = polys.filter((q, j) => j !== k && insidePoly(polys[k][0], q)).length;
    const area = signedArea(polys[k]);
    return area === 0 || (area > 0) === (depth % 2 === 0) ? c : reversedPath(c);
  });
}

/** the CSS colour names, as the hexadecimal colours the document holds */
const NAMED: Record<string, string> = (() => {
  const t = 'aliceblue f0f8ff antiquewhite faebd7 aqua 00ffff aquamarine 7fffd4 azure f0ffff beige f5f5dc bisque ffe4c4 black 000000 blanchedalmond ffebcd blue 0000ff blueviolet 8a2be2 brown a52a2a burlywood deb887 cadetblue 5f9ea0 chartreuse 7fff00 chocolate d2691e coral ff7f50 cornflowerblue 6495ed cornsilk fff8dc crimson dc143c cyan 00ffff darkblue 00008b darkcyan 008b8b darkgoldenrod b8860b darkgray a9a9a9 darkgreen 006400 darkgrey a9a9a9 darkkhaki bdb76b darkmagenta 8b008b darkolivegreen 556b2f darkorange ff8c00 darkorchid 9932cc darkred 8b0000 darksalmon e9967a darkseagreen 8fbc8f darkslateblue 483d8b darkslategray 2f4f4f darkslategrey 2f4f4f darkturquoise 00ced1 darkviolet 9400d3 deeppink ff1493 deepskyblue 00bfff dimgray 696969 dimgrey 696969 dodgerblue 1e90ff firebrick b22222 floralwhite fffaf0 forestgreen 228b22 fuchsia ff00ff gainsboro dcdcdc ghostwhite f8f8ff gold ffd700 goldenrod daa520 gray 808080 green 008000 greenyellow adff2f grey 808080 honeydew f0fff0 hotpink ff69b4 indianred cd5c5c indigo 4b0082 ivory fffff0 khaki f0e68c lavender e6e6fa lavenderblush fff0f5 lawngreen 7cfc00 lemonchiffon fffacd lightblue add8e6 lightcoral f08080 lightcyan e0ffff lightgoldenrodyellow fafad2 lightgray d3d3d3 lightgreen 90ee90 lightgrey d3d3d3 lightpink ffb6c1 lightsalmon ffa07a lightseagreen 20b2aa lightskyblue 87cefa lightslategray 778899 lightslategrey 778899 lightsteelblue b0c4de lightyellow ffffe0 lime 00ff00 limegreen 32cd32 linen faf0e6 magenta ff00ff maroon 800000 mediumaquamarine 66cdaa mediumblue 0000cd mediumorchid ba55d3 mediumpurple 9370db mediumseagreen 3cb371 mediumslateblue 7b68ee mediumspringgreen 00fa9a mediumturquoise 48d1cc mediumvioletred c71585 midnightblue 191970 mintcream f5fffa mistyrose ffe4e1 moccasin ffe4b5 navajowhite ffdead navy 000080 oldlace fdf5e6 olive 808000 olivedrab 6b8e23 orange ffa500 orangered ff4500 orchid da70d6 palegoldenrod eee8aa palegreen 98fb98 paleturquoise afeeee palevioletred db7093 papayawhip ffefd5 peachpuff ffdab9 peru cd853f pink ffc0cb plum dda0dd powderblue b0e0e6 purple 800080 rebeccapurple 663399 red ff0000 rosybrown bc8f8f royalblue 4169e1 saddlebrown 8b4513 salmon fa8072 sandybrown f4a460 seagreen 2e8b57 seashell fff5ee sienna a0522d silver c0c0c0 skyblue 87ceeb slateblue 6a5acd slategray 708090 slategrey 708090 snow fffafa springgreen 00ff7f steelblue 4682b4 tan d2b48c teal 008080 thistle d8bfd8 tomato ff6347 turquoise 40e0d0 violet ee82ee wheat f5deb3 white ffffff whitesmoke f5f5f5 yellow ffff00 yellowgreen 9acd32'.split(' ');
  const out: Record<string, string> = {};
  for (let k = 0; k + 1 < t.length; k += 2) out[t[k]] = `#${t[k + 1]}`;
  return out;
})();
/** a colour as the document reads it: a name as its hex */
const cssColor = (v: string) => NAMED[v.toLowerCase()] ?? v;

/** the colour of a paint: none and references left out (reported), its opacity baked in */
function paintOf(raw: string | undefined, a: number, which: 'fill' | 'stroke', say: (w: string) => void): string | null {
  const v = (raw ?? '').trim();
  if (!v || v === 'none' || v === 'transparent') return null;
  if (v.startsWith('url(')) { say(`a ${which} by reference (${v.slice(0, 44)}): left out`); return null; }
  return a >= 1 ? cssColor(v) : withAlpha(cssColor(v), a, say);
}

const frac = (s: string | undefined): number => {
  const v = Number.parseFloat(String(s ?? ''));
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1;
};

function withAlpha(css: string, a: number, say: (w: string) => void): string {
  const parsed = parseColor(css);
  if (!parsed) { say(`the colour "${css.slice(0, 30)}" kept as written`); return css; }
  return `rgba(${parsed[0]}, ${parsed[1]}, ${parsed[2]}, ${Math.round(a * 1000) / 1000})`;
}

/** an ellipse as four cubic arcs, from its right point, clockwise on screen */
function ellipseContours(cx: number, cy: number, rx: number, ry: number): PathValue[] {
  const k = 0.5522847498307936; // 4/3 (√2 − 1): a quarter circle's cubic
  const ox = rx * k, oy = ry * k;
  return [{
    v: [[cx + rx, cy], [cx, cy + ry], [cx - rx, cy], [cx, cy - ry]],
    // o[a] leaves vertex a towards the next, i[b] arrives at vertex b from the previous
    i: [[0, -oy], [ox, 0], [0, oy], [-ox, 0]],
    o: [[0, oy], [-ox, 0], [0, -oy], [ox, 0]],
    closed: true,
  }];
}

/** a rectangle, rounded when its radius asks, clockwise from its top left corner's end */
function rectContours(x: number, y: number, w: number, h: number, rx: number, ry: number): PathValue[] {
  if (!(rx > 0 && ry > 0)) return [{ v: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], closed: true }];
  const k = 0.5522847498307936;
  const ox = rx * k, oy = ry * k;
  return [{
    v: [
      [x + rx, y], [x + w - rx, y], [x + w, y + ry], [x + w, y + h - ry],
      [x + w - rx, y + h], [x + rx, y + h], [x, y + h - ry], [x, y + ry],
    ],
    o: [[0, 0], [ox, 0], [0, 0], [0, oy], [0, 0], [-ox, 0], [0, 0], [0, -oy]],
    i: [[-ox, 0], [0, 0], [0, -oy], [0, 0], [ox, 0], [0, 0], [0, oy], [0, 0]],
    closed: true,
  }];
}

