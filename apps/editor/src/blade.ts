// Cutting and pushing on the timeline (plan L17): the blade (a click cuts the clip there, Shift every clip of every
// track), the clips that follow one (to move it with everything after it), the gaps closed, the scenes named.

import { isLocked, linkedIds, parentOf, splitAtOps, type Composition, type Op, type TrammeDoc } from '@tramme/core';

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
