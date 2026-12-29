// A music fitted to the length of a film (plan M6): cut at its bars, a part
// of it looped, or its intro and its ending kept with the middle cut or
// looped to fit. Every join falls on the first beat of a bar, the two
// pieces crossed there over a few hundredths of a second, and the whole
// lasts exactly the film's length. Three versions, to listen to and pick.

/** what the plans read of a music's analysis (file seconds) */
export interface FitSource { duration: number; downbeats: readonly number[]; sections: readonly { t: number; level: number }[] }

/** a stretch of the file, played from `from` to `to` (file seconds) */
export interface FitPiece { from: number; to: number }

export type FitKind = 'cut' | 'loop' | 'edges' | 'end';
export interface FitPlan {
  kind: FitKind;
  pieces: FitPiece[];
  /** the crossfade at each join (s), centred on the bar */
  cross: number;
  /** a fade at the very start (the intro started later) and at the very end (the music stopped before its end), s */
  fadeIn: number;
  fadeOut: number;
  /** seconds of the file left out, and how many times a part is played again */
  removed: number;
  repeats: number;
}

const near = (a: number, b: number, e = 1e-6) => Math.abs(a - b) <= e;

/** the bars of the music, or a grid of 2 s with no steady pulse */
function gridOf(src: FitSource): number[] {
  const g = src.downbeats.filter((t) => t > 0.05 && t < src.duration - 0.05);
  if (g.length >= 4) return [...g];
  return Array.from({ length: Math.max(0, Math.floor(src.duration / 2) - 1) }, (_, i) => (i + 1) * 2);
}

/** how long the pieces last end to end, crossed at each join */
export const planLength = (p: Pick<FitPlan, 'pieces' | 'cross'>): number => p.pieces.reduce((s, x) => s + (x.to - x.from), 0) - p.cross * Math.max(0, p.pieces.length - 1);

/** where each piece starts in the film, from 0 */
export function placements(p: Pick<FitPlan, 'pieces' | 'cross'>): number[] {
  const at: number[] = [];
  let t = 0;
  for (const x of p.pieces) { at.push(t); t += x.to - x.from - p.cross; }
  return at;
}

/**
 * Pieces cut at bars `cuts` (pairs of an end bar and the bar the next piece
 * starts from), each join's crossfade centred on its bars.
 */
function joined(starts: number, ends: number, jumps: [number, number][], cross: number, duration: number): FitPiece[] {
  const pieces: FitPiece[] = [];
  let from = starts;
  for (const [end, next] of jumps) {
    pieces.push({ from, to: Math.min(duration, end + cross / 2) });
    from = Math.max(0, next - cross / 2);
  }
  pieces.push({ from, to: ends });
  return pieces;
}

/** the plan made exactly `target` long: the extra taken off its end (faded) or off its start (the intro starting later, faded in) */
function exact(plan: FitPlan, target: number, at: 'end' | 'start'): FitPlan {
  const over = planLength(plan) - target;
  if (over <= 1e-4) return plan;
  const pieces = plan.pieces.map((x) => ({ ...x }));
  if (at === 'end') {
    pieces.at(-1)!.to -= over;
    return { ...plan, pieces, fadeOut: Math.min(2, Math.max(0.5, pieces.at(-1)!.to - pieces.at(-1)!.from) / 2) };
  }
  pieces[0].from += over;
  return { ...plan, pieces, fadeIn: over > 0.02 ? Math.min(0.4, (pieces[0].to - pieces[0].from) / 2) : 0 };
}

/** the loudest stretch between two section changes (two bars at least), or the middle four bars */
function chorus(src: FitSource, grid: number[]): [number, number] {
  const marks = [0, ...src.sections.map((s) => s.t), src.duration];
  let best: [number, number] | null = null, level = -1;
  for (let i = 0; i < src.sections.length; i++) {
    const a = src.sections[i].t, b = marks[i + 2];
    const inGrid = grid.filter((g) => g >= a - 1e-3 && g <= b + 1e-3);
    if (inGrid.length >= 3 && src.sections[i].level > level) { level = src.sections[i].level; best = [inGrid[0], inGrid.at(-1)!]; }
  }
  if (best) return best;
  const mid = Math.max(0, Math.floor(grid.length / 2) - 2);
  return [grid[mid], grid[Math.min(grid.length - 1, mid + 4)]];
}

/** the music played up to bar q, then from p to q again `n` times, then on from q to its end */
function looped(src: FitSource, p: number, q: number, n: number, cross: number): FitPiece[] {
  return joined(0, src.duration, Array.from({ length: n }, () => [q, p] as [number, number]), cross, src.duration);
}

