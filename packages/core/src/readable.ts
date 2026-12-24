// Colours that read (plan A3, C4): a colour of the document, its token resolved; what a composition is
// seen on; and the first of some named colours that stands out from a backdrop by a contrast ratio.

import { contrastRatio, isColor } from './color.ts';
import { tokenValue } from './props.ts';
import type { TrammeDoc } from './types.ts';

/** a colour of the document, its token resolved, or null when it reads as none */
export function colourOf(doc: TrammeDoc, v: unknown): string | null {
  try {
    const c = typeof v === 'string' && v.startsWith('@') ? tokenValue(doc.tokens, v) : v;
    return typeof c === 'string' && isColor(c) ? c : null;
  } catch { return null; }
}

/** what a composition is seen on: its background, black without one (an export without a background is transparent, played on black) */
export function backdropOf(doc: TrammeDoc, compId: string): string {
  return colourOf(doc, doc.compositions[compId]?.background) ?? '#000000';
}

/**
 * A colour that stands out from `against` (a colour or a token; the composition's backdrop when
 * absent) by `ratio` (3 for shapes, 4.5 for type): the first of the named colour tokens that does, else
 * any other colour token of the document that does, else `fallback` if it does, else white or
 * near-black, whichever reads. A token comes back as its reference (`@name`), so it follows the theme.
 */
export function readableColor(doc: TrammeDoc, compId: string, names: string[], ratio: number, fallback: string, against?: string): string {
  const back = (against !== undefined ? colourOf(doc, against) : null) ?? backdropOf(doc, compId);
  const reads = (c: string | null) => !!c && contrastRatio(c, back) >= ratio;
  for (const name of names) if (doc.tokens[name]?.type === 'color' && reads(colourOf(doc, `@${name}`))) return `@${name}`;
  const other = Object.entries(doc.tokens).find(([name, k]) => k.type === 'color' && reads(colourOf(doc, `@${name}`)));
  if (other) return `@${other[0]}`;
  if (reads(fallback)) return fallback;
  return contrastRatio('#FFFFFF', back) >= contrastRatio('#111111', back) ? '#FFFFFF' : '#111111';
}
