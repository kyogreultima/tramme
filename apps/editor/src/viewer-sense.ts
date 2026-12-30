// What a person sees at once that stills and contact sheets hide (plan R8): the picture left empty, a jump between
// two neighbouring frames that is not a cut, the same entrance used again and again. Pure figures on frames read
// small (luminance, 0 to 255) and on the document; the reading time and the voice over the music come from the
// checks that already measure them.

import type { TrammeDoc } from '@tramme/core';

/** a frame read small: its luminance, row by row */
export interface Luma { width: number; height: number; data: ArrayLike<number> }

/** the luminance of RGBA pixels */
export function lumaOf(px: { width: number; height: number; data: ArrayLike<number> }): Luma {
  const out = new Uint8Array(px.width * px.height);
  for (let i = 0; i < out.length; i++) out[i] = Math.round(0.2126 * px.data[i * 4] + 0.7152 * px.data[i * 4 + 1] + 0.0722 * px.data[i * 4 + 2]);
  return { width: px.width, height: px.height, data: out };
}

const GRID = 6;
/**
 * The share of the picture left empty: the cells of a 6 × 6 grid that are flat (little contrast inside) and of the
 * picture's most common tone, so a flat background reads empty and a flat shape on it does not. `where` names the
 * biggest empty band ("top", "bottom", "left", "right"), when a whole third is empty.
 */
export function emptiness(f: Luma): { share: number; where: 'top' | 'bottom' | 'left' | 'right' | null } {
  const cw = f.width / GRID, ch = f.height / GRID, cells: { mean: number; flat: boolean }[] = [];
  for (let gy = 0; gy < GRID; gy++) for (let gx = 0; gx < GRID; gx++) {
    let s = 0, s2 = 0, n = 0;
    for (let y = Math.floor(gy * ch); y < Math.floor((gy + 1) * ch); y++) for (let x = Math.floor(gx * cw); x < Math.floor((gx + 1) * cw); x++) { const v = f.data[y * f.width + x]; s += v; s2 += v * v; n++; }
    const mean = n ? s / n : 0, sd = n ? Math.sqrt(Math.max(0, s2 / n - mean * mean)) : 0;
    cells.push({ mean, flat: sd < 6 });
  }
  // the background: the tone most flat cells share
  const tones = new Map<number, number>();
  for (const c of cells) if (c.flat) tones.set(Math.round(c.mean / 12), (tones.get(Math.round(c.mean / 12)) ?? 0) + 1);
  const bg = [...tones].sort((a, b) => b[1] - a[1])[0]?.[0];
  const empty = cells.map((c) => c.flat && bg !== undefined && Math.abs(Math.round(c.mean / 12) - bg) <= 1);
  const share = empty.filter(Boolean).length / cells.length;
  const band = (cells: number[]) => cells.every((i) => empty[i]);
  const rows = (r: number[]) => r.flatMap((y) => Array.from({ length: GRID }, (_, x) => y * GRID + x));
  const cols = (c: number[]) => c.flatMap((x) => Array.from({ length: GRID }, (_, y) => y * GRID + x));
  const where = band(rows([0, 1])) ? 'top' : band(rows([GRID - 2, GRID - 1])) ? 'bottom' : band(cols([0, 1])) ? 'left' : band(cols([GRID - 2, GRID - 1])) ? 'right' : null;
  return { share, where };
}

/** how much two frames differ, 0 (the same) to 1: the mean of their difference */
export function frameDiff(a: Luma, b: Luma): number {
  let s = 0;
  const n = Math.min(a.data.length, b.data.length);
  for (let i = 0; i < n; i++) s += Math.abs(a.data[i] - b.data[i]);
  return n ? s / n / 255 : 0;
}

/**
 * The jumps of a film read at even steps: a difference between two neighbouring frames four times the ones on each
 * side of it, and at least 1.5 % of the picture, that is no cut (`cuts`: the times where a layer begins or ends,
 * within one step). A steady movement is no jump, however large. Each jump is the time of the second frame.
 */
export function jumps(times: number[], diffs: number[], cuts: number[], step: number): number[] {
  const out: number[] = [];
  diffs.forEach((d, i) => {
    const around = Math.max(diffs[i - 1] ?? 0, diffs[i + 1] ?? 0);
    if (d < 0.015 || d < 4 * around) return;
    const at = times[i + 1];
    if (cuts.some((c) => c > times[i] - step / 2 && c < at + step / 2)) return;
    out.push(at);
  });
  return out;
}

/** the times a layer begins or ends: the cuts a jump there is meant to be */
export function cutTimes(doc: TrammeDoc, compId: string): number[] {
  const c = doc.compositions[compId];
  if (!c) return [];
  return [...new Set(Object.values(c.layers).flatMap((l) => [l.in ?? 0, l.out ?? c.duration]).filter((x) => x > 0 && x < c.duration))];
}

/** each layer's entrance, by its kind: a motion of the transform or a motion effect */
export function entrances(doc: TrammeDoc, compId: string): Map<string, string[]> {
  const c = doc.compositions[compId], out = new Map<string, string[]>();
  if (!c) return out;
  for (const [id, l] of Object.entries(c.layers)) {
    let kind: string | undefined;
    for (const p of Object.values<unknown>((l.transform ?? {}) as Record<string, unknown>)) {
      for (const m of ((p as { $mod?: { type: string; role?: string; kind?: string }[] } | null)?.$mod ?? [])) if (m.type === 'motion' && m.role === 'in') kind ??= m.kind;
    }
    for (const e of (l.effects ?? []) as { id?: string; props?: { kind?: string } }[]) if (e.id === 'motion-in') kind ??= e.props?.kind;
    if (kind) out.set(kind, [...(out.get(kind) ?? []), id]);
  }
  return out;
}

/** the same entrance on most of the layers that have one: four of them or more, seven in ten or more */
export function repeatedEntrance(doc: TrammeDoc, compId: string): { kind: string; layers: string[]; of: number } | null {
  const all = entrances(doc, compId), of = [...all.values()].reduce((n, l) => n + l.length, 0);
  const [kind, layers] = [...all].sort((a, b) => b[1].length - a[1].length)[0] ?? [];
  return kind && layers.length >= 4 && layers.length / of >= 0.7 ? { kind, layers, of } : null;
}
