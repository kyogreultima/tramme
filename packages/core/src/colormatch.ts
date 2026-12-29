// Matching the look of a shot to another's: the mean and the spread of each
// colour in a picture, and the colour wheels (fx.wheels: lift, gamma, gain)
// that bring one picture's to the other's. The wheels stay the effect's own
// properties, visible and editable: nothing is baked into the footage.

export interface LookStats {
  /** each colour's average, 0 to 1 */
  mean: [number, number, number];
  /** each colour's standard deviation */
  std: [number, number, number];
  /** the brightness under which 98 % of the pixels fall (the highlights), when it was measured */
  high?: number;
}

/** the properties of fx.wheels */
export interface WheelsParams {
  lift: [number, number];
  liftLevel: number;
  gamma: [number, number];
  gammaLevel: number;
  gain: [number, number];
  gainLevel: number;
}

type Rgb = [number, number, number];
const LUMA: Rgb = [0.2126, 0.7152, 0.0722];
const dot = (a: Rgb, b: Rgb) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** the mean and the spread of each colour of RGBA pixels (bytes), the transparent ones left out */
export function lookStatsOf(rgba: ArrayLike<number>): LookStats {
  const sum = [0, 0, 0], sq = [0, 0, 0], bins = new Uint32Array(256);
  let n = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] === 0) continue;
    for (let c = 0; c < 3; c++) { const v = rgba[i + c] / 255; sum[c] += v; sq[c] += v * v; }
    bins[Math.min(255, Math.round(rgba[i] * LUMA[0] + rgba[i + 1] * LUMA[1] + rgba[i + 2] * LUMA[2]))]++;
    n++;
  }
  if (!n) return { mean: [0, 0, 0], std: [0, 0, 0] };
  const mean = sum.map((s) => s / n) as Rgb;
  let seen = 0, high = 255;
  for (let b = 0; b < 256; b++) { seen += bins[b]; if (seen >= n * 0.98) { high = b; break; } }
  return { mean, std: sq.map((s, c) => Math.sqrt(Math.max(0, s / n - mean[c] * mean[c]))) as Rgb, high: high / 255 };
}

/** a wheel's colour: its hue at full saturation made neutral in brightness, times its amount (the effect's own `tint`) */
function tint(w: [number, number]): Rgb {
  const k = Math.min(Math.hypot(w[0], w[1]), 1);
  if (k <= 0) return [0, 0, 0];
  const h = Math.atan2(w[1], w[0]) / (2 * Math.PI);
  const c = [0, 4, 2].map((o) => { const x = h * 6 + o; return clamp(Math.abs(x - 6 * Math.floor(x / 6) - 3) - 1, 0, 1); }) as Rgb;
  const y = dot(c, LUMA);
  return [(c[0] - y) * k, (c[1] - y) * k, (c[2] - y) * k];
}

/** a colour through the wheels, as the effect's shader does it */
export function wheelsApply(c: Rgb, p: WheelsParams): Rgb {
  const lt = tint(p.lift), gt = tint(p.gain), mt = tint(p.gamma);
  return c.map((v, i) => {
    const lift = p.liftLevel + lt[i] * 0.25, gain = 1 + p.gainLevel + gt[i] * 0.5, gamma = Math.max(0.05, 1 + p.gammaLevel + mt[i] * 0.5);
    return Math.pow(clamp(gain * (v + lift * (1 - v)), 0, 1), 1 / gamma);
  }) as Rgb;
}

/** the wheel position whose tint is closest to a colour offset that has no brightness in it (the amount cut at the wheel's edge) */
function wheelFor(chroma: Rgb): [number, number] {
  let best = 0, bestScore = 0, bestK = 0;
  for (let i = 0; i < 720; i++) {
    const a = (i / 720) * 2 * Math.PI, u = tint([Math.cos(a), Math.sin(a)]), uu = dot(u, u), vu = dot(chroma, u);
    if (uu < 1e-12 || vu <= 0) continue;
    // the residual of v − k·u is smallest where (v·u)² / |u|² is greatest
    const score = (vu * vu) / uu;
    if (score > bestScore) { bestScore = score; best = a; bestK = vu / uu; }
  }
  const k = clamp(bestK, 0, 1);
  return k > 0 ? [+(Math.cos(best) * k).toFixed(4), +(Math.sin(best) * k).toFixed(4)] : [0, 0];
}

/** a colour offset split into its brightness and the colour left */
function split(v: Rgb): { level: number; chroma: Rgb } {
  const level = dot(v, LUMA);
  return { level, chroma: [v[0] - level, v[1] - level, v[2] - level] };
}

