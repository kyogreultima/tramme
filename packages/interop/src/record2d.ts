// A recording 2D context (plan D16): the same calls as a canvas's
// CanvasRenderingContext2D, noted instead of painted, and written out as SVG.
// A node that draws on a canvas — paths, text, gradients, transforms,
// opacities, clips, pictures — comes out as vector shapes with the drawing
// code it already has. What has no vector form (reading pixels back, patterns,
// most compositing operations) is noted as lossy: the caller then takes the
// layer's picture instead. Lean on purpose and synchronous: the vector exports
// run in one go, in the page, the plugins' sandbox or the command line.

import { applyMat, estimateLineWidth, invertMat, matMul, type Mat2D } from '@tramme/core';
import { parsePathData, TEXT_BASELINE } from './svg.ts';
import { pngFile } from './png.ts';
import { toBase64 } from './bytes.ts';

type Mat = Mat2D; // a b c d e f: x' = a x + c y + e

const ID: Mat = [1, 0, 0, 1, 0, 0];
const mul = matMul, inv = invertMat;
const at = (m: Mat, x: number, y: number): [number, number] => applyMat(m, [x, y]);

const n = (x: number) => String(Math.round(x * 1000) / 1000 + 0);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fin = (...v: number[]) => v.every(Number.isFinite);

/** a path: its commands in the space the recorder writes in (the node's local space), as the canvas keeps them (each point taken through the transform of the moment it was added) */
type Cmd = ['M', number, number] | ['L', number, number] | ['C', number, number, number, number, number, number] | ['Z'];

/** the path calls a canvas and a Path2D share, appending to a list of commands through a transform */
class PathBuilder {
  cmds: Cmd[] = [];
  /** the current point and the start of the current contour, in the recorder's space */
  protected cur: [number, number] | null = null;
  protected start: [number, number] | null = null;
  protected m(): Mat { return ID; }

