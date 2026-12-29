// A voice-over taken on the timeline: the recording becomes a sound asset and a
// voice clip lying over the track from where it began. What it covers is cut
// by it, never lost: the media stay in the project.

import { addTrackOps, applyOps, overwriteOps, pointer, removeLayersOps, staticValue, trackClips, type Composition, type Layer, type Op, type TrammeDoc } from '@tramme/core';
import { freshId } from './model.ts';

/** a recording, once it is a file of the project */
export interface Take { src: string; name: string; /** s */ duration: number }

/**
 * The operations that put a take (asset `id`) on a sound track at `at`: the
 * asset, a sound track when there is none, the clip lying over the track. Null
 * for an empty recording, or a locked track.
 */
export function takeOps(doc: TrammeDoc, compId: string, id: string, take: Take, at: number, trackId: string): { ops: Op[]; id: string } | null {
  if (!(take.duration > 0)) return null;
  const ops: Op[] = [{ op: 'add', path: pointer('assets', id), value: { type: 'audio', src: take.src, name: take.name } }];
  let d = applyOps(doc, ops).doc, track = d.compositions[compId].tracks?.find((x) => x.id === trackId && x.kind === 'audio');
  if (!track) {
    const add = addTrackOps(d.compositions[compId], compId, 'audio');
    ops.push(...add.ops);
    d = applyOps(d, add.ops).doc;
    track = d.compositions[compId].tracks!.find((x) => x.id === add.id)!;
  }
  if (track.locked) return null;
  // a take over another one that began at the same moment replaces it and keeps it, with its own earlier takes, to choose from (plan M11)
  const c = d.compositions[compId], fps = c.fps;
  const prior = Object.entries(c.layers).find(([, l]) => l.type === 'audio' && l.track === track!.id && Math.abs((l.in ?? 0) - at) < 0.5 / fps && staticValue(l.props?.role) === 'voice');
  const takes = prior ? [{ asset: String(staticValue(prior[1].props?.audio)), duration: +((prior[1].out ?? c.duration) - (prior[1].in ?? 0)).toFixed(4) }, ...takesOf(prior[1])] : [];
  if (prior) { const gone = removeLayersOps(d, compId, [prior[0]]); ops.push(...gone); d = applyOps(d, gone).doc; }
  const layerId = freshId(d.compositions[compId].layers, 'voice');
  const layer: Layer = { type: 'audio', name: take.name, in: 0, out: take.duration, props: { audio: id, role: 'voice', ...(takes.length ? { takes } : {}) } };
  const placed = overwriteOps(d, compId, layerId, layer, track.id, at);
  return placed.length ? { ops: [...ops, ...placed], id: layerId } : null;
}

/** the other takes of a voice clip's passage, newest first (plan M11) */
export function takesOf(l: Layer | undefined): { asset: string; duration: number }[] {
  const v = staticValue(l?.props?.takes);
  return Array.isArray(v) ? v.filter((x): x is { asset: string; duration: number } => !!x && typeof x.asset === 'string' && typeof x.duration === 'number') : [];
}

/**
 * A voice clip made to play another of its takes: the take chosen in its
 * place, its length the take's, the one it played kept among the others.
 */
export function useTakeOps(doc: TrammeDoc, compId: string, id: string, asset: string): Op[] {
  const l = doc.compositions[compId]?.layers[id], takes = takesOf(l), chosen = takes.find((x) => x.asset === asset);
  if (!l || !chosen) return [];
  const now = { asset: String(staticValue(l.props?.audio)), duration: +((l.out ?? 0) - (l.in ?? 0)).toFixed(4) };
  const base = pointer('compositions', compId, 'layers', id);
  return [
    { op: 'add', path: `${base}/props/audio`, value: asset },
    { op: 'add', path: `${base}/out`, value: +((l.in ?? 0) + chosen.duration).toFixed(4) },
    { op: 'add', path: `${base}/props/takes`, value: [now, ...takes.filter((x) => x.asset !== asset)] },
  ];
}

/** where each shot of the film begins: the clips of its picture tracks, from the first (plan M11) */
export function shotStarts(c: Composition): number[] {
  const starts = new Set<number>([0]);
  for (const tr of c.tracks ?? []) if (tr.kind !== 'audio' && !tr.hidden) for (const clip of trackClips(c, tr.id)) starts.add(+clip.in.toFixed(4));
  return [...starts].filter((x) => x >= 0 && x < c.duration).sort((a, b) => a - b);
}

/**
 * When each sentence of the script is said while the film plays from `from`
 * to `to` (plan M11): spread by their words, each start then moved to a shot
 * that begins within 1.5 s of it, so a sentence changes with the picture.
 * Starts never go back nor two land on one moment.
 */
export function scriptCues(sentences: string[], shots: number[], from: number, to: number): { text: string; at: number }[] {
  const words = sentences.map((s) => Math.max(1, s.split(/\s+/).filter(Boolean).length)), total = words.reduce((a, b) => a + b, 0), span = Math.max(0, to - from);
  const out: { text: string; at: number }[] = [];
  let acc = 0, last = -Infinity;
  for (let i = 0; i < sentences.length; i++) {
    let at = from + (span * acc) / total;
    acc += words[i];
    const near = shots.filter((s) => s >= from && s < to && Math.abs(s - at) <= 1.5).sort((a, b) => Math.abs(a - at) - Math.abs(b - at))[0];
    if (i > 0 && near !== undefined) at = near;
    if (at <= last) at = last + 0.25;
    out.push({ text: sentences[i], at: +at.toFixed(3) });
    last = at;
  }
  return out;
}

/** the sentence to say at `time` and the one after it */
export function cueAt(cues: { text: string; at: number }[], time: number): { now: string | null; next: string | null } {
  let i = -1;
  for (let k = 0; k < cues.length; k++) if (cues[k].at <= time + 1e-6) i = k;
  return { now: i >= 0 ? cues[i].text : null, next: cues[i + 1]?.text ?? null };
}

/** the best normalised correlation of `heard` with `played` delayed by 0 to 300 ms */
export function echoScore(played: Float32Array, heard: Float32Array, rate: number): number {
  const n = Math.min(played.length, heard.length), maxLag = Math.round(rate * 0.3);
  let best = 0;
  for (let lag = 0; lag < maxLag; lag += 2) {
    let xy = 0, xx = 0, yy = 0;
    for (let i = 0; i + lag < n; i += 2) { const x = played[i], y = heard[i + lag]; xy += x * y; xx += x * x; yy += y * y; }
    if (xx > 1e-9 && yy > 1e-9) best = Math.max(best, Math.abs(xy) / Math.sqrt(xx * yy));
  }
  return best;
}
