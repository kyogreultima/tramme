// Following a subject (plan N4): whom a cropped frame keeps in view and how it moves to them, shared by the shorts
// (their vertical cut) and the « Follow the subject » action of every clip. Pure: the people found by the subjects
// tool in, a path and focus keys out.

import { headOf, type Subjects } from '@tramme/core';

/** whom the frame follows: the biggest person, the one on the left, on the right, or nearest the middle (plan N4) */
export type Who = 'biggest' | 'left' | 'right' | 'centre';
export const WHO: Who[] = ['biggest', 'left', 'right', 'centre'];
/**
 * How the frame follows its subject (plan N4): whom, their face or their whole body, a dead zone (a share of the
 * picture the subject may move within before the frame moves), the fastest the frame may glide (a share of the
 * picture each second; 0 for no limit), and a clean cut, rather than a glide, when the subject changes.
 */
export interface FollowOptions { who?: Who; on?: 'face' | 'body'; deadZone?: number; maxSpeed?: number; cut?: boolean }
export const FOLLOW_DEFAULTS: Required<FollowOptions> = { who: 'biggest', on: 'face', deadZone: 0.04, maxSpeed: 0, cut: true };

type Box = Subjects['frames'][number]['boxes'][number];
const centreOf = (b: Box): [number, number] => [b.x + b.w / 2, b.y + b.h / 2];
const pickBy = (people: Box[], who: Who): Box | null => {
  if (!people.length) return null;
  const score = (b: Box) => (who === 'left' ? -centreOf(b)[0] : who === 'right' ? centreOf(b)[0] : who === 'centre' ? -Math.abs(centreOf(b)[0] - 0.5) : b.w * b.h);
  return people.reduce((a, b) => (score(b) > score(a) ? b : a));
};

/**
 * The subject's place (0..1 of the picture) at each analysed frame, and whether they are someone else than at the
 * look before: chosen by `who` when first seen, then kept, the person closest to where they were (a fifth of the
 * picture at most) — another one only when they are lost. A leap with one person in sight both times is that person
 * moving fast, not someone else. Their box comes along, to tell whether they fit.
 */
export function subjectPath(subjects: Subjects, from: number, to: number, opts: FollowOptions = {}): { t: number; v: [number, number]; box: Box; changed: boolean }[] {
  const o = { ...FOLLOW_DEFAULTS, ...opts }, out: { t: number; v: [number, number]; box: Box; changed: boolean }[] = [];
  let last: [number, number] | null = null, before = 0;
  for (const f of subjects.frames.filter((x) => x.t >= from && x.t <= to)) {
    const people = f.boxes.filter((b) => b.label === 'person');
    const near = last ? people.map((b) => ({ b, d: Math.hypot(centreOf(b)[0] - last![0], centreOf(b)[1] - last![1]) })).filter((x) => x.d <= 0.2).sort((a, b) => a.d - b.d)[0]?.b : undefined;
    const b = near ?? pickBy(people, o.who);
    if (!b) continue;
    const head = headOf(b), v: [number, number] = o.on === 'face' ? [head.x + head.w / 2, head.y + head.h / 2] : centreOf(b);
    out.push({ t: f.t, v, box: b, changed: !!last && !near && (people.length > 1 || before > 1) });
    last = centreOf(b); before = people.length;
  }
  return out;
}

/**
 * The focus keys that keep the subject in the frame (plan N4): still while they stay within the dead zone, then
 * gliding to them no faster than the speed allowed; a held key and a jump where the subject changes, when a cut is
 * asked. Times are the file's; `hold` marks the key before a cut.
 */
export function followKeys(path: ReturnType<typeof subjectPath>, opts: FollowOptions = {}): { t: number; v: [number, number]; hold?: boolean }[] {
  const o = { ...FOLLOW_DEFAULTS, ...opts }, keys: { t: number; v: [number, number]; hold?: boolean }[] = [];
  let at: [number, number] | null = null, tAt = 0;
  for (const p of path) {
    const v: [number, number] = [clamp01(p.v[0]), clamp01(p.v[1])];
    if (!at) { keys.push({ t: p.t, v }); at = v; tAt = p.t; continue; }
    if (p.changed && o.cut) {
      // the frame stays on the one before until the instant the other is seen, then jumps
      const before = keys[keys.length - 1];
      if (before.t < p.t - 1e-6) keys.push({ t: Math.max(before.t, p.t - 1e-3), v: at, hold: true }); else before.hold = true;
      keys.push({ t: p.t, v }); at = v; tAt = p.t; continue;
    }
    const dx = v[0] - at[0], dy = v[1] - at[1];
    if (Math.abs(dx) <= o.deadZone && Math.abs(dy) <= o.deadZone) continue;
    const d = Math.hypot(dx, dy), most = o.maxSpeed > 0 ? o.maxSpeed * (p.t - tAt) : Infinity;
    const k = Math.min(1, most / d), next: [number, number] = [at[0] + dx * k, at[1] + dy * k];
    keys.push({ t: p.t, v: next }); at = next; tAt = p.t;
  }
  return keys;
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** whether the subject fits in what the frame keeps of the picture, on most looks (a share cropped away on each axis) */
export function subjectFits(path: ReturnType<typeof subjectPath>, crop: [number, number]): boolean {
  if (!path.length) return true;
  const over = path.filter(({ box }) => box.w > 1 - crop[0] + 1e-6 || box.h > 1 - crop[1] + 1e-6).length;
  return over <= path.length / 2;
}


/**
 * Everyone seen over a passage, each followed from look to look (plan N6): a box joins the person whose last place
 * is nearest (a fifth of the picture at most), the closest pairs first; one nobody claims is someone new.
 */
export function peopleTracks(subjects: Subjects, from: number, to: number): { t: number; box: Box }[][] {
  const tracks: { t: number; box: Box }[][] = [];
  for (const f of subjects.frames.filter((x) => x.t >= from - 1e-6 && x.t <= to + 1e-6)) {
    const boxes = f.boxes.filter((b) => b.label === 'person');
    const pairs = boxes.flatMap((b, i) => tracks.map((tr, k) => ({ i, k, d: Math.hypot(centreOf(b)[0] - centreOf(tr[tr.length - 1].box)[0], centreOf(b)[1] - centreOf(tr[tr.length - 1].box)[1]) }))).filter((p) => p.d <= 0.2).sort((a, b) => a.d - b.d);
    const usedBox = new Set<number>(), usedTrack = new Set<number>();
    for (const p of pairs) {
      if (usedBox.has(p.i) || usedTrack.has(p.k) || tracks[p.k][tracks[p.k].length - 1].t >= f.t) continue;
      tracks[p.k].push({ t: f.t, box: boxes[p.i] }); usedBox.add(p.i); usedTrack.add(p.k);
    }
    boxes.forEach((b, i) => { if (!usedBox.has(i)) tracks.push([{ t: f.t, box: b }]); });
  }
  return tracks;
}

/** which of the people followed `who` names, by their middle look: the biggest, the one on the left, on the right, nearest the middle; -1 when nobody */
export function pickTrack(tracks: { t: number; box: Box }[][], who: Who): number {
  const middles = tracks.map((tr) => tr[Math.floor(tr.length / 2)].box);
  const best = pickBy(middles, who);
  return best ? middles.indexOf(best) : -1;
}