  moveTo(x: number, y: number) { if (!fin(x, y)) return; const p = at(this.m(), x, y); this.cmds.push(['M', p[0], p[1]]); this.cur = p; this.start = p; }
  lineTo(x: number, y: number) {
    if (!fin(x, y)) return;
    if (!this.cur) { this.moveTo(x, y); return; }
    const p = at(this.m(), x, y); this.cmds.push(['L', p[0], p[1]]); this.cur = p;
  }
  bezierCurveTo(x1: number, y1: number, x2: number, y2: number, x: number, y: number) {
    if (!fin(x1, y1, x2, y2, x, y)) return;
    if (!this.cur) this.moveTo(x1, y1);
    const m = this.m(), a = at(m, x1, y1), b = at(m, x2, y2), p = at(m, x, y);
    this.cmds.push(['C', a[0], a[1], b[0], b[1], p[0], p[1]]); this.cur = p;
  }
  quadraticCurveTo(cx: number, cy: number, x: number, y: number) {
    if (!fin(cx, cy, x, y)) return;
    if (!this.cur) this.moveTo(cx, cy);
    // the current point back in the user space of the moment, to raise the quadratic to a cubic there
    const im = inv(this.m()) ?? ID, [x0, y0] = at(im, this.cur![0], this.cur![1]);
    this.bezierCurveTo(x0 + (2 / 3) * (cx - x0), y0 + (2 / 3) * (cy - y0), x + (2 / 3) * (cx - x), y + (2 / 3) * (cy - y), x, y);
  }
  closePath() { if (this.cur && this.start) { this.cmds.push(['Z']); this.cur = this.start; } }
  rect(x: number, y: number, w: number, h: number) {
    if (!fin(x, y, w, h)) return;
    this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + h); this.lineTo(x, y + h); this.closePath();
  }
  roundRect(x: number, y: number, w: number, h: number, radii: number | DOMPointInit | (number | DOMPointInit)[] = 0) {
    if (!fin(x, y, w, h)) return;
    const list = (Array.isArray(radii) ? radii : [radii]).map((r) => (typeof r === 'number' ? r : Number(r?.x ?? 0)));
    const [tl, tr, br, bl] = list.length === 1 ? [list[0], list[0], list[0], list[0]] : list.length === 2 ? [list[0], list[1], list[0], list[1]] : list.length === 3 ? [list[0], list[1], list[2], list[1]] : list;
    const k = Math.min(1, Math.abs(w) / Math.max(1e-9, tl + tr, bl + br), Math.abs(h) / Math.max(1e-9, tl + bl, tr + br));
    const sx = Math.sign(w) || 1, sy = Math.sign(h) || 1;
    const r = [tl, tr, br, bl].map((v) => Math.max(0, v) * k);
    this.moveTo(x + r[0] * sx, y);
    this.lineTo(x + w - r[1] * sx, y); if (r[1]) this.arcTo(x + w, y, x + w, y + r[1] * sy, r[1]);
    this.lineTo(x + w, y + h - r[2] * sy); if (r[2]) this.arcTo(x + w, y + h, x + w - r[2] * sx, y + h, r[2]);
    this.lineTo(x + r[3] * sx, y + h); if (r[3]) this.arcTo(x, y + h, x, y + h - r[3] * sy, r[3]);
    this.lineTo(x, y + r[0] * sy); if (r[0]) this.arcTo(x, y, x + r[0] * sx, y, r[0]);
    this.closePath();
  }
  arc(x: number, y: number, r: number, a0: number, a1: number, ccw = false) { this.ellipse(x, y, r, r, 0, a0, a1, ccw); }
  ellipse(x: number, y: number, rx: number, ry: number, rot: number, a0: number, a1: number, ccw = false) {
    if (!fin(x, y, rx, ry, rot, a0, a1) || rx < 0 || ry < 0) return;
    // the sweep as the canvas reads it: a full turn at most, in the direction asked
    let sweep = a1 - a0;
    const TAU = Math.PI * 2;
    if (!ccw) { if (sweep >= TAU) sweep = TAU; else { sweep %= TAU; if (sweep < 0) sweep += TAU; } }
    else { if (sweep <= -TAU) sweep = -TAU; else { sweep %= TAU; if (sweep > 0) sweep -= TAU; } }
    const cos = Math.cos(rot), sin = Math.sin(rot);
    const pt = (a: number): [number, number] => { const ex = rx * Math.cos(a), ey = ry * Math.sin(a); return [x + ex * cos - ey * sin, y + ex * sin + ey * cos]; };
    const d = (a: number): [number, number] => { const ex = -rx * Math.sin(a), ey = ry * Math.cos(a); return [ex * cos - ey * sin, ex * sin + ey * cos]; };
    const p0 = pt(a0);
    if (this.cur) this.lineTo(p0[0], p0[1]); else this.moveTo(p0[0], p0[1]);
    const parts = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9));
    const step = sweep / parts, k = (4 / 3) * Math.tan(step / 4);
    for (let i = 0; i < parts; i++) {
      const s = a0 + i * step, e = s + step, ps = pt(s), pe = pt(e), ds = d(s), de = d(e);
      this.bezierCurveTo(ps[0] + k * ds[0], ps[1] + k * ds[1], pe[0] - k * de[0], pe[1] - k * de[1], pe[0], pe[1]);
    }
  }
  arcTo(x1: number, y1: number, x2: number, y2: number, r: number) {
    if (!fin(x1, y1, x2, y2, r) || r < 0) return;
    if (!this.cur) { this.moveTo(x1, y1); return; }
    const im = inv(this.m()) ?? ID, [x0, y0] = at(im, this.cur[0], this.cur[1]);
    const v1x = x0 - x1, v1y = y0 - y1, v2x = x2 - x1, v2y = y2 - y1;
    const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
    const cross = v1x * v2y - v1y * v2x;
    if (!r || !l1 || !l2 || Math.abs(cross) < 1e-9) { this.lineTo(x1, y1); return; }
    const angle = Math.acos(Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2))));
    const t = r / Math.tan(angle / 2), far = r / Math.sin(angle / 2);
    const ux = v1x / l1, uy = v1y / l1, wx = v2x / l2, wy = v2y / l2;
    const ax = x1 + ux * t, ay = y1 + uy * t, bx = x1 + wx * t, by = y1 + wy * t;
    // the centre on the corner's bisector, the arc the short way from one tangent point to the other
    const hx = ux + wx, hy = uy + wy, hl = Math.hypot(hx, hy);
    const cx = x1 + (hx / hl) * far, cy = y1 + (hy / hl) * far;
    const s = Math.atan2(ay - cy, ax - cx), e = Math.atan2(by - cy, bx - cx);
    let turn = e - s;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn <= -Math.PI) turn += Math.PI * 2;
    this.lineTo(ax, ay);
    this.arc(cx, cy, r, s, s + turn, turn < 0);
  }
}

