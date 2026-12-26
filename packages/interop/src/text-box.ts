// A text set in a column, for the exports (plan I1): the same lines as the preview, from core's layoutTextBox,
// measured as the canvas measures them where the page gives a measure, estimated otherwise.

import { plainText, cachedMeasure, estimateLineWidth, isRuns, layoutTextBox, runsWidthBetween, type TextBox, type TextBoxProps, type TextRunStyle } from '@tramme/core';
import type { CodeDrawing } from './code-drawing.ts';

/** true when the text is set in a column, on a background, outlined or lined: its lines and boxes come from layoutTextBox */
export const isBoxText = (p: Record<string, unknown>) => (typeof p.width === 'number' && p.width > 0) || !!p.box || Number(p.padding ?? 0) > 0
  // outlines and lines on the letters (plan I2) are placed from the same layout
  || !!p.stroke || !!p.stroke2 || !!p.underline || !!p.strike || !!p.highlight || isRuns(p.text)
  // a list's items, indented, their marks in the margin (plan I14)
  || (!!p.list && p.list !== 'none')
  // columns and tab stops (plan I14)
  || Number(p.columns ?? 1) > 1 || plainText(p.text).includes('\t') || Number(p.dropCap ?? 0) >= 2;

/** the canvas's font for a text's settings, as the text layer sets it */
export const fontOf = (p: { italic?: boolean; weight: number; size: number }, family: string) => `${p.italic ? 'italic ' : ''}${Math.round(p.weight)} ${Number(p.size).toFixed(2)}px "${family}", sans-serif`;

/** a text's lines and boxes, measured with the page's measure (the preview's own widths) or the shared estimate */
export function exportedTextBox(p: TextBoxProps & { weight: number; italic?: boolean; tracking?: number }, family: string, code?: CodeDrawing, familyOf: (font: string) => string = () => family): TextBox {
  const tr = (p.tracking ?? 0) * p.size, font = fontOf(p, family), measure = code?.measure;
  const base = cachedMeasure(`${font}|${p.tracking ?? 0}|${measure ? 'page' : 'estimate'}`, (s: string) =>
    !s ? 0 : measure ? measure(font, s, `${tr}px`).width - tr : estimateLineWidth(s, p.size, p.weight, p.tracking ?? 0));
  // runs in several styles (plan I3): each piece measured in its own type
  const runs = isRuns(p.text) ? p.text : null;
  return layoutTextBox(p, (s, size) => base(s) * (size / p.size), runs ? (from, to, hyphen, size) => runsWidthBetween(runs, from, to, hyphen, (st, t) => runAdvanceOf(p, st, size, family, familyOf, code)(t), (st) => runTypeOf(p, st, size).tracking * runTypeOf(p, st, size).size) : undefined);
}

/** a run's type, from the layer's and the run's style, at the size the lines are set at */
export const runTypeOf = (p: { size: number; weight: number; italic?: boolean; tracking?: number; font?: string | null }, st: TextRunStyle, size: number) => ({
  size: size * (st.size ?? 1), weight: st.weight ?? p.weight, italic: st.italic ?? !!p.italic, tracking: st.tracking ?? p.tracking ?? 0, font: st.font !== undefined ? st.font : p.font ?? null,
});

/** how far a run's piece moves the pen in its own type, measured as the page measures it, estimated otherwise */
export function runAdvanceOf(p: Parameters<typeof runTypeOf>[0], st: TextRunStyle, size: number, family: string, familyOf: (font: string) => string, code?: CodeDrawing): (s: string) => number {
  const t = runTypeOf(p, st, size), fam = t.font ? familyOf(t.font) : family, font = fontOf(t, fam), tr = t.tracking * t.size, measure = code?.measure;
  return cachedMeasure(`${font}|${t.tracking}|${measure ? 'page' : 'estimate'}|adv`, (s: string) => (!s ? 0 : measure ? measure(font, s, `${tr}px`).width : estimateLineWidth(s, t.size, t.weight, t.tracking) + tr));
}
