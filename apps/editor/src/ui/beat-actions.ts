// The music's beats as the interface uses them (plan L7): computed once a document, and the chosen clips put on them.

import { commit, S } from '../state.ts';
import { assetData } from '../preview.ts';
import { prefs } from '../settings.ts';
import { t } from '../i18n/index.ts';
import { compBeats, onBeatsOps, type BeatEvery } from '../beat-grid.ts';

/** the composition's beats, one in `every`, computed once a document; asked again once the preview has loaded the analyses */
export const beatCache = new Map<string, { doc: unknown; beats: number[] }>();
export function beatsOf(compId: string, every: Exclude<BeatEvery, 0>): number[] {
  const doc = S.doc.peek(), key = `${compId}|${every}`, had = beatCache.get(key);
  if (had && had.doc === doc) return had.beats;
  const beats = compBeats(doc, compId, S.registry.peek(), assetData, every);
  beatCache.set(key, { doc, beats });
  return beats;
}
/** each chosen clip starts on the beat nearest its start, one beat in what the grid shows */
export function snapSelectionToBeats() {
  const compId = S.compId.peek(), doc = S.doc.peek(), sel = S.selection.peek().filter((id) => doc.compositions[compId]?.layers[id]);
  const ops = onBeatsOps(doc, compId, sel, beatsOf(compId, prefs.peek().beatGrid || 1));
  if (ops.length) commit(t('beats.onBeats'), ops);
}