/** a Path2D the recorder can read: what a node builds with `new Path2D()` while it is being recorded */
export class RecordedPath extends PathBuilder {
  constructor(from?: string | RecordedPath) {
    super();
    if (from instanceof RecordedPath) { this.cmds = from.cmds.slice(); this.cur = from.cur; this.start = from.start; }
    else if (typeof from === 'string') {
      for (const pv of parsePathData(from)) {
        if (!pv.v.length) continue;
        this.moveTo(pv.v[0][0], pv.v[0][1]);
        const seg = (a: number, b: number) => {
          const o = pv.o?.[a] ?? [0, 0], i = pv.i?.[b] ?? [0, 0], [ax, ay] = pv.v[a], [bx, by] = pv.v[b];
          if (!o[0] && !o[1] && !i[0] && !i[1]) this.lineTo(bx, by);
          else this.bezierCurveTo(ax + o[0], ay + o[1], bx + i[0], by + i[1], bx, by);
        };
        for (let k = 0; k < pv.v.length - 1; k++) seg(k, k + 1);
        if (pv.closed) { if (pv.v.length > 1) seg(pv.v.length - 1, 0); this.closePath(); }
      }
    }
  }
  addPath(p: RecordedPath | unknown, m?: DOMMatrix2DInit) {
    if (!(p instanceof RecordedPath)) throw new Error('addPath: only a recorded path can join another');
    const k: Mat = m ? [m.a ?? 1, m.b ?? 0, m.c ?? 0, m.d ?? 1, m.e ?? 0, m.f ?? 0] : ID;
    for (const c of p.cmds) {
      if (c[0] === 'Z') this.cmds.push(['Z']);
      else if (c[0] === 'C') { const a = at(k, c[1], c[2]), b = at(k, c[3], c[4]), q = at(k, c[5], c[6]); this.cmds.push(['C', ...a, ...b, ...q]); }
      else { const q = at(k, c[1], c[2]); this.cmds.push([c[0], q[0], q[1]]); }
    }
  }
  /** the commands as SVG path data (what a real Path2D is rebuilt from: `new Path2D(data)`) */
  toString() {
    return this.cmds.map((c) => (c[0] === 'Z' ? 'Z' : `${c[0]} ${c.slice(1).map((v) => n(v as number)).join(' ')}`)).join(' ');
  }
}

/** a gradient the recorder writes as an SVG gradient (in the user space of the fill that uses it) */
class RecordedGradient {
  stops: [number, string][] = [];
  readonly kind: 'linear' | 'radial';
  readonly args: number[];
  constructor(kind: 'linear' | 'radial', args: number[]) { this.kind = kind; this.args = args; }
  addColorStop(offset: number, color: string) { if (Number.isFinite(offset)) this.stops.push([Math.max(0, Math.min(1, offset)), String(color)]); }
}

interface State {
  m: Mat;
  fillStyle: string | RecordedGradient | object;
  strokeStyle: string | RecordedGradient | object;
  lineWidth: number; lineCap: CanvasLineCap; lineJoin: CanvasLineJoin; miterLimit: number;
  dash: number[]; dashOffset: number;
  globalAlpha: number; composite: string;
  font: string; textAlign: CanvasTextAlign; textBaseline: CanvasTextBaseline; direction: CanvasDirection; letterSpacing: string;
  filter: string;
  shadowColor: string; shadowBlur: number; shadowOffsetX: number; shadowOffsetY: number;
  clip: string | null;
  imageSmoothingEnabled: boolean; imageSmoothingQuality: ImageSmoothingQuality;
}

const BLEND: Record<string, string> = {
  multiply: 'multiply', screen: 'screen', overlay: 'overlay', darken: 'darken', lighten: 'lighten', 'color-dodge': 'color-dodge', 'color-burn': 'color-burn',
  'hard-light': 'hard-light', 'soft-light': 'soft-light', difference: 'difference', exclusion: 'exclusion', hue: 'hue', saturation: 'saturation', color: 'color', luminosity: 'luminosity', lighter: 'plus-lighter',
};

export interface RecordOptions {
  /** the text's measure as the canvas being replaced gives it (a browser's OffscreenCanvas); without it, widths are estimated */
  measure?(font: string, text: string, letterSpacing?: string): TextMetrics | { width: number };
  /** the pixels of a picture drawn with drawImage (straight RGBA), or null when they cannot be read */
  pixels?(source: unknown): { rgba: Uint8ClampedArray | Uint8Array; width: number; height: number } | null;
  /** a fresh id for an element of the SVG's defs */
  id(prefix: string): string;
  /** what ctx.canvas answers: the size of the canvas the node believes it draws on */
  canvasSize?: [number, number];
}

/** the parts of a CSS font shorthand the SVG needs */
export function parseFont(font: string): { family: string; size: number; weight: string; style: string } {
  const m = /^\s*((?:(?:italic|oblique|normal|small-caps|bold|bolder|lighter|\d{3})\s+)*)(\d*\.?\d+)(px|pt|em|rem)?(?:\s*\/\s*[^\s]+)?\s+(.+)$/i.exec(font);
  if (!m) return { family: 'sans-serif', size: 10, weight: '400', style: 'normal' };
  const words = m[1].toLowerCase().split(/\s+/).filter(Boolean);
  const unit = (m[3] ?? 'px').toLowerCase();
  const size = Number(m[2]) * (unit === 'pt' ? 4 / 3 : unit === 'em' || unit === 'rem' ? 16 : 1);
  const weight = words.find((w) => /^\d{3}$/.test(w)) ?? (words.includes('bold') || words.includes('bolder') ? '700' : words.includes('lighter') ? '300' : '400');
  const style = words.includes('italic') ? 'italic' : words.includes('oblique') ? 'oblique' : 'normal';
  return { family: m[4].trim(), size, weight, style };
}


