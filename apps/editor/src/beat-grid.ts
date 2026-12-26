// The music's beats in the timeline (plan L7): the beats an analysis found, in the composition's time (where a layer
// plays the file, at its speed), one beat in 1, 2 or 4; what keys and cuts snap on, and "the selection on the beats".

import { isAudioAnalysis, isLocked, layerClock, shiftLayerOps, staticValue, type Layer, type Op, type Registry, type TrammeDoc } from '@tramme/core';
import { editorEvaluator } from './evaluator.ts';

/** one beat in how many: 0 is no beat grid */
export type BeatEvery = 0 | 1 | 2 | 4;
export const BEAT_EVERY: Exclude<BeatEvery, 0>[] = [1, 2, 4];

/** the layers of the composition playing a file, as a sound or a video */
const playing = (doc: TrammeDoc, compId: string, asset: string): [string, Layer][] =>
  (Object.entries(doc.compositions[compId]?.layers ?? {}) as [string, Layer][]).filter(([, l]) => (l.type === 'audio' || l.type === 'video') && staticValue(l.props?.[l.type]) === asset);

/** the analyses of the project that a layer of the composition plays: the file and its analysis */
function analysed(doc: TrammeDoc, compId: string, data: (id: string) => unknown) {
  const out: { asset: string; beats: number[]; downbeats: number[]; layers: [string, Layer][] }[] = [];
  for (const id of Object.keys(doc.assets).filter((a) => a.startsWith('analysis-'))) {
    const a = data(id);
    if (!isAudioAnalysis(a) || !a.source) continue;
    const layers = playing(doc, compId, a.source);
    if (layers.length) out.push({ asset: a.source, beats: a.beats, downbeats: a.downbeats ?? [], layers });
  }
  return out;
}

/** one beat in `every`, counted from the first bar's beat */
export function everyNth(beats: readonly number[], downbeats: readonly number[], every: number): number[] {
  if (every <= 1) return [...beats];
  const first = downbeats.length ? beats.findIndex((b) => Math.abs(b - downbeats[0]) < 0.05) : -1, from = first < 0 ? 0 : first;
  return beats.filter((_, i) => (((i - from) % every) + every) % every === 0);
}

/** the beats in the composition's time, one in `every`, one a frame, sorted (none without an analysis of a sound it plays) */
export function compBeats(doc: TrammeDoc, compId: string, registry: Registry, data: (id: string) => unknown, every: Exclude<BeatEvery, 0> = 1): number[] {
  const c = doc.compositions[compId];
  if (!c) return [];
  const found = analysed(doc, compId, data);
  if (!found.length) return [];
  const ev = editorEvaluator(doc, registry, { data: data as never }), frames = new Set<number>();
  for (const f of found) {
    const times = everyNth(f.beats, f.downbeats, every);
    for (const [id] of f.layers) {
      let clock: ReturnType<typeof layerClock>;
      try { clock = layerClock(ev, compId, id); } catch { continue; }
      for (const t of times) for (const at of clock.moments(t)) if (at >= 0 && at <= c.duration) frames.add(Math.round(at * c.fps));
    }
  }
  return [...frames].sort((a, b) => a - b).map((f) => +(f / c.fps).toFixed(4));
}

/** the music the timeline draws behind its tracks: the first layer playing an analysed file */
export function musicBed(doc: TrammeDoc, compId: string, data: (id: string) => unknown): { id: string; layer: Layer; asset: string } | null {
  const f = analysed(doc, compId, data)[0];
  return f ? { id: f.layers[0][0], layer: f.layers[0][1], asset: f.asset } : null;
}

/** the beat nearest `t`, within `tol` seconds (null when none is that close) */
export function nearestBeat(t: number, beats: readonly number[], tol = Infinity): number | null {
  let best: number | null = null, gap = tol;
  for (const b of beats) { const d = Math.abs(b - t); if (d < gap) { gap = d; best = b; } }
  return best;
}

/** each of these clips (not locked) starting on the beat nearest its start, its keys with it */
export function onBeatsOps(doc: TrammeDoc, compId: string, ids: readonly string[], beats: readonly number[]): Op[] {
  const c = doc.compositions[compId];
  if (!c || !beats.length) return [];
  return ids.filter((id) => c.layers[id] && !c.layers[id].locked && !isLocked(c, id)).flatMap((id) => {
    const from = c.layers[id].in ?? 0, to = nearestBeat(from, beats)!;
    return Math.abs(to - from) > 1e-6 ? shiftLayerOps(doc, compId, id, +(to - from).toFixed(4)) : [];
  });
}
