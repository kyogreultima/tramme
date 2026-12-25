// Text as outlines (plan D16): the letters of a font file drawn as paths, so
// an SVG shows the text as it should without carrying the font (lighter, and
// nothing to license). Laid out as the SVG export lays its text: one baseline
// per line from y = 0, aligned on x = 0, kerning and tracking applied.

import opentype from 'opentype.js';

const fonts = new WeakMap<Uint8Array, opentype.Font | null>();

function fontOf(data: Uint8Array): opentype.Font | null {
  if (fonts.has(data)) return fonts.get(data)!;
  let f: opentype.Font | null = null;
  try {
    const buf = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
    f = opentype.parse(buf);
    if (!f.supported) f = null;
  } catch { f = null; }
  fonts.set(data, f);
  return f;
}

export interface OutlineLayout {
  size: number;
  align?: 'left' | 'center' | 'right' | string;
  /** extra space after each letter, in ems */
  tracking?: number;
  /** distance between baselines, in sizes */
  lineHeight?: number;
  /** where y = 0 is, as a canvas's textBaseline: the first line's baseline (alphabetic), or the top, middle or bottom of its em box */
  baseline?: string;
}

/** the path data of the lines in the font of `data` (TrueType, OpenType or WOFF), or null when the font cannot be read */
export function textOutline(data: Uint8Array, lines: string[], o: OutlineLayout): string | null {
  const font = fontOf(data);
  if (!font) return null;
  const scale = o.size / font.unitsPerEm, track = (o.tracking ?? 0) * o.size, step = (o.lineHeight ?? 1.2) * o.size;
  // the em box split as the font's ascender and descender split it
  const above = font.ascender / (font.ascender - font.descender) * o.size;
  const shift = o.baseline === 'top' ? above : o.baseline === 'middle' ? above - o.size / 2 : o.baseline === 'bottom' ? above - o.size : 0;
  let d = '';
  lines.forEach((line, row) => {
    const glyphs = font.stringToGlyphs(line);
    const advances = glyphs.map((g, i) => (g.advanceWidth ?? 0) * scale + (i + 1 < glyphs.length ? font.getKerningValue(g, glyphs[i + 1]) * scale : 0) + track);
    const width = advances.reduce((a, b) => a + b, 0) - (glyphs.length ? track : 0);
    let x = o.align === 'center' ? -width / 2 : o.align === 'right' ? -width : 0;
    const y = row * step + shift;
    glyphs.forEach((g, i) => {
      d += g.getPath(x, y, o.size).toPathData(3);
      x += advances[i];
    });
  });
  return d;
}

/** whether the font of `data` is variable (its outlines come at its default instance) */
export function isVariableFont(data: Uint8Array): boolean {
  return !!(fontOf(data)?.tables as { fvar?: unknown } | undefined)?.fvar;
}