/**
 * How far below y the alphabetic baseline lies when text is drawn at y with a
 * canvas's textBaseline, from the metrics of that text measured on its
 * alphabetic baseline (an SVG's own baselines place it a little differently).
 */
export function alphabeticShift(m: Partial<TextMetrics>, baseline: string, size: number): number {
  const up = m.emHeightAscent ?? size * 0.8, down = m.emHeightDescent ?? size * 0.2;
  switch (baseline) {
    case 'top': return up;
    case 'middle': return (up - down) / 2;
    case 'bottom': return -down;
    case 'hanging': return m.hangingBaseline ?? up * 0.8;
    case 'ideographic': return m.ideographicBaseline ?? -down;
    default: return 0;
  }
}

/**
 * The recording context. It stands in for a CanvasRenderingContext2D (cast it);
 * after the drawing, `svg()` is the markup in the space the drawing started in,
 * `defs` what it refers to, `lossy` what it could not carry.
 */
export class SvgRecorder extends PathBuilder {
  readonly out: string[] = [];
  readonly defs: string[] = [];
  readonly lossy = new Set<string>();
  /** the font families the text used, to embed */
  readonly families = new Set<string>();
  private s: State;
  private stack: State[] = [];
  private pictures = new Map<unknown, string>();
  private drewSomething = false;
  readonly canvas: { width: number; height: number };

  private opts: RecordOptions;
  constructor(opts: RecordOptions) {
    super();
    this.opts = opts;
    const [w, h] = opts.canvasSize ?? [300, 150];
    this.canvas = { width: w, height: h };
    this.s = {
      m: ID, fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter', miterLimit: 10, dash: [], dashOffset: 0,
      globalAlpha: 1, composite: 'source-over', font: '10px sans-serif', textAlign: 'start', textBaseline: 'alphabetic', direction: 'inherit', letterSpacing: '0px',
      filter: 'none', shadowColor: 'rgba(0, 0, 0, 0)', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0, clip: null, imageSmoothingEnabled: true, imageSmoothingQuality: 'low',
    };
  }
  protected m(): Mat { return this.s.m; }

  svg(): string { return this.out.join(''); }

  // ── state ──
  save() { this.stack.push({ ...this.s, dash: this.s.dash.slice() }); }
  restore() { const s = this.stack.pop(); if (s) this.s = s; }
  reset() { this.stack = []; this.cmds = []; this.cur = null; this.start = null; const c = new SvgRecorder(this.opts); this.s = c.s; }
  get fillStyle() { return this.s.fillStyle as string; } set fillStyle(v: string | CanvasGradient | CanvasPattern) { this.s.fillStyle = v; }
  get strokeStyle() { return this.s.strokeStyle as string; } set strokeStyle(v: string | CanvasGradient | CanvasPattern) { this.s.strokeStyle = v; }
  get lineWidth() { return this.s.lineWidth; } set lineWidth(v: number) { if (v > 0 && Number.isFinite(v)) this.s.lineWidth = v; }
  get lineCap() { return this.s.lineCap; } set lineCap(v: CanvasLineCap) { this.s.lineCap = v; }
  get lineJoin() { return this.s.lineJoin; } set lineJoin(v: CanvasLineJoin) { this.s.lineJoin = v; }
  get miterLimit() { return this.s.miterLimit; } set miterLimit(v: number) { if (v > 0) this.s.miterLimit = v; }
  get lineDashOffset() { return this.s.dashOffset; } set lineDashOffset(v: number) { if (Number.isFinite(v)) this.s.dashOffset = v; }
  setLineDash(d: number[]) { if (d.every((x) => x >= 0 && Number.isFinite(x))) this.s.dash = d.length % 2 ? [...d, ...d] : d.slice(); }
  getLineDash() { return this.s.dash.slice(); }
  get globalAlpha() { return this.s.globalAlpha; } set globalAlpha(v: number) { if (v >= 0 && v <= 1) this.s.globalAlpha = v; }
  get globalCompositeOperation() { return this.s.composite as GlobalCompositeOperation; } set globalCompositeOperation(v: GlobalCompositeOperation) { this.s.composite = v; }
  get font() { return this.s.font; } set font(v: string) { this.s.font = v; }
  get textAlign() { return this.s.textAlign; } set textAlign(v: CanvasTextAlign) { this.s.textAlign = v; }
  get textBaseline() { return this.s.textBaseline; } set textBaseline(v: CanvasTextBaseline) { this.s.textBaseline = v; }
  get direction() { return this.s.direction; } set direction(v: CanvasDirection) { this.s.direction = v; }
  get letterSpacing() { return this.s.letterSpacing; } set letterSpacing(v: string) { this.s.letterSpacing = v; }
  get filter() { return this.s.filter; } set filter(v: string) { this.s.filter = v || 'none'; }
  get shadowColor() { return this.s.shadowColor; } set shadowColor(v: string) { this.s.shadowColor = v; }
  get shadowBlur() { return this.s.shadowBlur; } set shadowBlur(v: number) { if (v >= 0) this.s.shadowBlur = v; }
  get shadowOffsetX() { return this.s.shadowOffsetX; } set shadowOffsetX(v: number) { if (Number.isFinite(v)) this.s.shadowOffsetX = v; }
  get shadowOffsetY() { return this.s.shadowOffsetY; } set shadowOffsetY(v: number) { if (Number.isFinite(v)) this.s.shadowOffsetY = v; }
  get imageSmoothingEnabled() { return this.s.imageSmoothingEnabled; } set imageSmoothingEnabled(v: boolean) { this.s.imageSmoothingEnabled = v; }
  get imageSmoothingQuality() { return this.s.imageSmoothingQuality; } set imageSmoothingQuality(v: ImageSmoothingQuality) { this.s.imageSmoothingQuality = v; }