/**
 * Up to three ways to make the music last `target` seconds: cut at bars,
 * loop its strongest part (or, when it is long, end it at a bar), and keep
 * its intro and ending with the middle cut or looped; each exactly `target`.
 */
export function fitMusicPlans(src: FitSource, target: number): FitPlan[] {
  const L = src.duration, grid = gridOf(src);
  const bar = grid.length > 1 ? (grid.at(-1)! - grid[0]) / (grid.length - 1) : 2;
  const cross = +Math.min(0.08, bar / 8).toFixed(3);
  const base = (kind: FitKind, pieces: FitPiece[], repeats = 0): FitPlan => ({ kind, pieces, cross, fadeIn: 0, fadeOut: 0, removed: 0, repeats });
  const plans: FitPlan[] = [];
  const sectionAt = (t: number) => src.sections.some((s) => near(s.t, t, 0.05));
  if (target <= 0.5 || !grid.length) return plans;
  if (near(L, target, 0.02)) return [base('cut', [{ from: 0, to: L }])];

  if (L > target) {
    // 1. a stretch of whole bars taken out, around the middle, at section changes where it can
    let pick: [number, number] | null = null, cost = Infinity;
    for (const x of grid) for (const y of grid) {
      if (y <= x) continue;
      const len = x + (L - y) - cross;
      if (len < target - 1e-3) continue;
      const c = (len - target) * 4 + Math.abs((x + y) / 2 - L / 2) / L + (sectionAt(x) ? -0.3 : 0) + (sectionAt(y) ? -0.3 : 0);
      if (c < cost) { cost = c; pick = [x, y]; }
    }
    if (pick) { const p = exact(base('cut', joined(0, L, [pick], cross, L)), target, 'end'); plans.push({ ...p, removed: pick[1] - pick[0] }); }
    // 2. ended at a bar at or after the film's end, faded out
    const end = grid.find((g) => g >= target) ?? L;
    plans.push(exact(base('end', [{ from: 0, to: end }]), target, 'end'));
  } else {
    // 1. the strongest part looped as often as needed, the end faded at the film's end
    const [p, q] = chorus(src, grid), span = q - p - cross;
    if (span > 0.5) {
      const n = Math.max(1, Math.ceil((target - L) / span));
      plans.push(exact(base('loop', looped(src, p, q, n, cross), n), target, 'end'));
    }
    // 2. the whole music again from its first bar, as a song played twice, cut at bars to fit
    const all = grid.at(-1)! - grid[0] - cross;
    if (all > 0.5) {
      const n = Math.max(1, Math.ceil((target - L) / all));
      plans.push(exact(base('cut', looped(src, grid[0], grid.at(-1)!, n, cross), n), target, 'end'));
    }
  }

  // 3. the intro and the ending kept, the middle cut or looped to fit
  const first = src.sections.find((s) => s.t > 0.5 && s.t < L * 0.4)?.t ?? grid[Math.min(grid.length - 1, 3)];
  const last = [...src.sections].reverse().find((s) => s.t > L * 0.6 && s.t < L - 1)?.t ?? grid[Math.max(0, grid.length - 5)];
  if (last > first) {
    const middle = target - first - (L - last);
    let plan: FitPlan | null = null;
    if (middle <= cross) {
      // too short for the middle: the intro shortened at a bar, the ending whole
      const x = [...grid].reverse().find((g) => g <= first && g + (L - last) - cross >= target) ?? grid.find((g) => g + (L - last) - cross >= target);
      if (x !== undefined && x < last) plan = base('edges', joined(0, L, [[x, last]], cross, L));
    } else if (last - first >= middle) {
      // the middle cut: from the intro on, as far as needed, then the ending
      const y = grid.find((g) => g >= first + middle + cross && g <= last);
      if (y !== undefined) plan = { ...base('edges', joined(0, L, [[y, last]], cross, L)), removed: last - y };
    } else {
      // the middle looped
      const span = last - first - cross, n = Math.ceil((middle - (last - first)) / Math.max(0.5, span));
      plan = base('edges', joined(0, L, [...Array.from({ length: n }, () => [last, first] as [number, number])], cross, L), n);
    }
    if (plan) plans.push(exact(plan, target, 'start'));
  }

  // the same plan twice is one
  const seen = new Set<string>();
  return plans.filter((p) => {
    const key = p.pieces.map((x) => `${x.from.toFixed(2)}-${x.to.toFixed(2)}`).join(',');
    if (seen.has(key) || Math.abs(planLength(p) - target) > 0.01) return false;
    seen.add(key);
    return true;
  }).slice(0, 3);
}
