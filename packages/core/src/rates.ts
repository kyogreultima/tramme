// Frame rates as cameras record them (plan N3): 23.976, 29.97 and 59.94 are
// 24000/1001, 30000/1001 and 60000/1001 exactly, kept so in the document so
// a frame's time is its number over the rate and an hour stays in step; the
// timecode counts frames at the nominal rate (24, 30, 60), dropping frame
// numbers at the minutes (drop frame) to follow the clock when asked.

/** the rates offered, with how they are written */
export const FRAME_RATES: readonly { fps: number; label: string }[] = [
  { fps: 24000 / 1001, label: '23.976' }, { fps: 24, label: '24' }, { fps: 25, label: '25' },
  { fps: 30000 / 1001, label: '29.97' }, { fps: 30, label: '30' }, { fps: 50, label: '50' },
  { fps: 60000 / 1001, label: '59.94' }, { fps: 60, label: '60' },
];

const NTSC = [24, 30, 48, 60, 120];

/** a rate given as a camera or a person writes it (29.97, 23.98, 59.94…) brought to its exact value; any other as it is */
export function exactRate(fps: number): number {
  if (!(fps > 0)) return fps;
  for (const n of NTSC) if (Math.abs(fps - (n * 1000) / 1001) < 0.006) return (n * 1000) / 1001;
  return fps;
}

/** the rate as a fraction, for the files' headers: 30000/1001, or 25/1 */
export function rateFraction(fps: number): [number, number] {
  const e = exactRate(fps);
  for (const n of NTSC) if (e === (n * 1000) / 1001) return [n * 1000, 1001];
  if (Number.isInteger(e)) return [e, 1];
  return [Math.round(e * 1000), 1000];
}

/** the fraction written as FFmpeg reads it */
export const rateArg = (fps: number) => { const [n, d] = rateFraction(fps); return d === 1 ? String(n) : `${n}/${d}`; };

/** the rate written for a person: 29.97, 25 */
export function rateLabel(fps: number): string {
  const known = FRAME_RATES.find((r) => Math.abs(r.fps - fps) < 1e-6);
  return known?.label ?? String(+fps.toFixed(3));
}

/** a measured rate (a video's packets) brought to the nearest usual one, within 1 %: a camera's 29.97 stays 29.97 */
export function nearestRate(measured: number): number {
  if (!(measured > 0)) return 30;
  const near = FRAME_RATES.reduce((a, b) => (Math.abs(b.fps - measured) < Math.abs(a.fps - measured) ? b : a));
  return Math.abs(near.fps - measured) / measured < 0.01 ? near.fps : Math.max(1, Math.round(measured));
}

/** frames a timecode second counts: the nominal rate */
export const nominalRate = (fps: number) => Math.max(1, Math.round(fps));

/** a rate whose timecode can drop frame numbers: 29.97 and 59.94 */
export const dropsFrames = (fps: number) => { const e = exactRate(fps); return e === 30000 / 1001 || e === 60000 / 1001; };

/**
 * The timecode of frame `n`: hours, minutes, seconds and frames at the nominal
 * rate; with `drop` at 29.97 or 59.94, frame numbers 0 and 1 (0 to 3 at 59.94)
 * are skipped at each minute but every tenth, so the timecode follows the
 * clock (an hour of film reads 01:00:00;00).
 */
export function frameTimecode(n: number, fps: number, drop = false): { h: number; m: number; s: number; f: number; drop: boolean } {
  const base = nominalRate(fps), d = drop && dropsFrames(fps);
  let frame = Math.max(0, Math.round(n));
  if (d) {
    const skip = base === 30 ? 2 : 4, perMinute = base * 60 - skip, perTen = perMinute * 10 + skip;
    const tens = Math.floor(frame / perTen), rest = frame % perTen;
    frame += skip * 9 * tens + (rest > skip ? skip * Math.floor((rest - skip) / perMinute) : 0);
  }
  const f = frame % base, total = Math.floor(frame / base);
  return { h: Math.floor(total / 3600), m: Math.floor(total / 60) % 60, s: total % 60, f, drop: d };
}

/** the frame a timecode names (the inverse of frameTimecode) */
export function timecodeFrame(t: { h: number; m: number; s: number; f: number }, fps: number, drop = false): number {
  const base = nominalRate(fps), d = drop && dropsFrames(fps), minutes = t.h * 60 + t.m;
  const n = (minutes * 60 + t.s) * base + t.f;
  if (!d) return n;
  const skip = base === 30 ? 2 : 4;
  return n - skip * (minutes - Math.floor(minutes / 10));
}
