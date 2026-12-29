// The sound library's other ways in (plan M12): sounds like a given one, the
// user's own sounds, and a sound proposed for each visible move of the film
// (the cues), every proposal ticked or not before they are laid down at once.

import { searchSounds, type SoundCue, type SoundEntry, type SoundVisual } from '@tramme/core';

/** what to look for under each kind of move, the heroes heavier */
const CUE_QUERY: Record<SoundVisual, { support: string; hero: string }> = {
  cut: { support: 'whoosh', hero: 'whoosh heavy' },
  move: { support: 'swish whoosh light', hero: 'whoosh' },
  land: { support: 'thump tap', hero: 'impact heavy' },
  appear: { support: 'pop click', hero: 'sting' },
};

/** the user's own sounds: kept in the library from a project, found online or made (not the ones Tramme brings) */
export const isMine = (e: SoundEntry) => e.source === 'library';

/**
 * The sounds most like `id`: of its kind first, then by the words they
 * share; one per family, never its own.
 */
export function similarSounds(all: SoundEntry[], id: string, limit = 12): SoundEntry[] {
  const to = all.find((e) => e.id === id);
  if (!to) return [];
  const tags = new Set(to.tags.map((x) => x.toLowerCase())), seen = new Set<string>([to.family ?? to.id]);
  return all
    .filter((e) => e.id !== id)
    .map((e) => ({ e, score: (e.kind === to.kind ? 3 : 0) + e.tags.filter((x) => tags.has(x.toLowerCase())).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.e.id.localeCompare(b.e.id))
    .map((x) => x.e)
    .filter((e) => { const key = e.family ?? e.id; if (seen.has(key)) return false; seen.add(key); return true; })
    .slice(0, limit);
}

export interface FoleyProposal { t: number; kind: SoundVisual; weight: 'hero' | 'support'; layer: string; sound: string; title: string }

/**
 * A sound for each cue of the picture: the kind of move picks what to look
 * for, the sounds found are taken in turn so the same family does not come
 * back twice in a row, and a cue closer than 150 ms to the one before is
 * left out (two hits at one instant).
 */
export function foleyProposals(cues: SoundCue[], sounds: SoundEntry[], banned?: ReadonlySet<string>): FoleyProposal[] {
  const out: FoleyProposal[] = [], turn = new Map<string, number>();
  let last = -Infinity, lastFamily = '';
  for (const cue of [...cues].sort((a, b) => a.t - b.t)) {
    if (cue.t - last < 0.15) continue;
    const query = CUE_QUERY[cue.kind][cue.weight], found = searchSounds(sounds, query, { limit: 6, banned }).filter((e) => e.kind !== 'music' && e.kind !== 'ambience' && e.kind !== 'voice');
    if (!found.length) continue;
    let i = turn.get(query) ?? 0, pick = found[i % found.length];
    if ((pick.family ?? pick.id) === lastFamily && found.length > 1) pick = found[++i % found.length];
    turn.set(query, i + 1);
    out.push({ t: cue.t, kind: cue.kind, weight: cue.weight, layer: cue.layer, sound: pick.id, title: pick.title });
    last = cue.t;
    lastFamily = pick.family ?? pick.id;
  }
  return out;
}