/** how far the brightness of a shot is moved toward the reference's, at most: the rest of a gap is what each shows (a sky, a dark tree), not its camera */
const MAX_LEVEL_SHIFT = 0.1;
/** how much its contrast is changed, at most, for the same reason */
const CONTRAST_RANGE: [number, number] = [0.8, 1.25];
/** how far black itself moves, at most: a lifted or tinted black is the first thing a matched shot gives away */
const MAX_BLACK_SHIFT = 0.05;

/**
 * The wheels that bring a shot's look to a reference's: for each colour the
 * line y = a·x + b that sends the shot's mean and spread to the reference's,
 * read as gain and lift (gain·(x + lift·(1 − x))), then split into a brightness
 * (the level) and a colour (the wheel). Gamma is left alone. A look too far to
 * reach is brought as near as the wheels go.
 *
 * The colour of each channel against the brightness (a camera's cast) is
 * matched whole. The brightness and the contrast are moved only so far
 * (MAX_LEVEL_SHIFT, CONTRAST_RANGE): two angles of one scene show different
 * things, and matching their spread whole lifts the blacks of the darker one.
 */
export function matchGrade(ref: LookStats, src: LookStats): WheelsParams {
  const gain: Rgb = [1, 1, 1], lift: Rgb = [0, 0, 0];
  const refY = dot(ref.mean, LUMA), srcY = dot(src.mean, LUMA), refS = dot(ref.std, LUMA), srcS = dot(src.std, LUMA);
  const contrast = srcS > 1e-4 && refS > 1e-4 ? clamp(refS / srcS, ...CONTRAST_RANGE) : 1;
  const level = srcY + clamp(refY - srcY, -MAX_LEVEL_SHIFT, MAX_LEVEL_SHIFT);
  for (let c = 0; c < 3; c++) {
    // each channel spread against the brightness as the reference's is, the whole contrast within its range
    const rel = src.std[c] > 1e-4 && ref.std[c] > 1e-4 && srcS > 1e-4 && refS > 1e-4 ? (ref.std[c] / refS) / (src.std[c] / srcS) : 1;
    const target = level + (ref.mean[c] - refY), a0 = contrast * rel;
    // black stays near black (MAX_BLACK_SHIFT): what the line asks beyond it goes into the channel's gain, its mean still sent where it should
    const b = clamp(target - a0 * src.mean[c], -MAX_BLACK_SHIFT, MAX_BLACK_SHIFT), a = src.mean[c] > 1e-4 ? (target - b) / src.mean[c] : a0;
    gain[c] = Math.max(0.05, a + b);
    lift[c] = b / gain[c];
  }
  const g = split([gain[0] - 1, gain[1] - 1, gain[2] - 1]), l = split(lift);
  const round = (x: number) => +x.toFixed(4) || 0;
  return {
    lift: wheelFor(l.chroma.map((x) => x / 0.25) as Rgb),
    liftLevel: round(clamp(l.level, -0.5, 0.5)),
    gamma: [0, 0],
    gammaLevel: 0,
    gain: wheelFor(g.chroma.map((x) => x / 0.5) as Rgb),
    gainLevel: round(clamp(g.level, -1, 1)),
  };
}

/** the brightness an automatic correction brings a shot's average towards (plan N7): a middle grey, a little under half */
export const AUTO_GREY = 0.42;
/** the brightest the highlights may become: they are never pushed into white */
const HIGH_CEILING = 0.96;

/**
 * Automatic white and exposure for one shot (plan N7): the wheels that make its colours neutral on average (the
 * mean of each colour brought to the brightness: no cast) and bring its brightness towards a middle grey, within
 * matchGrade's limits, never pushing its highlights into white. A shot can be corrected alone, then its wheels
 * changed in the grading as any others.
 */
export function autoGrade(src: LookStats): WheelsParams {
  const y = dot(src.mean, LUMA), sy = dot(src.std, LUMA);
  // the brightness wished for, held so that the highlights stay under the ceiling
  let target = clamp(AUTO_GREY, y - MAX_LEVEL_SHIFT, y + MAX_LEVEL_SHIFT);
  if (src.high !== undefined && src.high > 0 && y > 1e-4 && target > y) target = Math.min(target, Math.max(y, y * (HIGH_CEILING / Math.max(src.high, 1e-4))));
  const ref: LookStats = { mean: [target, target, target], std: [sy, sy, sy] };
  return matchGrade(ref, { ...src, std: src.std.map((v) => (v > 1e-4 ? v : sy)) as Rgb });
}
