// The quality check of a sequence: what the montage operations never produce
// but a hand-written or imported document can hold, and that would play
// wrong. Reported as warnings, never refused by the validation.

import { staticValue } from './props.ts';
import { transitionEffectOf } from './transition-effects.ts';
import { isAudioAnalysis } from './analysis.ts';
import { trackClips } from './montage.ts';
import type { CheckType, QualityIssue } from './checks.ts';

export const sequenceCheck: CheckType = {
  name: 'sequence', title: 'Sequence', description: 'clips overlapping on a track, a sound on a picture track, a link joining a single clip',
  texts: [
    '{a} and {b} overlap on the track {track} by more than a transition: one hides the other',
    '{layer} is a sound on the picture track {track}',
    '{layer} is a picture on the sound track {track}',
    '{layer} is linked to no other clip',
  ],
  run({ comp }) {
    const out: QualityIssue[] = [];
    if (!comp.tracks) return out;
    const half = 0.5 / comp.fps;
    for (const track of comp.tracks) {
      const clips = trackClips(comp, track.id);
      for (const k of clips) {
        const sound = comp.layers[k.id].type === 'audio';
        if (track.kind === 'video' && sound) out.push({ check: 'sequence', severity: 'warning', layers: [k.id], t: k.in, message: `${k.id} is a sound on the picture track ${track.id}: move it to a sound track.`, say: { text: '{layer} is a sound on the picture track {track}', params: { layer: k.id, track: track.id } } });
        if (track.kind === 'audio' && !sound) out.push({ check: 'sequence', severity: 'warning', layers: [k.id], t: k.in, message: `${k.id} is a picture on the sound track ${track.id}: move it to a picture track.`, say: { text: '{layer} is a picture on the sound track {track}', params: { layer: k.id, track: track.id } } });
      }
      for (let i = 1; i < clips.length; i++) {
        const a = clips[i - 1], b = clips[i], overlap = a.out - b.in;
        if (overlap <= half) continue;
        const tr = transitionEffectOf(comp.layers[b.id]), allowed = Number(staticValue(tr?.props?.duration)) || 0;
        if (overlap > allowed + half) out.push({ check: 'sequence', severity: 'warning', layers: [a.id, b.id], t: b.in, message: `${a.id} and ${b.id} overlap on the track ${track.id} by more than a transition: one hides the other. Trim one, or put a transition on the cut.`, say: { text: '{a} and {b} overlap on the track {track} by more than a transition: one hides the other', params: { a: a.id, b: b.id, track: track.id } } });
      }
    }
    const members = new Map<string, string[]>();
    for (const [id, l] of Object.entries(comp.layers)) if (l.link) members.set(l.link, [...(members.get(l.link) ?? []), id]);
    for (const ids of members.values()) {
      if (ids.length === 1) out.push({ check: 'sequence', severity: 'info', layers: ids, message: `${ids[0]} is linked to no other clip: unlink it.`, say: { text: '{layer} is linked to no other clip', params: { layer: ids[0] } } });
    }
    return out;
  },
};

/** the longest a transition plays without music to time it (s) */
const LONG_ALONE = 1.5;
/** the most beats a transition spans when music times it */
const LONG_BEATS = 2;

/**
 * The transitions of a film against its rhythm (plan G12): too many of its cuts dressed (a cut is the default), more
 * than two families of them, and ones too long for the music's beat (two beats; 1.5 s without music)
 */
