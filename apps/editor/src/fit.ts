// Text measured and fitted for the recipes and dressings (plan C1): the document's font on a canvas
// when there is one, the checks' estimate otherwise, so what a recipe lays out is what the checks see.

import { estimateLineWidth, fitText, type Fitted, type TrammeDoc } from '@tramme/core';

/** the width of a text, measured with the document's font when a canvas is there, estimated otherwise */
export function measure(doc: TrammeDoc, text: string, size: number, weight: number, font: string | null): number {
  try {
    const g = document.createElement('canvas').getContext('2d')!;
    const family = font ? doc.assets[font]?.family || font : 'sans-serif';
    g.font = `${weight} ${size}px "${family}", sans-serif`;
    return g.measureText(text).width;
  } catch { return estimateLineWidth(text, size, weight); }
}

/** the estimate of how far the descenders (g, j, p, q, y) go below the baseline, as a fraction of the size, when nothing measures */
export const DESCENT = 0.26;

/**
 * How far the descenders go below the baseline at this size (plan C3): the font's own descent, measured
 * with the document's font when a canvas is there (the font box, or the ink of "gjpqy" when the box is
 * not reported), the estimate otherwise.
 */
export function descent(doc: TrammeDoc, size: number, weight: number, font: string | null): number {
  try {
    const g = document.createElement('canvas').getContext('2d')!;
    const family = font ? doc.assets[font]?.family || font : 'sans-serif';
    g.font = `${weight} ${size}px "${family}", sans-serif`;
    g.textBaseline = 'alphabetic';
    const m = g.measureText('gjpqy');
    const d = Math.max(m.fontBoundingBoxDescent || 0, m.actualBoundingBoxDescent || 0);
    return d > 0 ? d : size * DESCENT;
  } catch { return size * DESCENT; }
}

/**
 * A text sized and broken to fit a width (fitText, plan C1), measured with the document's font when a
 * canvas is there, with the checks' estimate otherwise: balanced lines, then smaller down to `min`, then
 * an ellipsis.
 */
export function fit(doc: TrammeDoc, text: string, o: { width: number; lines?: number; max: number; min: number; weight: number; font: string | null; tracking?: number }): Fitted {
  return fitText(text, { width: o.width, lines: o.lines, max: o.max, min: o.min, weight: o.weight, tracking: o.tracking, measure: (s, size) => measure(doc, s, size, o.weight, o.font) + (o.tracking ?? 0) * size * Math.max(0, [...s].length - 1) });
}
