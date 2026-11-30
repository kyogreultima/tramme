// Where the lines of text of a picture are, from the probability map a DB
// text detector gives (PaddleOCR's post-processing, without its polygons: the
// checks need boxes). Pure: the editor runs the network, this reads its map.

import type { Rect } from './registry.ts';

/** the side a picture is read at: its long side brought to the adapter's, both sides a multiple of 32 */
export function readSize(width: number, height: number, long: number): [number, number] {
  const k = long / Math.max(width, height);
  const side = (x: number) => Math.max(32, Math.round((x * k) / 32) * 32);
  return [side(width), side(height)];
}

/**
 * The lines of a probability map (DB's post-processing): the pixels above
 * `thresh` joined into regions (8 neighbours), a region kept when its mean
 * probability reaches `box` and it is at least `min` pixels on its short
 * side, then grown by the margin DB shrank it by (its area times `unclip` over
 * its perimeter). In fractions of the map.
 */
export function linesOf(prob: ArrayLike<number>, w: number, h: number, a: { thresh: number; box: number; unclip: number }, min = 3): Rect[] {
  const seen = new Uint8Array(w * h), out: Rect[] = [], stack: number[] = [];
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || prob[start] <= a.thresh) continue;
    let x0 = w, y0 = h, x1 = -1, y1 = -1, sum = 0, n = 0;
    seen[start] = 1; stack.push(start);
    while (stack.length) {
      const i = stack.pop()!, x = i % w, y = (i - x) / w;
      sum += prob[i]; n++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy, j = ny * w + nx;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || seen[j] || prob[j] <= a.thresh) continue;
        seen[j] = 1; stack.push(j);
      }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    if (Math.min(bw, bh) < min || sum / n < a.box) continue;
    const grow = (n * a.unclip) / (2 * (bw + bh));
    const gx0 = Math.max(0, x0 - grow), gy0 = Math.max(0, y0 - grow), gx1 = Math.min(w, x1 + 1 + grow), gy1 = Math.min(h, y1 + 1 + grow);
    out.push({ x: gx0 / w, y: gy0 / h, w: (gx1 - gx0) / w, h: (gy1 - gy0) / h });
  }
  return out;
}

/** the characters a recognizer reads, from its inference.yml (PaddleOCR's `character_dict`, one YAML item a line) */
export function charactersOf(yml: string): string[] {
  const at = yml.indexOf('character_dict:');
  if (at < 0) return [];
  const out: string[] = [];
  for (const line of yml.slice(at).split(/\r?\n/).slice(1)) {
    const m = /^\s*- (.*)$/.exec(line);
    if (!m) break;
    let v = m[1];
    if (v.startsWith("'") && v.endsWith("'") && v.length >= 2) v = v.slice(1, -1).replace(/''/g, "'");
    else if (v.startsWith('"') && v.endsWith('"') && v.length >= 2) { try { v = JSON.parse(v) as string; } catch { v = v.slice(1, -1); } }
    out.push(v);
  }
  return out;
}

/**
 * What a CTC recognizer read (PaddleOCR's CTCLabelDecode, greedy): the most
 * likely class of each step, the blanks (class 0) and the repeats dropped,
 * class k read as `chars[k - 1]` and the last class as a space. With the mean
 * probability of the characters kept.
 */
export function readCtc(probs: ArrayLike<number>, steps: number, classes: number, chars: string[]): { text: string; score: number } {
  let text = '', sum = 0, n = 0, last = -1;
  for (let s = 0; s < steps; s++) {
    let best = 0, p = -Infinity;
    for (let c = 0; c < classes; c++) { const v = probs[s * classes + c]; if (v > p) { p = v; best = c; } }
    if (best !== 0 && best !== last) { text += best - 1 < chars.length ? chars[best - 1] : ' '; sum += p; n++; }
    last = best;
  }
  return { text: text.trim(), score: n ? sum / n : 0 };
}

/** a line read as words: two different letters or digits at least, read with confidence (a shape the detector took for text, such as a row of round lights read "000", reads as noise) */
export const isWords = (r: { text: string; score: number }, min = 0.93) => new Set(r.text.toLowerCase().match(/[\p{L}\p{N}]/gu) ?? []).size >= 2 && r.score >= min;