export const transitionsCheck: CheckType = {
  name: 'transitions', title: 'Transitions', description: 'transitions on most cuts, more than two families of them, and ones too long for the beat of the music',
  texts: [
    '{n} of the {cuts} cuts have a transition: a plain cut is the default, keep them for a change of place, time or energy',
    'The transitions come in {n} families ({list}): keep to one or two for the film',
    '{layer}: its transition lasts {d} s, longer than {beats} beats of the music ({tempo} BPM)',
    '{layer}: its transition lasts {d} s: over 1.5 s, it slows the film down',
  ],
  run({ comp, doc, registry, data }) {
    const out: QualityIssue[] = [];
    const half = 0.5 / comp.fps, ids = Object.keys(comp.layers);
    // the music's tempo: the first sound of the film whose analysis has one
    let tempo: number | null = null;
    for (const id of ids) {
      const l = comp.layers[id], asset = l.type === 'audio' ? staticValue(l.props?.audio) : null;
      const a = typeof asset === 'string' && doc.assets[asset] ? data(`analysis-${asset}`.slice(0, 64)) : null;
      if (isAudioAnalysis(a) && a.tempo) { tempo = a.tempo; break; }
    }
    // the cuts: a layer that starts where another one on its track (or among the layers) ends, give or take its transition
    let cuts = 0;
    const dressed: { id: string; d: number; family: string; at: number }[] = [];
    for (const id of ids) {
      const b = comp.layers[id], tin = b.in ?? 0;
      if (tin <= half || b.type === 'audio') continue;
      const tr = transitionEffectOf(b), d = Number(staticValue(tr?.props?.duration)) || 0;
      const cut = ids.some((x) => { const a = comp.layers[x]; return x !== id && a.type !== 'audio' && (a.track ?? null) === (b.track ?? null) && (a.in ?? 0) < tin && Math.abs((a.out ?? comp.duration) - tin) <= d + half; });
      if (!cut) continue;
      cuts++;
      if (!tr) continue;
      const family = tr.type === 'fx.transition' ? String(staticValue(tr.props?.kind) ?? 'crossfade') : registry.hasEffect(tr.type) ? registry.effect(tr.type).category : tr.type;
      dressed.push({ id, d, family, at: tin });
    }
    if (cuts >= 4 && dressed.length > cuts / 2) out.push({ check: 'transitions', severity: 'info', layers: dressed.map((x) => x.id), message: `${dressed.length} of the ${cuts} cuts have a transition: a plain cut is the default; keep transitions for a change of place, of time or of energy, and take the others off.`, say: { text: '{n} of the {cuts} cuts have a transition: a plain cut is the default, keep them for a change of place, time or energy', params: { n: dressed.length, cuts } } });
    const families = [...new Set(dressed.map((x) => x.family))];
    if (families.length > 2) out.push({ check: 'transitions', severity: 'info', layers: dressed.map((x) => x.id), message: `The transitions come in ${families.length} families (${families.join(', ')}): keep to one or two for the whole film, one for each intention.`, say: { text: 'The transitions come in {n} families ({list}): keep to one or two for the film', params: { n: families.length, list: families.join(', ') } } });
    for (const x of dressed) {
      const beats = tempo ? (x.d * tempo) / 60 : 0;
      if (tempo && beats > LONG_BEATS + 0.05) out.push({ check: 'transitions', severity: 'warning', layers: [x.id], t: x.at, rank: beats, message: `${x.id}: its transition lasts ${x.d.toFixed(2)} s, longer than ${LONG_BEATS} beats of the music (${Math.round(tempo)} BPM): shorten it to a beat or two.`, say: { text: '{layer}: its transition lasts {d} s, longer than {beats} beats of the music ({tempo} BPM)', params: { layer: x.id, d: x.d.toFixed(2), beats: LONG_BEATS, tempo: Math.round(tempo) } } });
      else if (!tempo && x.d > LONG_ALONE + half) out.push({ check: 'transitions', severity: 'warning', layers: [x.id], t: x.at, rank: x.d, message: `${x.id}: its transition lasts ${x.d.toFixed(2)} s: over ${LONG_ALONE} s, it slows the film down; shorten it.`, say: { text: '{layer}: its transition lasts {d} s: over 1.5 s, it slows the film down', params: { layer: x.id, d: x.d.toFixed(2) } } });
    }
    return out;
  },
};
