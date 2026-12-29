// The sounds of a composition, each where it plays: audio layers, and the
// sound of video layers not muted. A layer plays its file from `start`, from
// its in point to its out point: several layers of one file make the cuts of
// an edit. How each one sounds (gain and its curve, fades, speed, filters,
// reverb) is read here once; the preview, the exports and the command line
// mix the same clips with one mixer (@tramme/render, audio.ts).

import { activeBands, bandsOf, type EqBand } from './eq.ts';
import { dynamicsActive, dynamicsOf, type Dynamics } from './dynamics.ts';
import { propKind, sampleKeyframes, staticValue } from './props.ts';
import { integrate, mediaTime } from './track.ts';
import { trackOff } from './montage.ts';
import { isCutTransition } from './transition-effects.ts';
import type { Composition, Keyframe, Layer, TrammeDoc } from './types.ts';

/** what a sound is in the mix: effects share the room, music and ambience are the bed, the voice leads */
export type SoundRole = 'effect' | 'music' | 'voice' | 'ambience';
export const SOUND_ROLES: SoundRole[] = ['effect', 'music', 'voice', 'ambience'];
/** what an effect underlines in the picture: a cut, a move at its fastest, a landing, an appearance */
export type SoundVisual = 'cut' | 'move' | 'land' | 'appear';
export const SOUND_VISUALS: SoundVisual[] = ['cut', 'move', 'land', 'appear'];

/** the fastest a sound plays: a clip sped up past it (a time-lapse, plan N5) is silent */
export const MAX_SOUND_RATE = 4;

export interface AudioClip {
  layerId: string;
  role: SoundRole;
  /** a hero sound is one of the few moments the film is built around (a logo, a reveal); the others support */
  weight: 'hero' | 'support';
  /** what it underlines in the picture, when it says so */
  visual?: SoundVisual;
  /** seconds by which the audible hit intentionally precedes or follows its visual cue */
  cueShift: number;
  /** asset id of the file */
  asset: string;
  /** composition time (s) where the clip starts */
  at: number;
  /** time in the file (s) played at `at` */
  offset: number;
  /** composition seconds played (the file goes by `duration × rate`) */
  duration: number;
  /** gain when it does not move (dB) */
  gainDb: number;
  /** gain over time when it is animated: [composition time, dB] from `at` to `at + duration` */
  envelope: [number, number][] | null;
  /** seconds of fade at each end */
  fadeIn: number;
  fadeOut: number;
  /** the shape of those fades (plan M2): straight in gain (the default), equal power, logarithmic (even in loudness), or an S */
  fadeCurve?: FadeCurve;
  /** its share of a voice played with its cleaned copy (dB, already in gainDb and the envelope); none when it plays alone */
  share?: number;
  /** a transition's crossfade (composition times): in, the clip rises over the window; out, it falls and stays silent after; how it crosses (plan G7) */
  cross?: { in?: [number, number]; out?: [number, number]; curve?: SoundCurve };
  /** an effect on the sound (none, pitch, robot, telephone, radio, megaphone, echo) and the semitones of the pitch voice */
  voice: string;
  semitones: number;
  /** the pitch kept against the speed (a pitch shift by its inverse) */
  keepPitch: boolean;
  /** playback speed, pitch with it: 1 as recorded (its value at `at` when it moves) */
  rate: number;
  /** played backwards (a negative speed, plan N5): the file read from `offset` towards its start at `rate`; the player turns the sound round */
  reverse?: boolean;
  /** the speed over time when it is animated (a speed curve): [composition time, speed] from the layer's in point to the clip's end, 0 and over (a sound does not play backwards) */
  rateCurve?: [number, number][] | null;
  /** looping: the section [loopStart, loopEnd] (file seconds) starts over while the clip runs */
  loopStart?: number;
  loopEnd?: number;
  /** filters (Hz): sound under lowCut and over highCut removed, 0 for none */
  lowCut: number;
  /** the low cut over time when it is animated (a build thinning the music out): [composition time, Hz] */
  lowCutCurve: [number, number][] | null;
  highCut: number;
  /** the equaliser, dB (0 as recorded): a shelf under 120 Hz, a bell around eqMidFreq, a shelf over 8 kHz */
  eqLow: number;
  eqMid: number;
  eqMidFreq: number;
  eqHigh: number;
  /** the graphic equaliser's bands that change the sound (plan M3); with it, the three sliders above are folded into its bands and read 0 */
  eq?: EqBand[];
  /** how hard the loud moments are brought down, 0 (as recorded) to 1 (tight) */
  compress: number;
  /** the full dynamics (plan M4): gate, expander, de-esser, compressor, limiter; with them, `compress` is their compressor and reads 0 */
  dynamics?: Dynamics;
  /** share of reverb, 0 (dry) to 1 */
  reverb: number;
  /** left (-1) to right (1): its own pan and the mixer's pan of its track added; absent: centred */
  pan?: number;
  /** the pan as it moves (plan M9): animated, or following a layer across the frame, [time, pan] */
  panCurve?: [number, number][];
  /** the stereo width (plan M9): 0 mono, 1 as recorded, up to 2 wider; absent: 1 */
  width?: number;
  /** which channels play (plan M9): both summed to mono, swapped, or one microphone of two on both sides; absent: as recorded */
  channels?: SoundChannels;
  /** the room of its reverb (plan M9); absent: the short room it always had */
  space?: SoundSpace;
  /** seconds of a micro-fade at its start and its end where it cuts its file in the middle (plan M1): no click; absent where it starts or ends with its file, or goes on from (or into) the clip that plays the same file next to it */
  edgeIn?: number;
  edgeOut?: number;
}