  // ── transforms ──
  translate(x: number, y: number) { if (fin(x, y)) this.s.m = mul(this.s.m, [1, 0, 0, 1, x, y]); }
  scale(x: number, y: number) { if (fin(x, y)) this.s.m = mul(this.s.m, [x, 0, 0, y, 0, 0]); }
  rotate(a: number) { if (fin(a)) { const c = Math.cos(a), s = Math.sin(a); this.s.m = mul(this.s.m, [c, s, -s, c, 0, 0]); } }
  transform(a: number, b: number, c: number, d: number, e: number, f: number) { if (fin(a, b, c, d, e, f)) this.s.m = mul(this.s.m, [a, b, c, d, e, f]); }
  setTransform(a?: number | DOMMatrix2DInit, b?: number, c?: number, d?: number, e?: number, f?: number) {
    if (a === undefined) { this.s.m = ID; return; }
    if (typeof a === 'object') { this.s.m = [a.a ?? a.m11 ?? 1, a.b ?? a.m12 ?? 0, a.c ?? a.m21 ?? 0, a.d ?? a.m22 ?? 1, a.e ?? a.m41 ?? 0, a.f ?? a.m42 ?? 0]; return; }
    if (fin(a, b!, c!, d!, e!, f!)) this.s.m = [a, b!, c!, d!, e!, f!];
  }
  resetTransform() { this.s.m = ID; }
  getTransform() {
    const [a, b, c, d, e, f] = this.s.m;
    const self = { a, b, c, d, e, f, m11: a, m12: b, m21: c, m22: d, m41: e, m42: f, is2D: true, isIdentity: a === 1 && !b && !c && d === 1 && !e && !f,
      inverse: () => { const k = inv(this.s.m) ?? ID; return { a: k[0], b: k[1], c: k[2], d: k[3], e: k[4], f: k[5] }; },
      transformPoint: (p: { x?: number; y?: number }) => { const q = at(this.s.m, p.x ?? 0, p.y ?? 0); return { x: q[0], y: q[1], z: 0, w: 1 }; } };
    return self as unknown as DOMMatrix;
  }

  // ── paths ──
  beginPath() { this.cmds = []; this.cur = null; this.start = null; }

  /** the commands of a path (the current one, or a Path2D given) */
  private pathOf(p?: unknown): Cmd[] | null {
    if (p === undefined || typeof p === 'string') return this.cmds;
    if (p instanceof RecordedPath) {
      // a Path2D's points are in the user space where it is used: through the transform now
      const m = this.s.m;
      return p.cmds.map((c): Cmd => c[0] === 'Z' ? ['Z'] : c[0] === 'C' ? ['C', ...at(m, c[1], c[2]), ...at(m, c[3], c[4]), ...at(m, c[5], c[6])] : [c[0], ...at(m, c[1], c[2])]);
    }
    this.lossy.add('a path built outside the recording');
    return null;
  }

