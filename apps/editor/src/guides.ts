// Rulers, guides and the layout grid (plan K3): guides pulled from the rulers and kept in the composition (vertical
// at x, horizontal at y), moved, placed exactly, taken off when dragged back onto their ruler, locked; a grid of
// columns and gutters inside margins, with a square step. A render never draws them; the picture snaps to them.

import { pointer, type Composition, type Op, type TrammeDoc } from '@tramme/core';

export type GuideAxis = 'x' | 'y';
type Guides = NonNullable<Composition['guides']>;
type LayoutGrid = NonNullable<Composition['layoutGrid']>;

const r1 = (v: number) => Math.round(v * 10) / 10;

/** the composition's guides written anew (one change): an empty set taken off */
function guidesOp(doc: TrammeDoc, compId: string, next: Guides): Op[] {
  const c = doc.compositions[compId], path = pointer('compositions', compId, 'guides');
  const clean: Guides = { ...(next.x?.length ? { x: next.x } : {}), ...(next.y?.length ? { y: next.y } : {}), ...(next.locked ? { locked: true } : {}) };
  const empty = !clean.x && !clean.y && !clean.locked;
  if (empty) return c.guides ? [{ op: 'remove', path }] : [];
  return [{ op: c.guides ? 'replace' : 'add', path, value: clean }];
}

/** a guide added at `at` on an axis (kept within the frame), or nothing when one is already there */
export function addGuideOps(doc: TrammeDoc, compId: string, axis: GuideAxis, at: number): Op[] {
  const c = doc.compositions[compId], g = c.guides ?? {}, v = r1(Math.max(0, Math.min(axis === 'x' ? c.width : c.height, at)));
  if ((g[axis] ?? []).some((x) => Math.abs(x - v) < 0.05)) return [];
  return guidesOp(doc, compId, { ...g, [axis]: [...(g[axis] ?? []), v].sort((a, b) => a - b) });
}

/** a guide moved to `at`, or taken off when `at` is null or outside the frame (dragged back onto its ruler) */
export function moveGuideOps(doc: TrammeDoc, compId: string, axis: GuideAxis, index: number, at: number | null): Op[] {
  const c = doc.compositions[compId], g = c.guides ?? {}, list = [...(g[axis] ?? [])];
  if (index < 0 || index >= list.length) return [];
  const size = axis === 'x' ? c.width : c.height;
  if (at === null || at < 0 || at > size) list.splice(index, 1); else list[index] = r1(at);
  return guidesOp(doc, compId, { ...g, [axis]: list.sort((a, b) => a - b) });
}

/** the guides locked or not */
export const lockGuidesOps = (doc: TrammeDoc, compId: string, locked: boolean): Op[] => guidesOp(doc, compId, { ...(doc.compositions[compId].guides ?? {}), locked });
/** every guide taken off */
export const clearGuidesOps = (doc: TrammeDoc, compId: string): Op[] => guidesOp(doc, compId, { locked: doc.compositions[compId].guides?.locked });

/** the layout grid set (one change): its values clamped, a grid with nothing set taken off */
export function layoutGridOps(doc: TrammeDoc, compId: string, next: LayoutGrid): Op[] {
  const c = doc.compositions[compId], path = pointer('compositions', compId, 'layoutGrid');
  const n = (v: number | undefined, max: number) => (v === undefined || !Number.isFinite(v) || v <= 0 ? undefined : Math.min(max, Math.round(v)));
  const g: LayoutGrid = Object.fromEntries(Object.entries({ columns: n(next.columns, 48), gutter: n(next.gutter, c.width), margin: n(next.margin, c.width / 2), step: n(next.step, c.width) }).filter(([, v]) => v !== undefined));
  if (!Object.keys(g).length) return c.layoutGrid ? [{ op: 'remove', path }] : [];
  return [{ op: c.layoutGrid ? 'replace' : 'add', path, value: g }];
}

/** the columns of the layout grid, each [from, to] in x, inside the margins, the gutters between them */
export function gridColumns(c: Pick<Composition, 'width' | 'height' | 'layoutGrid'>): [number, number][] {
  const g = c.layoutGrid, n = g?.columns ?? 0;
  if (n < 1) return [];
  const m = g?.margin ?? 0, gut = g?.gutter ?? 0, w = (c.width - 2 * m - gut * (n - 1)) / n;
  if (w <= 0) return [];
  return Array.from({ length: n }, (_, i) => [m + i * (w + gut), m + i * (w + gut) + w] as [number, number]);
}

/** the lines the picture snaps to: the guides, the columns' edges and the margins, the step's lines */
export function gridLines(c: Pick<Composition, 'width' | 'height' | 'layoutGrid' | 'guides'>): { xs: number[]; ys: number[] } {
  const xs = [...(c.guides?.x ?? [])], ys = [...(c.guides?.y ?? [])];
  const m = c.layoutGrid?.margin ?? 0;
  for (const [a, b] of gridColumns(c)) xs.push(a, b);
  if (m > 0) ys.push(m, c.height - m);
  const step = c.layoutGrid?.step ?? 0;
  // the step's lines, when they are not too many to be of use
  if (step >= 4 && c.width / step <= 200 && c.height / step <= 200) {
    for (let x = step; x < c.width; x += step) xs.push(x);
    for (let y = step; y < c.height; y += step) ys.push(y);
  }
  return { xs: [...new Set(xs.map(r1))], ys: [...new Set(ys.map(r1))] };
}

/** the marks of a ruler: a labelled mark every `major` pixels of the composition, small ones between, never closer than 6 screen px */
export function rulerMarks(length: number, zoom: number): { at: number; label?: string }[] {
  const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];
  const major = steps.find((s) => s * zoom >= 60) ?? 5000, minor = steps.filter((s) => major % s === 0 && s < major).reverse().find((s) => s * zoom >= 6) ?? major;
  const out: { at: number; label?: string }[] = [];
  for (let v = 0; v <= length + 1e-6; v += minor) out.push(Math.abs(v % major) < 1e-6 ? { at: v, label: String(v) } : { at: v });
  return out;
}