/** the length of the micro-fade at a cut (plan M1): short enough not to be heard as a fade, long enough to hide the jump */
export const EDGE_FADE = 0.003;
/** the crossfade at a loop's wrap (plan M1) */
export const LOOP_FADE = 0.01;

/**
 * Where each clip cuts its file in the middle: a micro-fade there, unless the clip starts at the file's start (or
 * ends at its end), or the clip beside it plays on the same file from exactly where it stops, so a cut with nothing
 * taken out changes nothing.
 */
function edgeFades(clips: AudioClip[]) {
  const steady = (c: AudioClip) => !c.rateCurve && c.loopStart === undefined && !c.reverse;
  const fileEnd = (c: AudioClip) => clipFileTime(c, c.at + c.duration);
  const follows = (p: AudioClip, c: AudioClip) => p !== c && p.asset === c.asset && steady(p) && steady(c) && Math.abs(p.rate - c.rate) < 1e-9
    && Math.abs(p.at + p.duration - c.at) < 1e-6 && Math.abs(fileEnd(p) - c.offset) < 1e-5;
  for (const c of clips) {
    // the file's end is the renderer's to know (it has the file): it drops the fade there
    const startsFile = c.offset <= 1e-6, endsFile = false;
    const edge = Math.min(EDGE_FADE, c.duration / 2);
    if (!startsFile && !clips.some((p) => follows(p, c))) c.edgeIn = edge; else delete c.edgeIn;
    if (!endsFile && !clips.some((n) => follows(c, n))) c.edgeOut = edge; else delete c.edgeOut;
  }
}

/** what a sound's names say it is, when its layer does not say its role (a layer's length says nothing: an effect often runs to the end) */
const NAMED: [RegExp, SoundRole][] = [[/voice|narrat|speech|dialog|\bvo\b/i, 'voice'], [/ambien|room.?tone|atmos/i, 'ambience'], [/music|song|score|\bbed\b/i, 'music']];

/** samples a second of an animated gain: enough for fades and ducking, light for every mixer */
const ENVELOPE_RATE = 50;

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Four gain keys shared by a drawn dip and transcript-driven ducking. */
export function volumeBlockKeys(from: number, to: number, depth: number, attack: number, release: number, duration: number): Keyframe<number>[] | null {
  if (![from, to, depth, attack, release, duration].every(Number.isFinite) || from < attack || to <= from || to + release > duration || depth < -40 || depth > -1 || attack < 0.02 || attack > 2 || release < 0.05 || release > 4) return null;
  const at = (t: number, v: number) => ({ t: +t.toFixed(3), v: +v.toFixed(2) });
  return [at(from - attack, 0), at(from, depth), at(to, depth), at(to + release, 0)];
}

