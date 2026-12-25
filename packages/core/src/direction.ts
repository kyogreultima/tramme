// Writing from right to left (plan I11): which way a text runs (by its letters, or by the project's language), the
// alignments "start" and "end" made left or right by it, and a canvas drawn in a mirror whose writing stays
// readable, so a module laid out for the left lays itself out for the right.

/** languages written from right to left */
export const RTL_LANGS = /^(ar|he|iw|fa|ur|yi|ps|sd|ug|dv|ckb)\b/i;
/** the letters of the scripts written from right to left (Hebrew, Arabic, Syriac, Thaana, N'Ko and their forms) */
const RTL_LETTER = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/u;
const STRONG = /[\p{L}]/u;

/** whether a text's first letter that has a direction runs from right to left */
export function startsRtl(text: string): boolean {
  for (const ch of text) if (STRONG.test(ch)) return RTL_LETTER.test(ch);
  return false;
}

export type Direction = 'auto' | 'ltr' | 'rtl';

/** which way a text runs: as asked, or (auto) by its first letter, then by the project's language */
export function textDirection(asked: Direction | undefined, text: string, lang?: string): 'ltr' | 'rtl' {
  if (asked === 'ltr' || asked === 'rtl') return asked;
  for (const ch of text) if (STRONG.test(ch)) return RTL_LETTER.test(ch) ? 'rtl' : 'ltr';
  return lang && RTL_LANGS.test(lang) ? 'rtl' : 'ltr';
}

/** a module's direction: as asked, or (auto) the project's language's */
export const layoutDirection = (asked: Direction | undefined, lang?: string): 'ltr' | 'rtl' => (asked === 'ltr' || asked === 'rtl' ? asked : lang && RTL_LANGS.test(lang) ? 'rtl' : 'ltr');

/** an alignment on the page: start and end are left and right from left to right, right and left from right to left */
export function physicalAlign(align: string, dir: 'ltr' | 'rtl'): 'left' | 'center' | 'right' {
  if (align === 'start') return dir === 'rtl' ? 'right' : 'left';
  if (align === 'end') return dir === 'rtl' ? 'left' : 'right';
  return align === 'center' || align === 'right' ? align : 'left';
}

const FLIP_ALIGN: Record<string, CanvasTextAlign> = { left: 'right', right: 'left', start: 'end', end: 'start', center: 'center' };

/**
 * A canvas that draws in a mirror around x = cx: shapes and positions land on the other side, while each text is
 * written the right way round where its mirrored anchor falls (its alignment swapped, so it keeps its side of that
 * anchor, and read from the right), and each picture keeps its face in its mirrored box. For a module laid out for
 * the left, drawn for a language written from the right. The caller saves the canvas before and restores it after.
 */
export function mirrorCanvas(ctx: CanvasRenderingContext2D, cx = 0): CanvasRenderingContext2D {
  ctx.translate(2 * cx, 0);
  ctx.scale(-1, 1);
  const text = (kind: 'fillText' | 'strokeText') => (s: string, x: number, y: number, max?: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(-1, 1);
    const align = ctx.textAlign;
    ctx.textAlign = FLIP_ALIGN[align] ?? align;
    if ('direction' in ctx) ctx.direction = 'rtl';
    if (max === undefined) ctx[kind](s, 0, 0); else ctx[kind](s, 0, 0, max);
    ctx.restore();
    ctx.textAlign = align;
  };
  // a picture flipped back inside its own box: drawImage(img, x, y[, w, h]) or (img, sx, sy, sw, sh, x, y, w, h)
  const image = (img: CanvasImageSource, ...a: number[]) => {
    const size = img as { width?: number | { baseVal?: { value: number } }; height?: number };
    const natural = typeof size.width === 'number' ? size.width : 0;
    const [x, y, w, h] = a.length >= 8 ? a.slice(4) : [a[0], a[1], a[2] ?? natural, a[3] ?? (size.height as number)];
    ctx.save();
    ctx.translate(x + w, 0);
    ctx.scale(-1, 1);
    if (a.length >= 8) ctx.drawImage(img, a[0], a[1], a[2], a[3], 0, y, w, h); else ctx.drawImage(img, 0, y, w, h);
    ctx.restore();
  };
  return new Proxy(ctx, {
    get(target, key) {
      if (key === 'fillText' || key === 'strokeText') return text(key);
      if (key === 'drawImage') return image;
      const v = (target as unknown as Record<string | symbol, unknown>)[key];
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
    set(target, key, value) { (target as unknown as Record<string | symbol, unknown>)[key] = value; return true; },
  });
}
