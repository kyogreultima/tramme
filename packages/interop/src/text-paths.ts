// A text turned into paths (plan I7): each letter's outlines from the font file, as Tramme paths (a letter's
// holes as its other contours), at the place the preview's lines put it, so the shapes cover the text they
// replace. Read with opentype.js; quadratic curves turned into cubic ones.

import opentype from 'opentype.js';
import type { PathValue, Vec2 } from '@tramme/core';

const fonts = new WeakMap<Uint8Array, opentype.Font | null>();
function fontOf(data: Uint8Array): opentype.Font | null {
  if (fonts.has(data)) return fonts.get(data)!;
  let f: opentype.Font | null = null;
  try { f = opentype.parse(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer); if (!f.supported) f = null; } catch { f = null; }
  fonts.set(data, f);
  return f;
}

const r2 = (x: number) => Math.round(x * 100) / 100;

/** opentype's drawing commands as closed contours: lines and cubic curves, a quadratic one raised to a cubic */
export function contoursOf(commands: opentype.PathCommand[]): PathValue[] {
  const out: PathValue[] = [];
  let cur: { v: Vec2[]; i: Vec2[]; o: Vec2[] } | null = null;
  const last = () => cur!.v[cur!.v.length - 1];
  const close = () => {
    if (!cur || cur.v.length < 2) { cur = null; return; }
    // the closing point on the first: one vertex, the closing curve's tangent kept on it
    const a = cur.v[0], b = last();
    if (Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6) { cur.i[0] = cur.i[cur.i.length - 1]; cur.v.pop(); cur.i.pop(); cur.o.pop(); }
    const round = (l: Vec2[]) => l.map(([x, y]) => [r2(x), r2(y)] as Vec2);
    out.push({ v: round(cur.v), i: round(cur.i), o: round(cur.o), closed: true });
    cur = null;
  };
  for (const c of commands) {
    if (c.type === 'M') { close(); cur = { v: [[c.x, c.y]], i: [[0, 0]], o: [[0, 0]] }; }
    else if (!cur) continue;
    else if (c.type === 'L') { cur.v.push([c.x, c.y]); cur.i.push([0, 0]); cur.o.push([0, 0]); }
    else if (c.type === 'C') {
      const [px, py] = last();
      cur.o[cur.o.length - 1] = [c.x1 - px, c.y1 - py];
      cur.v.push([c.x, c.y]); cur.i.push([c.x2 - c.x, c.y2 - c.y]); cur.o.push([0, 0]);
    } else if (c.type === 'Q') {
      const [px, py] = last();
      cur.o[cur.o.length - 1] = [(2 / 3) * (c.x1 - px), (2 / 3) * (c.y1 - py)];
      cur.v.push([c.x, c.y]); cur.i.push([(2 / 3) * (c.x1 - c.x), (2 / 3) * (c.y1 - c.y)]); cur.o.push([0, 0]);
    } else if (c.type === 'Z') close();
  }
  close();
  return out;
}

/** one line as the preview lays it: its text and where its first letter starts, its baseline at y */
export interface LaidText { text: string; x: number; y: number; /** where each character starts from x, as the preview measures the line (its kerning and tracking): followed when given */ at?: number[] }
export interface LetterPaths { text: string; contours: PathValue[] }

/**
 * The letters of the lines in the font of `data`, each as its contours, kerned and tracked as the preview draws
 * them (`tracking` in ems); spaces left out. `baseline` as a canvas's textBaseline: where y is on each line. Null
 * when the font cannot be read.
 */
export function textToPaths(data: Uint8Array, lines: readonly LaidText[], o: { size: number; tracking?: number; baseline?: string }): LetterPaths[] | null {
  const font = fontOf(data);
  if (!font) return null;
  const scale = o.size / font.unitsPerEm, track = (o.tracking ?? 0) * o.size;
  const above = (font.ascender / (font.ascender - font.descender)) * o.size;
  const shift = o.baseline === 'top' ? above : o.baseline === 'middle' ? above - o.size / 2 : o.baseline === 'bottom' ? above - o.size : o.baseline === 'hanging' ? above * 0.8 : 0;
  const out: LetterPaths[] = [];
  for (const line of lines) {
    const glyphs = font.stringToGlyphs(line.text);
    // a glyph per character: each where the preview's line puts its character
    const measured = line.at && line.at.length === glyphs.length ? line.at : null;
    let x = line.x;
    glyphs.forEach((g, k) => {
      if (measured) x = line.x + measured[k];
      const contours = contoursOf(g.getPath(x, line.y + shift, o.size).commands);
      if (contours.length) out.push({ text: g.unicode !== undefined ? String.fromCodePoint(g.unicode) : '', contours });
      x += (g.advanceWidth ?? 0) * scale + (k + 1 < glyphs.length ? font.getKerningValue(g, glyphs[k + 1]) * scale : 0) + track;
    });
  }
  return out;
}

/** several contours as one path: the first, the others as its other contours */
export function onePath(contours: readonly PathValue[]): PathValue | null {
  if (!contours.length) return null;
  const [first, ...rest] = contours;
  return rest.length ? { ...first, contours: rest.map((c) => ({ v: c.v, i: c.i, o: c.o, closed: c.closed })) } : { ...first };
}
