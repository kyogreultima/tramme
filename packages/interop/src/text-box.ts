// A text set in a column, for the exports (plan I1): the same lines as the preview, from core's layoutTextBox,
// measured as the canvas measures them where the page gives a measure, estimated otherwise.

import { cachedMeasure, estimateLineWidth, layoutTextBox, type TextBox, type TextBoxProps } from '@tramme/core';
import type { CodeDrawing } from './code-drawing.ts';

/** true when the text is set in a column, on a background, outlined or lined: its lines and boxes come from layoutTextBox */
export const isBoxText = (p: Record<string, unknown>) => (typeof p.width === 'number' && p.width > 0) || !!p.box || Number(p.padding ?? 0) > 0
  // outlines and lines on the letters (plan I2) are placed from the same layout
  || !!p.stroke || !!p.stroke2 || !!p.underline || !!p.strike || !!p.highlight;

/** the canvas's font for a text's settings, as the text layer sets it */
export const fontOf = (p: { italic?: boolean; weight: number; size: number }, family: string) => `${p.italic ? 'italic ' : ''}${Math.round(p.weight)} ${Number(p.size).toFixed(2)}px "${family}", sans-serif`;

/** a text's lines and boxes, measured with the page's measure (the preview's own widths) or the shared estimate */
export function exportedTextBox(p: TextBoxProps & { weight: number; italic?: boolean; tracking?: number }, family: string, code?: CodeDrawing): TextBox {
  const tr = (p.tracking ?? 0) * p.size, font = fontOf(p, family), measure = code?.measure;
  const base = cachedMeasure(`${font}|${p.tracking ?? 0}|${measure ? 'page' : 'estimate'}`, (s: string) =>
    !s ? 0 : measure ? measure(font, s, `${tr}px`).width - tr : estimateLineWidth(s, p.size, p.weight, p.tracking ?? 0));
  return layoutTextBox(p, (s, size) => base(s) * (size / p.size));
}
