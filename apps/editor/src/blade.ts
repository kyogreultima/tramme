// Cutting and pushing on the timeline (plan L17): the blade (a click cuts the clip there, Shift every clip of every
// track), the clips that follow one (to move it with everything after it), the gaps closed, the scenes named.

import { isLocked, linkedIds, parentOf, pointer, shiftLayerOps, splitAtOps, staticValue, type Composition, type Op, type TrammeDoc } from '@tramme/core';

/** a cut where the blade is clicked: this clip (and the clips linked to it), or with `all` every clip under that time */
export function bladeOps(doc: TrammeDoc, compId: string, id: string, at: number, all: boolean): { ops: Op[]; ids: string[] } {
  const c = doc.compositions[compId];
  if (!c?.layers[id]) return { ops: [], ids: [] };
  // a composition without tracks: its layers are its clips
  const every = c.tracks ? [] : Object.keys(c.layers).filter((x) => !c.layers[x].children);
  return splitAtOps(doc, compId, all ? every : [id], at);
}

/**
 * This clip and every clip that starts with it or after it (and the clips linked to them), on every track, or with
 * `sameTrack` on its own: chosen together, they move as one block, what follows keeping its distance.
 */
export function followingIds(c: Composition, id: string, sameTrack = false): string[] {
  const l = c.layers[id];
  if (!l) return [];
  const from = (l.in ?? 0) - 0.5 / c.fps;
  const ids = Object.keys(c.layers).filter((x) => !parentOf(c, x) && (c.layers[x].in ?? 0) >= from && !isLocked(c, x) && (!sameTrack || c.layers[x].track === l.track));
  return [...new Set([id, ...ids].flatMap((x) => linkedIds(c, x)))].filter((x) => !isLocked(c, x));
}

/**
 * The gaps closed (plan L17.3). On one track: each clip pulled back to the end of the one before it, the clips linked
 * to it following. On every track: only the times where no clip plays anywhere are taken out, so a picture and its
 * sound stay together. A gap with a locked clip after it stays; the time before the first clip stays too.
 */
export function closeGapsOps(doc: TrammeDoc, compId: string, track?: string): Op[] {
  const c = doc.compositions[compId];
  if (!c) return [];
  const top = Object.keys(c.layers).filter((id) => !parentOf(c, id) && (c.tracks ? !!c.layers[id].track : true));
  const span = (id: string): [number, number] => [c.layers[id].in ?? 0, c.layers[id].out ?? c.duration];
  // a clip on a locked track, or locked itself, does not move
  const fixed = (id: string) => isLocked(c, id) || !!c.layers[id]?.locked;
  const shift = new Map<string, number>();
  if (track) {
    const clips = top.filter((id) => c.layers[id].track === track).sort((a, b) => span(a)[0] - span(b)[0]);
    let end: number | null = null, total = 0;
    for (const id of clips) {
      const [tin, tout] = span(id);
      // a locked clip stays: what follows it closes up against it
      if (fixed(id)) { end = tout; total = 0; continue; }
      const gap = end === null ? 0 : tin - total - end;
      if (gap > 1e-6) total += gap;
      if (total) for (const x of linkedIds(c, id)) if (!fixed(x)) shift.set(x, Math.max(shift.get(x) ?? 0, total));
      end = Math.max(end ?? -Infinity, tout - total);
    }
  } else {
    // the times some clip plays, merged; what lies between them is a gap of the whole film
    const runs = top.map(span).sort((a, b) => a[0] - b[0]).reduce<[number, number][]>((out, [a, b]) => {
      const last = out.at(-1);
      if (last && a <= last[1] + 1e-6) last[1] = Math.max(last[1], b); else out.push([a, b]);
      return out;
    }, []);
    let total = 0;
    for (let i = 1; i < runs.length; i++) {
      const inRun = top.filter((x) => span(x)[0] >= runs[i][0] - 1e-6 && (i + 1 >= runs.length || span(x)[0] < runs[i + 1][0] - 1e-6));
      // a locked clip in this stretch keeps it where it is: the gaps after it close up against it
      if (inRun.some(fixed)) { total = 0; continue; }
      total += runs[i][0] - runs[i - 1][1];
      for (const id of inRun) shift.set(id, total);
    }
  }
  const r = (x: number) => Math.round(x * 1e4) / 1e4;
  return [...shift].filter(([, dt]) => dt > 1e-6).flatMap(([id, dt]) => shiftLayerOps(doc, compId, id, -r(dt)));
}

/**
 * A clip's scenes named (plan L17.3): a marker of the clip where each shot of its file begins inside the part it
 * plays, « Scene 1 », « Scene 2 »… (`name`), none twice at one time.
 */
export function sceneMarkersOps(doc: TrammeDoc, compId: string, id: string, shots: { from: number; to: number }[], name: (n: number) => string): Op[] {
  const c = doc.compositions[compId], l = c?.layers[id];
  if (!l) return [];
  const start = Number(staticValue(l.props?.start)) || 0, rate = Math.abs(Number(staticValue(l.props?.rate)) || 1);
  const long = ((l.out ?? c.duration) - (l.in ?? 0)) * rate, half = 0.5 / c.fps;
  const r = (x: number) => Math.round(x * 1e3) / 1e3;
  const starts = [...new Set(shots.filter((s) => s.to > start + 1e-3 && s.from < start + long - 1e-3).map((s) => r(Math.max(0, (s.from - start) / rate))))].sort((a, b) => a - b);
  const had = l.markers ?? [];
  const taken = new Set(Object.keys(c.layers).flatMap((x) => (c.layers[x].markers ?? []).map((m) => m.id)).concat((c.markers ?? []).map((m) => m.id)));
  const added = starts.filter((t) => !had.some((m) => Math.abs(m.t - t) < half)).map((t, k) => {
    let mid = `scene-${id}-${k + 1}`;
    while (taken.has(mid)) mid += 'x';
    taken.add(mid);
    return { id: mid, t, label: name(starts.indexOf(t) + 1) };
  });
  if (!added.length) return [];
  return [{ op: 'add', path: pointer('compositions', compId, 'layers', id, 'markers'), value: [...had, ...added].sort((a, b) => a.t - b.t) }];
}