  /** path data in the space of matrix `m` (the points are in the recorder's space) */
  private d(cmds: Cmd[], m: Mat | null): string {
    const k = m ? inv(m) : ID;
    if (!k) return '';
    let s = '';
    for (const c of cmds) {
      if (c[0] === 'Z') { s += 'Z'; continue; }
      if (c[0] === 'C') { const a = at(k, c[1], c[2]), b = at(k, c[3], c[4]), q = at(k, c[5], c[6]); s += `C${n(a[0])} ${n(a[1])} ${n(b[0])} ${n(b[1])} ${n(q[0])} ${n(q[1])}`; continue; }
      const q = at(k, c[1], c[2]);
      s += `${c[0]}${n(q[0])} ${n(q[1])}`;
    }
    return s;
  }

  private paint(style: unknown, attr: 'fill' | 'stroke'): string | null {
    if (typeof style === 'string') return `${attr}="${esc(style)}"`;
    if (style instanceof RecordedGradient) {
      if (!style.stops.length) return `${attr}="none"`;
      const id = this.opts.id('rg');
      const stops = style.stops.map(([o, c]) => `<stop offset="${n(o)}" stop-color="${esc(c)}"/>`).join('');
      const a = style.args;
      this.defs.push(style.kind === 'linear'
        ? `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${n(a[0])}" y1="${n(a[1])}" x2="${n(a[2])}" y2="${n(a[3])}">${stops}</linearGradient>`
        : `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" fx="${n(a[0])}" fy="${n(a[1])}" fr="${n(a[2])}" cx="${n(a[3])}" cy="${n(a[4])}" r="${n(a[5])}">${stops}</radialGradient>`);
      return `${attr}="url(#${id})"`;
    }
    this.lossy.add('a pattern or conic gradient');
    return null;
  }