/** Audible clip ranges on a designated voice track, with parents' visibility and trims applied. */
function voiceRanges(comp: Composition, trackId: string, doc: TrammeDoc): [number, number][] {
  const voiceTrack = comp.tracks?.find((t) => t.id === trackId && t.kind === 'audio' && !t.bus);
  if (!voiceTrack || voiceTrack.muted || voiceTrack.hidden) return [];
  const parent = new Map<string, string>();
  for (const [id, layer] of Object.entries(comp.layers)) for (const child of layer.children ?? []) parent.set(child, id);
  const spans: [number, number][] = [];
  for (const [id, layer] of Object.entries(comp.layers)) {
    if (layer.track !== trackId || (layer.type !== 'audio' && layer.type !== 'video') || layer.visible === false || (layer.type === 'video' && staticValue(layer.props?.muted) === true)) continue;
    const asset = staticValue(layer.props?.[layer.type]);
    if (typeof asset !== 'string' || !doc.assets[asset]) continue;
    let start = layer.in ?? 0, end = Math.min(layer.out ?? comp.duration, comp.duration), hidden = false;
    for (let p = parent.get(id); p; p = parent.get(p)) {
      const group = comp.layers[p];
      hidden ||= group.visible === false;
      start = Math.max(start, group.in ?? 0);
      end = Math.min(end, group.out ?? comp.duration);
    }
    if (!hidden && end > start) spans.push([start, end]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const [start, end] of spans) {
    const last = merged.at(-1);
    if (last && start <= last[1] + 0.6) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

/** A voice clip's four relative dB keys, including clips touching the film edges. */
function automaticDuckKeys(start: number, end: number, duration: number): Keyframe<number>[] {
  const regular = volumeBlockKeys(start, end, -12, 0.15, 0.5, duration);
  if (regular) return regular;
  const keys: Keyframe<number>[] = [];
  if (start > 0) keys.push({ t: Math.max(0, +(start - 0.15).toFixed(3)), v: start < 0.15 ? -12 : 0 });
  keys.push({ t: start, v: -12 }, { t: end, v: -12 });
  if (end < duration) keys.push({ t: Math.min(duration, +(end + 0.5).toFixed(3)), v: 0 });
  return keys.filter((key, i) => i === 0 || key.t > keys[i - 1].t);
}

/** the mixer's say over a layer: the faders of its track and of the bus it feeds (a still part in dB, the moving ones as curves), and the pan */
function trackMixer(comp: Composition, layer: Layer, at: number, end: number, doc: TrammeDoc): { db: number; curves: [number, number][][]; pan: number } {
  const own = comp.tracks?.find((t) => t.id === layer.track);
  const chain = own ? [own, ...(own.to ? comp.tracks!.filter((t) => t.id === own.to) : [])] : [];
  let db = 0, pan = 0;
  const curves: [number, number][][] = [];
  for (const t of chain) {
    const moving = envelopeOf(t.volume, at, end, doc);
    if (moving) curves.push(moving); else db += num(staticValue(t.volume), 0);
    for (const block of t.volumeBlocks ?? []) {
      const dip = envelopeOf({ $k: block.keys }, at, end, doc);
      if (dip) curves.push(dip);
    }
    if (t.duckUnder && t.id === own?.id) {
      for (const [voiceStart, voiceEnd] of voiceRanges(comp, t.duckUnder, doc)) {
        const dip = envelopeOf({ $k: automaticDuckKeys(voiceStart, voiceEnd, comp.duration) }, at, end, doc);
        if (dip) curves.push(dip);
      }
    }
    pan += t.pan ?? 0;
  }
  return { db, curves, pan: clamp(pan, -1, 1) };
}

/** a gain curve (when the sound's own gain moves) and the faders' curves added, with `base` (dB) added everywhere: [time, dB] at every time any of the curves has a point */
function sumCurves(own: [number, number][] | null, base: number, curves: [number, number][][]): [number, number][] {
  const times = [...new Set([...(own ? [own] : []), ...curves].flatMap((c) => c.map(([t]) => t)))].sort((a, b) => a - b);
  return times.map((t) => [t, (own ? curveAt(own, t) : 0) + base + curves.reduce((s, c) => s + curveAt(c, t), 0)] as [number, number]);
}

/** the gain of a layer over [at, end]: null when it does not move */
function envelopeOf(prop: unknown, at: number, end: number, doc: TrammeDoc): [number, number][] | null {
  if (propKind(prop) !== 'keyframes') return null;
  const keys = (prop as { $k: Keyframe[] }).$k;
  if (!keys?.length) return null;
  // every key inside the clip, and samples in between for the eases
  const times = new Set<number>([at, end, ...keys.map((k) => k.t).filter((t) => t > at && t < end)]);
  for (let t = at; t < end; t += 1 / ENVELOPE_RATE) times.add(+t.toFixed(4));
  return [...times].sort((a, b) => a - b).map((t) => [t, num(sampleKeyframes('number', keys, t, doc.tokens ?? {}), 0)]);
}

/**
 * The sounds of a composition: its sound and video layers, and the sounds of
 * the compositions it holds (comp layers), brought to its time. `seen` holds
 * the compositions on the way, so one that holds itself is not entered again.
 */
export function audioClips(doc: TrammeDoc, compId: string, seen: ReadonlySet<string> = new Set([compId])): AudioClip[] {
  const comp = doc.compositions[compId];
  if (!comp) return [];
  const clips: AudioClip[] = [];
  const parent = new Map<string, string>();
  for (const [id, l] of Object.entries(comp.layers)) for (const k of l.children ?? []) parent.set(k, id);
  for (const [layerId, layer] of Object.entries(comp.layers)) {
    if (layer.type === 'comp' && layer.visible !== false && !trackOff(comp, layer, 'hidden') && !trackOff(comp, layer, 'muted') && staticValue(layer.props?.muted) !== true) {
      clips.push(...nestedClips(doc, comp, layerId, layer, parent, seen));
      continue;
    }
    if (layer.visible === false || trackOff(comp, layer, 'hidden') || trackOff(comp, layer, 'muted') || (layer.type !== 'audio' && layer.type !== 'video')) continue;
    const props = layer.props ?? {};
    if (layer.type === 'video' && staticValue(props.muted) === true) continue;
    const asset = staticValue(layer.type === 'audio' ? props.audio : props.video);
    if (typeof asset !== 'string' || !doc.assets[asset]) continue;
    // it plays where its groups let it, as the timeline shows it; a hidden group silences it
    let at = layer.in ?? 0, end = Math.min(layer.out ?? comp.duration, comp.duration), hidden = false;
    for (let p = parent.get(layerId); p; p = parent.get(p)) {
      const g = comp.layers[p];
      hidden ||= g.visible === false;
      at = Math.max(at, g.in ?? 0); end = Math.min(end, g.out ?? comp.duration);
    }
    if (hidden || end <= at) continue;
    // a start before the file's holds its first frame that long (a transition laid where the file has no frames:
    // plan G5.3): its sound starts with its frames
    const before = num(staticValue(props.start), 0), plainRate = props.rate === undefined || typeof props.rate === 'number';
    if (before < 0 && plainRate) {
      const r = clamp(num(staticValue(props.rate), 1), 0, 4);
      if (r > 0) at = Math.max(at, (layer.in ?? 0) - before / r);
      if (end <= at) continue;
    }
    const rateCurve = envelopeOf(props.rate, layer.in ?? 0, end, doc)?.map(([t, v]) => [t, clamp(v, 0, 4)] as [number, number]) ?? null;
    // backwards, the sound turned round; past four times, a time-lapse, silent (plan N5)
    const steadyRate = num(staticValue(props.rate), 1), reverse = !rateCurve && steadyRate < 0;
    if (!rateCurve && Math.abs(steadyRate) > MAX_SOUND_RATE) continue;
    const duration = end - at, rate = rateCurve ? curveAt(rateCurve, at) : clamp(Math.abs(steadyRate), 0, MAX_SOUND_RATE);
    const own = envelopeOf(props.gain, at, end, doc), lowCutCurve = envelopeOf(props.lowCut, at, end, doc);
    // the fader of its track and of the bus it feeds, over its own gain
    const mixer = trackMixer(comp, layer, at, end, doc);
    const envelope = mixer.curves.length ? sumCurves(own, (own ? 0 : num(staticValue(props.gain), 0)) + mixer.db, mixer.curves) : own ? own.map(([t, v]) => [t, v + mixer.db] as [number, number]) : null;
    const role = staticValue(props.role), visual = staticValue(props.visual);
    const start = Math.max(0, num(staticValue(props.start), 0));
    // looping: the section [start, loopEnd] wraps as long as the layer runs
    const loopEnd = num(staticValue(props.loopEnd), 0), loops = !reverse && staticValue(props.loop) === true && loopEnd > start + 0.01;
    // where the clip starts in its file: the video node's clock, so picture and sound agree
    const offset = mediaTime({ start: before < 0 && plainRate ? before : start, rate: reverse ? -rate : rate, loop: loops, loopEnd, ...(rateCurve ? { rateElapsed: curveIntegral(rateCurve, layer.in ?? 0, at) } : {}) }, at, layer.in ?? 0);
    // a cleaned voice beside its source: both play in step, mixed by the layer's clean amount
    const cleanAmount = clamp(num(staticValue(props.clean), 0), 0, 1), cleaned = doc.assets[asset].clean;
    const withClean = cleanAmount > 0 && !!cleaned && doc.assets[cleaned]?.type === 'audio';
    const first = clips.length;
    clips.push({
      layerId, asset, at, duration,
      // unsaid: a video's sound is someone speaking; a sound is what its names say, an effect otherwise
      role: SOUND_ROLES.includes(role as SoundRole) ? role as SoundRole : layer.type === 'video' ? 'voice' : NAMED.find(([re]) => re.test(`${layerId} ${layer.name ?? ''} ${asset} ${doc.assets[asset].name ?? ''}`))?.[1] ?? 'effect',
      weight: staticValue(props.weight) === 'hero' ? 'hero' : 'support',
      ...(SOUND_VISUALS.includes(visual as SoundVisual) ? { visual: visual as SoundVisual } : {}),
      cueShift: num(staticValue(props.cueShift), 0),
      // a group starting after the layer skips the beginning of its file
      offset,
      ...(loops ? { loopStart: start, loopEnd } : {}),
      gainDb: envelope ? envelope[0][1] : num(staticValue(props.gain), 0) + mixer.db,
      envelope,
      ...(() => {
        const p = panOf(comp, props, mixer.pan, at, end, doc);
        const channels = staticValue(props.channels), space = staticValue(props.space), width = clamp(num(staticValue(props.width), 1), 0, 2);
        return {
          ...(p.pan ? { pan: p.pan } : {}), ...(p.curve && p.curve.some(([, v]) => v !== p.pan) ? { panCurve: p.curve } : {}),
          ...(width !== 1 ? { width } : {}),
          ...(SOUND_CHANNELS.includes(channels as never) && channels !== 'stereo' ? { channels: channels as SoundChannels } : {}),
          ...(SOUND_SPACES.includes(space as never) && space !== 'default' ? { space: space as SoundSpace } : {}),
        };
      })(),
      fadeIn: clamp(num(staticValue(props.fadeIn), 0), 0, duration),
      fadeOut: clamp(num(staticValue(props.fadeOut), 0), 0, duration),
      ...(FADE_CURVES.includes(staticValue(props.fadeCurve) as FadeCurve) && staticValue(props.fadeCurve) !== 'linear' ? { fadeCurve: staticValue(props.fadeCurve) as FadeCurve } : {}),
      rate,
      ...(reverse ? { reverse: true } : {}),
      ...(rateCurve ? { rateCurve } : {}),
      voice: typeof staticValue(props.voice) === 'string' ? String(staticValue(props.voice)) : 'none',
      semitones: clamp(num(staticValue(props.semitones), 0), -12, 12),
      keepPitch: staticValue(props.keepPitch) === true,
      lowCut: Math.max(0, lowCutCurve ? lowCutCurve[0][1] : num(staticValue(props.lowCut), 0)),
      lowCutCurve,
      highCut: Math.max(0, num(staticValue(props.highCut), 0)),
      ...(Array.isArray(staticValue(props.eq))
        ? { eqLow: 0, eqMid: 0, eqMidFreq: 1000, eqHigh: 0, ...(activeBands(bandsOf(props, staticValue)).length ? { eq: activeBands(bandsOf(props, staticValue)) } : {}) }
        : {
          eqLow: clamp(num(staticValue(props.eqLow), 0), -24, 12),
          eqMid: clamp(num(staticValue(props.eqMid), 0), -24, 12),
          eqMidFreq: clamp(num(staticValue(props.eqMidFreq), 1000), 200, 8000),
          eqHigh: clamp(num(staticValue(props.eqHigh), 0), -24, 12),
        }),
      ...(staticValue(props.dynamics) && typeof staticValue(props.dynamics) === 'object'
        ? { compress: 0, ...(dynamicsActive(dynamicsOf(staticValue(props.dynamics), clamp(num(staticValue(props.compress), 0), 0, 1))) ? { dynamics: dynamicsOf(staticValue(props.dynamics), clamp(num(staticValue(props.compress), 0), 0, 1)) } : {}) }
        : { compress: clamp(num(staticValue(props.compress), 0), 0, 1) }),
      reverb: clamp(num(staticValue(props.reverb), 0), 0, 1),
    });
    if (withClean) {
      // the voice is the sum of both: the original lowered, the cleaned one beside it (identical in their speech, so the voice keeps its level)
      const orig = clips[first], db = (k: number) => 20 * Math.log10(k);
      const shift = (c: AudioClip, k: number): AudioClip => ({ ...c, share: db(k), gainDb: c.gainDb + db(k), envelope: c.envelope?.map(([t, v]) => [t, v + db(k)] as [number, number]) ?? null });
      const clean = shift({ ...orig, asset: cleaned! }, cleanAmount);
      if (cleanAmount >= 1) clips[first] = clean;
      else { clips[first] = shift(orig, 1 - cleanAmount); clips.push(clean); }
    }
  }
  crossfades(comp, clips);
  trackCrossfades(comp, clips);
  edgeFades(clips);
  return clips.sort((a, b) => a.at - b.at);
}

/**
 * The sounds of the composition a comp layer shows, in the time of the one
 * holding it: its clips placed by the layer's in point, start and speed
 * (looping as the layer loops), cut to where the layer and its groups show
 * it. A time override (remap) has no clock to follow: its composition's
 * sounds stay silent there.
 */
function nestedClips(doc: TrammeDoc, comp: Composition, layerId: string, layer: Composition['layers'][string], parent: Map<string, string>, seen: ReadonlySet<string>): AudioClip[] {
  const props = layer.props ?? {}, child = staticValue(props.comp);
  if (typeof child !== 'string' || !doc.compositions[child] || seen.has(child)) return [];
  const remap = props.remap;
  if (remap !== undefined && remap !== null) return [];
  const speed = num(staticValue(props.speed), 1), start = num(staticValue(props.start), 0);
  if (!(speed > 0)) return [];
  // where it shows: its own span, within its groups'
  let lin = layer.in ?? 0, lout = Math.min(layer.out ?? comp.duration, comp.duration);
  for (let p = parent.get(layerId); p; p = parent.get(p)) {
    const g = comp.layers[p];
    if (g.visible === false) return [];
    lin = Math.max(lin, g.in ?? 0); lout = Math.min(lout, g.out ?? comp.duration);
  }
  if (lout <= lin) return [];
  const inner = audioClips(doc, child, new Set([...seen, child]));
  const length = doc.compositions[child].duration;
  // a looping layer plays its composition again and again: as many times as it shows
  const cycles = staticValue(props.loop) === true && length > 0 ? Math.ceil(((lout - (layer.in ?? 0)) * speed + start) / length) + 1 : 1;
  const out: AudioClip[] = [];
  for (let k = 0; k < cycles; k++) {
    // the shot's time t is the film's time toFilm(t)
    const toFilm = (t: number) => (layer.in ?? 0) + (t + k * length - start) / speed;
    for (const c of inner) {
      const at = toFilm(c.at), end = toFilm(c.at + c.duration);
      const from = Math.max(at, lin), to = Math.min(end, lout);
      if (to <= from) continue;
      // its file runs `rate` seconds per second of the shot, so rate × speed per second of the film
      const fileRate = c.rate * speed;
      const remapCurve = (curve: [number, number][] | null | undefined, scale = 1) => curve?.map(([t, v]) => [toFilm(t), v * scale] as [number, number]) ?? null;
      out.push({
        ...c,
        layerId: `${layerId}/${c.layerId}`,
        at: from, duration: to - from,
        offset: c.offset + (from - at) * fileRate,
        rate: fileRate,
        envelope: remapCurve(c.envelope),
        ...(c.rateCurve ? { rateCurve: remapCurve(c.rateCurve, speed) } : {}),
        ...(c.lowCutCurve ? { lowCutCurve: remapCurve(c.lowCutCurve) } : {}),
        ...(c.panCurve ? { panCurve: remapCurve(c.panCurve)! } : {}),
        fadeIn: from > at ? 0 : Math.min(c.fadeIn / speed, to - from),
        fadeOut: to < end ? 0 : Math.min(c.fadeOut / speed, to - from),
      });
    }
  }
  return out;
}

/**
 * Two sounds that overlap on one track of a sequence cross over their overlap (plan M2): the first falls as the
 * second rises, at equal power, unless a transition already says how they cross.
 */
function trackCrossfades(comp: Composition, clips: AudioClip[]) {
  if (comp.kind !== 'sequence') return;
  const trackOf = (c: AudioClip) => (c.layerId.includes('/') ? undefined : comp.layers[c.layerId]?.track);
  const sorted = clips.filter((c) => trackOf(c) !== undefined).sort((a, b) => a.at - b.at);
  for (let i = 0; i < sorted.length; i++) for (let j = i + 1; j < sorted.length; j++) {
    const a = sorted[i], b = sorted[j];
    if (trackOf(a) !== trackOf(b) || a.asset === b.asset && a.layerId === b.layerId) continue;
    const from = b.at, to = Math.min(a.at + a.duration, b.at + b.duration);
    if (to - from < 0.01 || b.at <= a.at) continue;
    if (!a.cross?.out) a.cross = { ...a.cross, out: [from, to], curve: a.cross?.curve ?? 'equalPower' };
    if (!b.cross?.in) b.cross = { ...b.cross, in: [from, to], curve: b.cross?.curve ?? 'equalPower' };
  }
}

/**
 * The sounds of two shots joined by a transition cross with the picture, by
 * default: over the transition's window, the incoming clip rises and the
 * outgoing one falls (equal power), the outgoing silent after it.
 */
function crossfades(comp: Composition, clips: AudioClip[]) {
  // a layer may play two clips (its voice and the same cleaned): both cross
  const byLayer = new Map<string, AudioClip[]>();
  for (const c of clips) byLayer.set(c.layerId, [...(byLayer.get(c.layerId) ?? []), c]);
  for (const [id, layer] of Object.entries(comp.layers)) {
    for (const e of layer.effects ?? []) {
      if (!isCutTransition(e) || e.enabled === false || staticValue(e.props?.sound) === false) continue;
      const from = staticValue(e.props?.from), duration = num(staticValue(e.props?.duration), 0.5);
      const curveName = staticValue(e.props?.soundCurve), curve = SOUND_CURVES.includes(curveName as SoundCurve) ? curveName as SoundCurve : 'equalPower';
      // the sound before (J) or after (L) the picture (plan G7): the incoming clip starts that much earlier in its
      // file, or the outgoing one runs on that much after its picture, as far as its file allows
      const shift = clamp(num(staticValue(e.props?.soundShift), 0), -2, 2);
      const start = (layer.in ?? 0) + shift, window: [number, number] = [start, start + Math.max(0.01, duration)];
      for (const c of byLayer.get(id) ?? []) {
        if (shift < 0) { const back = Math.min(-shift, c.offset / Math.max(c.rate, 1e-3)); c.at -= back; c.duration += back; c.offset -= back * c.rate; }
        c.cross = { ...c.cross, in: window, curve };
      }
      for (const c of typeof from === 'string' ? byLayer.get(from) ?? [] : []) {
        if (shift > 0) c.duration += shift;
        c.cross = { ...c.cross, out: window, curve };
      }
    }
  }
}

/** the channels a sound plays (plan M9) and the rooms of its reverb */
export const SOUND_CHANNELS = ['stereo', 'mono', 'swap', 'left', 'right'] as const;
export type SoundChannels = Exclude<(typeof SOUND_CHANNELS)[number], 'stereo'>;
export const SOUND_SPACES = ['default', 'room', 'hall', 'plate', 'spring', 'outdoor'] as const;
export type SoundSpace = Exclude<(typeof SOUND_SPACES)[number], 'default'>;

/**
 * Where a sound sits, left (-1) to right (1), over [at, end] (plan M9): its
 * own pan, keyed or still, or the place of the layer it follows across the
 * frame (its x from the left edge to the right one), with the track's pan
 * added. A still pan comes back as `pan`, a moving one as `curve` too.
 */
function panOf(comp: Composition, props: Record<string, unknown>, mixerPan: number, at: number, end: number, doc: TrammeDoc): { pan: number; curve?: [number, number][] } {
  const followId = staticValue(props.panFollow), followed = typeof followId === 'string' ? comp.layers[followId] : undefined;
  let curve: [number, number][] | null = null, still = num(staticValue(props.pan), 0);
  if (followed) {
    const pos = followed.transform?.position, keys = propKind(pos) === 'keyframes' ? (pos as { $k: Keyframe[] }).$k : null;
    const xAt = (t: number) => {
      const v = keys ? sampleKeyframes('vec2', keys, t, doc.tokens ?? {}) : staticValue(pos);
      return Array.isArray(v) ? num(v[0], comp.width / 2) : comp.width / 2;
    };
    const toPan = (x: number) => clamp((x / Math.max(1, comp.width)) * 2 - 1, -1, 1);
    if (keys) {
      const times = new Set<number>([at, end]);
      for (let t = at; t < end; t += 1 / ENVELOPE_RATE) times.add(+t.toFixed(4));
      curve = [...times].sort((a, b) => a - b).map((t) => [t, toPan(xAt(t))]);
    } else still = toPan(xAt(at));
  } else curve = envelopeOf(props.pan, at, end, doc);
  if (curve) {
    const moved = curve.map(([t, v]): [number, number] => [t, clamp(v + mixerPan, -1, 1)]);
    return { pan: moved[0][1], curve: moved };
  }
  return { pan: clamp(still + mixerPan, -1, 1) };
}

/** how a transition's sounds cross (plan G7) */
export type SoundCurve = 'equalPower' | 'linear' | 'sCurve' | 'cut';
export const SOUND_CURVES: readonly SoundCurve[] = ['equalPower', 'linear', 'sCurve', 'cut'];
/** the shapes of a clip's fades (plan M2) */
export const FADE_CURVES = ['linear', 'equalPower', 'log', 'sCurve'] as const;
export type FadeCurve = (typeof FADE_CURVES)[number];
/** a fade's gain at u (0: silent, 1: full) in its shape: the logarithmic one even in decibels over 60 dB */
export function fadeShape(u: number, curve: FadeCurve | undefined): number {
  const x = Math.min(1, Math.max(0, u));
  switch (curve) {
    case 'equalPower': return Math.sin((Math.PI / 2) * x);
    case 'log': return x <= 0 ? 0 : Math.pow(10, (-60 * (1 - x)) / 20) * Math.min(1, x * 50);
    case 'sCurve': return x * x * (3 - 2 * x);
    default: return x;
  }
}

/** how a composition's sound is finished (its `sound` settings): the loudness of the master, null as mixed; the share of the room the effects have in common */
export interface SoundMix { loudness: number | null; room: number }
export const DEFAULT_LOUDNESS = -14;
export const DEFAULT_ROOM = 0.15;

export function soundMix(comp: Composition): SoundMix {
  const s = comp.sound;
  const loudness = s?.loudness === null ? null : num(staticValue(s?.loudness), DEFAULT_LOUDNESS);
  return { loudness: loudness === null ? null : clamp(loudness, -31, -6), room: clamp(num(staticValue(s?.room), DEFAULT_ROOM), 0, 1) };
}

/** a sampled curve's value at t, straight between its points, held past its ends */
export function curveAt(e: [number, number][], t: number): number {
  let i = 0;
  while (i < e.length - 2 && e[i + 1][0] <= t) i++;
  const [t0, v0] = e[i], [t1, v1] = e[Math.min(i + 1, e.length - 1)];
  return t <= t0 ? v0 : t >= t1 ? v1 : v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
}

/** ∫ of a sampled curve (linear between its samples) from a to b: exact, the samples cut it */
export function curveIntegral(e: [number, number][], a: number, b: number): number {
  return integrate((t) => curveAt(e, t), a, b, e.map(([t]) => t));
}

/**
 * The file time a clip plays at composition time t (no loop wrap): its
 * offset, then the file at its speed, or at the integral of its speed curve.
 */
export function clipFileTime(c: AudioClip, t: number): number {
  return c.offset + (c.rateCurve ? curveIntegral(c.rateCurve, c.at, t) : (t - c.at) * c.rate);
}

/** the clip's gain (linear, 1 = as recorded) at composition time t: its curve or its level, times its fades */
export function gainAt(c: AudioClip, t: number): number {
  const dB = c.envelope ? curveAt(c.envelope, t) : c.gainDb;
  const end = c.at + c.duration;
  const fade = Math.min(1, c.fadeIn > 0 ? (t - c.at) / c.fadeIn : 1, c.fadeOut > 0 ? (end - t) / c.fadeOut : 1);
  return Math.pow(10, dB / 20) * fadeShape(fade, c.fadeCurve) * crossAt(c, t);
}

/** a crossfade's share of the clip at t: equal power by default, so the two clips keep the level between them; straight, in an S, or a cut in the middle as the transition says (plan G7) */
function crossAt(c: AudioClip, t: number): number {
  const x = (w: [number, number]) => Math.min(1, Math.max(0, (t - w[0]) / (w[1] - w[0])));
  const rise = (u: number) => (c.cross?.curve === 'linear' ? u : c.cross?.curve === 'sCurve' ? u * u * (3 - 2 * u) : c.cross?.curve === 'cut' ? (u >= 0.5 ? 1 : 0) : Math.sin((Math.PI / 2) * u));
  const fall = (u: number) => (c.cross?.curve === 'linear' ? 1 - u : c.cross?.curve === 'sCurve' ? 1 - u * u * (3 - 2 * u) : c.cross?.curve === 'cut' ? (u < 0.5 ? 1 : 0) : Math.cos((Math.PI / 2) * u));
  let k = 1;
  if (c.cross?.in) k *= rise(x(c.cross.in));
  if (c.cross?.out) { const o = x(c.cross.out); k *= o >= 1 ? 0 : fall(o); }
  return k;
}

/**
 * The pitch ratio a clip's voice stage applies at t: the semitones of the
 * pitch voice, and the inverse of its speed when it keeps its pitch; 1 when
 * it moves nothing (no worklet then).
 */
export function pitchRatio(c: AudioClip, t: number): number {
  let k = c.voice === 'pitch' ? Math.pow(2, c.semitones / 12) : 1;
  if (c.keepPitch) { const rate = c.rateCurve ? curveAt(c.rateCurve, t) : c.rate; if (rate > 0.05) k /= rate; }
  return Math.min(4, Math.max(0.25, k));
}

/** whether a clip needs the pitch worklet */
export const needsPitch = (c: AudioClip) => (c.voice === 'pitch' && c.semitones !== 0) || (c.keepPitch && (!!c.rateCurve || Math.abs(c.rate - 1) > 1e-6));

/** whether the clip's gain moves (a curve, fades, a crossfade): it is then sampled over time */
export const gainMoves = (c: AudioClip) => !!c.envelope || c.fadeIn > 0 || c.fadeOut > 0 || !!c.cross;

// ── what a sound is like ─────────────────────────────────────
export interface SoundFigures {
  /** seconds */
  duration: number;
  /** loudest sample, dBFS (0 = the top) */
  peakDb: number;
  /** average level over the sound, dBFS */
  rmsDb: number;
  /** loudest 400 ms, dBFS: how loud it sounds */
  loudDb: number;
  /** time of its loudest 10 ms: the moment it lands on (the hit, the pass of a whoosh, the top of a riser) */
  peakAt: number;
  /** where its sound starts and ends (40 dB under its loudest moment) */
  start: number;
  end: number;
}

const db = (x: number) => (x > 0 ? +(20 * Math.log10(x)).toFixed(1) : -120);

/** Largest level loss when a stereo mix is heard through one mono speaker. */
export function monoLoss(channels: Float32Array[], sampleRate: number, window = 0.4): { lossDb: number; at: number } | null {
  if (channels.length < 2 || !Number.isFinite(sampleRate) || sampleRate <= 0) return null;
  const [left, right] = channels, length = Math.min(left.length, right.length);
  const size = Math.max(1, Math.round(sampleRate * window));
  let worst: { lossDb: number; at: number } | null = null;
  for (let from = 0; from < length; from += size) {
    const to = Math.min(length, from + size);
    let stereo = 0, mono = 0;
    for (let i = from; i < to; i++) {
      const l = left[i], r = right[i], m = (l + r) / 2;
      stereo += (l * l + r * r) / 2;
      mono += m * m;
    }
    const stereoRms = Math.sqrt(stereo / (to - from));
    if (stereoRms < 0.001) continue;
    const monoRms = Math.sqrt(mono / (to - from));
    const lossDb = 20 * Math.log10(stereoRms / Math.max(monoRms, 1e-9));
    if (!worst || lossDb > worst.lossDb) worst = { lossDb, at: (from + to) / (2 * sampleRate) };
  }
  return worst;
}

/** peak, levels, the moment it lands on, where it starts and ends: what the assistant reads of a sound it cannot hear */
export function soundFigures(channels: Float32Array[], sampleRate: number): SoundFigures {
  const n = channels[0]?.length ?? 0;
  const win = Math.max(1, Math.round(sampleRate / 100));
  const energy: number[] = [];
  let peak = 0, sum = 0;
  for (let i = 0; i < n; i += win) {
    let e = 0;
    const to = Math.min(n, i + win);
    for (let j = i; j < to; j++) {
      let s = 0;
      for (const c of channels) { const v = c[j]; s += v * v; const a = Math.abs(v); if (a > peak) peak = a; }
      e += s / channels.length;
    }
    sum += e;
    energy.push(e / (to - i));
  }
  const loudest = energy.reduce((best, e, i) => (e > energy[best] ? i : best), 0);
  const floor = (energy[loudest] ?? 0) * 1e-4;
  const first = energy.findIndex((e) => e > floor), last = energy.length - 1 - [...energy].reverse().findIndex((e) => e > floor);
  // 400 ms windows: 40 of 10 ms
  let loud = 0, run = 0;
  for (let i = 0; i < energy.length; i++) { run += energy[i]; if (i >= 40) run -= energy[i - 40]; loud = Math.max(loud, run / Math.min(40, i + 1)); }
  const sec = (i: number) => +(Math.min(n, i * win) / sampleRate).toFixed(3);
  return {
    duration: +(n / sampleRate).toFixed(3),
    peakDb: db(peak),
    rmsDb: db(Math.sqrt(sum / Math.max(1, n))),
    loudDb: db(Math.sqrt(loud)),
    // the middle of its loudest window (the last one may be shorter)
    peakAt: +((sec(loudest) + sec(loudest + 1)) / 2).toFixed(3),
    start: first < 0 ? 0 : sec(first),
    end: first < 0 ? 0 : sec(last + 1),
  };
}