  /** the element with what the state lays around it: opacity, blending, clip, filter and shadow (those last in the recorder's space, as the canvas applies them) */
  private emit(el: string) {
    const s = this.s;
    if (!el) return;
    this.drewSomething = true;
    let attrs = '', style = '';
    if (s.globalAlpha < 1) attrs += ` opacity="${n(s.globalAlpha)}"`;
    if (s.composite !== 'source-over') {
      const b = BLEND[s.composite];
      if (b) style += `mix-blend-mode:${b};`;
      else this.lossy.add(`the compositing operation ${s.composite}`);
    }
    const filters: string[] = [];
    if (s.filter && s.filter !== 'none') filters.push(s.filter);
    if ((s.shadowBlur > 0 || s.shadowOffsetX || s.shadowOffsetY) && !/rgba\([^)]*,\s*0\s*\)|transparent/i.test(s.shadowColor)) filters.push(`drop-shadow(${n(s.shadowOffsetX)}px ${n(s.shadowOffsetY)}px ${n(s.shadowBlur / 2)}px ${s.shadowColor})`);
    if (filters.length) style += `filter:${esc(filters.join(' '))};`;
    if (style) attrs += ` style="${style}"`;
    if (s.clip) attrs += ` clip-path="url(#${s.clip})"`;
    this.out.push(attrs ? `<g${attrs}>${el}</g>` : el);
  }

  private matAttr(): string {
    const m = this.s.m;
    return m === ID || (m[0] === 1 && !m[1] && !m[2] && m[3] === 1 && !m[4] && !m[5]) ? '' : ` transform="matrix(${m.map(n).join(' ')})"`;
  }

  private strokeAttrs(): string {
    const s = this.s;
    let a = ` stroke-width="${n(s.lineWidth)}"`;
    if (s.lineCap !== 'butt') a += ` stroke-linecap="${s.lineCap}"`;
    if (s.lineJoin !== 'miter') a += ` stroke-linejoin="${s.lineJoin}"`;
    else if (s.miterLimit !== 4) a += ` stroke-miterlimit="${n(s.miterLimit)}"`;
    if (s.dash.length) a += ` stroke-dasharray="${s.dash.map(n).join(' ')}"${s.dashOffset ? ` stroke-dashoffset="${n(s.dashOffset)}"` : ''}`;
    return a;
  }

  fill(a?: unknown, b?: unknown) {
    const rule = typeof a === 'string' ? a : typeof b === 'string' ? b : 'nonzero';
    const cmds = this.pathOf(typeof a === 'string' ? undefined : a);
    if (!cmds?.length || !inv(this.s.m)) return;
    const paint = this.paint(this.s.fillStyle, 'fill');
    if (paint === null) return;
    this.emit(`<path d="${this.d(cmds, this.s.m)}"${this.matAttr()} ${paint}${rule === 'evenodd' ? ' fill-rule="evenodd"' : ''}/>`);
  }
  stroke(p?: unknown) {
    const cmds = this.pathOf(p);
    if (!cmds?.length || !inv(this.s.m)) return;
    const paint = this.paint(this.s.strokeStyle, 'stroke');
    if (paint === null) return;
    this.emit(`<path d="${this.d(cmds, this.s.m)}"${this.matAttr()} fill="none" ${paint}${this.strokeAttrs()}/>`);
  }
  clip(a?: unknown, b?: unknown) {
    const rule = typeof a === 'string' ? a : typeof b === 'string' ? b : 'nonzero';
    const cmds = this.pathOf(typeof a === 'string' ? undefined : a);
    if (!cmds) return;
    const id = this.opts.id('rc');
    // a clip inside a clip: the new one is itself clipped by the one before
    this.defs.push(`<clipPath id="${id}"${this.s.clip ? ` clip-path="url(#${this.s.clip})"` : ''}><path d="${this.d(cmds, null)}"${rule === 'evenodd' ? ' clip-rule="evenodd"' : ''}/></clipPath>`);
    this.s.clip = id;
  }
  isPointInPath() { return false; }
  isPointInStroke() { return false; }

  fillRect(x: number, y: number, w: number, h: number) { const p = new RecordedPath(); p.rect(x, y, w, h); this.fill(p); }
  strokeRect(x: number, y: number, w: number, h: number) { const p = new RecordedPath(); p.rect(x, y, w, h); this.stroke(p); }
  /** nothing drawn yet: clearing changes nothing; afterwards an SVG cannot erase what it drew */
  clearRect(x: number, y: number, w: number, h: number) { if (this.drewSomething && fin(x, y, w, h) && w && h) this.lossy.add('erasing what was drawn (clearRect)'); }

  createLinearGradient(x0: number, y0: number, x1: number, y1: number) { return new RecordedGradient('linear', [x0, y0, x1, y1]) as unknown as CanvasGradient; }
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number) { return new RecordedGradient('radial', [x0, y0, r0, x1, y1, r1]) as unknown as CanvasGradient; }
  createConicGradient() { this.lossy.add('a pattern or conic gradient'); return { addColorStop() {} } as unknown as CanvasGradient; }
  createPattern() { this.lossy.add('a pattern or conic gradient'); return {} as CanvasPattern; }

  // ── text ──
  measureText(text: string): TextMetrics {
    const m = this.opts.measure?.(this.s.font, text, this.s.letterSpacing);
    if (m) return m as TextMetrics;
    const f = parseFont(this.s.font), w = estimateLineWidth(String(text), f.size, Number(f.weight)) + (parseFloat(this.s.letterSpacing) || 0) * [...String(text)].length;
    return { width: w, actualBoundingBoxLeft: 0, actualBoundingBoxRight: w, actualBoundingBoxAscent: f.size * 0.72, actualBoundingBoxDescent: f.size * 0.2, fontBoundingBoxAscent: f.size * 0.9, fontBoundingBoxDescent: f.size * 0.25, emHeightAscent: f.size * 0.8, emHeightDescent: f.size * 0.2, hangingBaseline: f.size * 0.7, alphabeticBaseline: 0, ideographicBaseline: -f.size * 0.2 } as TextMetrics;
  }
  private text(text: string, x: number, y: number, maxWidth: number | undefined, kind: 'fill' | 'stroke') {
    if (!fin(x, y) || !inv(this.s.m)) return;
    const s = this.s, f = parseFont(s.font);
    const paint = this.paint(kind === 'fill' ? s.fillStyle : s.strokeStyle, kind);
    if (paint === null) return;
    this.families.add(f.family.split(',')[0].trim().replace(/^["']|["']$/g, ''));
    const rtl = s.direction === 'rtl';
    const align = s.textAlign === 'center' ? 'middle' : s.textAlign === 'right' || (s.textAlign === 'end' && !rtl) || (s.textAlign === 'start' && rtl) ? 'end' : 'start';
    let fit = '';
    if (maxWidth !== undefined && maxWidth >= 0) {
      const w = this.measureText(text).width;
      if (w > maxWidth) fit = ` textLength="${n(maxWidth)}" lengthAdjust="spacingAndGlyphs"`;
    }
    const spacing = parseFloat(s.letterSpacing) || 0;
    // on its alphabetic baseline, measured where a canvas can measure; the SVG's own baselines otherwise
    const metrics = s.textBaseline !== 'alphabetic' && this.opts.measure ? this.opts.measure(s.font, text, s.letterSpacing) as Partial<TextMetrics> : null;
    const base = metrics ? '' : TEXT_BASELINE[s.textBaseline];
    if (metrics) y += alphabeticShift(metrics, s.textBaseline, f.size);
    const attrs = `x="${n(x)}" y="${n(y)}" font-family="${esc(f.family)}" font-size="${n(f.size)}"${f.weight !== '400' ? ` font-weight="${f.weight}"` : ''}${f.style !== 'normal' ? ` font-style="${f.style}"` : ''}${align !== 'start' ? ` text-anchor="${align}"` : ''}${base ? ` dominant-baseline="${base}"` : ''}${spacing ? ` letter-spacing="${n(spacing)}"` : ''}${rtl ? ' direction="rtl"' : ''}`;
    const paints = kind === 'fill' ? paint : `fill="none" ${paint}${this.strokeAttrs()}`;
    this.emit(`<text ${attrs}${this.matAttr()} ${paints}${fit} xml:space="preserve">${esc(String(text))}</text>`);
  }
  fillText(text: string, x: number, y: number, maxWidth?: number) { this.text(text, x, y, maxWidth, 'fill'); }
  strokeText(text: string, x: number, y: number, maxWidth?: number) { this.text(text, x, y, maxWidth, 'stroke'); }

  // ── pictures ──
  drawImage(img: unknown, ...a: number[]) {
    if (!inv(this.s.m) || !img) return;
    let href = this.pictures.get(img);
    let size: [number, number] | null = null;
    if (href === undefined) {
      const px = this.opts.pixels?.(img) ?? null;
      if (!px || !px.width || !px.height) { this.lossy.add('a picture whose pixels cannot be read'); return; }
      href = this.opts.id('ri');
      this.defs.push(`<image id="${href}" width="${px.width}" height="${px.height}" href="data:image/png;base64,${toBase64(pngFile(px.rgba, px.width, px.height))}"/>`);
      this.pictures.set(img, href);
      this.sizes.set(href, [px.width, px.height]);
    }
    size = this.sizes.get(href)!;
    const [iw, ih] = size;
    let sx = 0, sy = 0, sw = iw, sh = ih, dx: number, dy: number, dw = iw, dh = ih;
    if (a.length >= 8) [sx, sy, sw, sh, dx, dy, dw, dh] = a;
    else if (a.length >= 4) [dx, dy, dw, dh] = a;
    else [dx, dy] = a;
    if (!fin(sx, sy, sw, sh, dx!, dy!, dw, dh) || !sw || !sh || !dw || !dh) return;
    const whole = sx === 0 && sy === 0 && sw === iw && sh === ih;
    const smooth = this.s.imageSmoothingEnabled ? '' : ' style="image-rendering:pixelated"';
    const el = whole
      ? `<use href="#${href}" transform="translate(${n(dx!)} ${n(dy!)}) scale(${n(dw / iw)} ${n(dh / ih)})"${smooth}/>`
      : `<svg x="${n(dx!)}" y="${n(dy!)}" width="${n(Math.abs(dw))}" height="${n(Math.abs(dh))}" viewBox="${n(sx)} ${n(sy)} ${n(sw)} ${n(sh)}" preserveAspectRatio="none" overflow="hidden"><use href="#${href}"${smooth}/></svg>`;
    this.emit(`<g${this.matAttr()}>${el}</g>`);
  }
  private sizes = new Map<string, [number, number]>();

  // ── pixels: no vector form ──
  getImageData(_x: number, _y: number, w: number, h: number) { this.lossy.add('reading pixels back (getImageData)'); const W = Math.max(1, Math.abs(Math.round(w))), H = Math.max(1, Math.abs(Math.round(h))); return { width: W, height: H, data: new Uint8ClampedArray(W * H * 4), colorSpace: 'srgb' } as unknown as ImageData; }
  createImageData(w: number | ImageData, h?: number) { const W = typeof w === 'number' ? Math.max(1, Math.abs(Math.round(w))) : w.width, H = typeof w === 'number' ? Math.max(1, Math.abs(Math.round(h ?? 1))) : w.height; return { width: W, height: H, data: new Uint8ClampedArray(W * H * 4), colorSpace: 'srgb' } as unknown as ImageData; }
  putImageData() { this.lossy.add('writing pixels (putImageData)'); }
  getContextAttributes() { return { alpha: true, colorSpace: 'srgb', desynchronized: false, willReadFrequently: false }; }
  drawFocusIfNeeded() {}
  scrollPathIntoView() {}
  isContextLost() { return false; }
}

/**
 * One node's canvas drawing recorded as SVG: `draw` is called with the recording
 * context, while `Path2D` stands for the recorder's own (a path the node builds
 * is read back). Throws what the drawing throws.
 */
export function recordDrawing(draw: (ctx: CanvasRenderingContext2D) => void, opts: RecordOptions): SvgRecorder {
  const rec = new SvgRecorder(opts);
  const g = globalThis as { Path2D?: unknown };
  const had = Object.prototype.hasOwnProperty.call(g, 'Path2D'), before = g.Path2D;
  g.Path2D = RecordedPath;
  try { draw(rec as unknown as CanvasRenderingContext2D); }
  finally { if (had) g.Path2D = before; else delete g.Path2D; }
  return rec;
}
