// The synthetic voice by scene (plan M13): the words for each scene of the
// film, cut into sentences, each made by the provider on its own and laid on
// one voice track from where its scene begins. A sentence changed is made
// again alone; the others keep their sound. The words are said with the
// pronunciations given, the pauses written as [pause 1] or "..." keep their
// silence, the speed is the clips' own (the pitch kept), and the captions
// follow the sentences as they are laid.

import { applyOps, pointer, removeLayersOps, staticValue, type Composition, type Op, type Transcript, type TrammeDoc } from '@tramme/core';
import { sentencesOf } from './takes.ts';
import { shotStarts, takeOps } from './voiceover.ts';
import { voiceTrackOps } from './voice-shortlist.ts';

/** what is kept in the document (meta.voiceScript) */
export interface VoiceScript {
  provider?: string;
  voice?: string;
  /** 0.7 to 1.5: the clips played faster or slower, their pitch kept */
  speed: number;
  /** how it is said: words the provider reads ("warm and calm") */
  style: string;
  /** a word said another way: « Tramme » → « Tram » */
  say: Record<string, string>;
  /** the words of each scene, by the time it begins */
  scenes: { at: number; text: string }[];
  /** the sentences made: their sound, its length, the words it was made from */
  made: Record<string, { asset: string; seconds: number }>;
  /** the voice track it lays on, the clips laid, the captions */
  track?: string;
  layers?: string[];
  captions?: { layer: string; asset: string } | null;
}

export const SPEED = { min: 0.7, max: 1.5 };

export const emptyScript = (): VoiceScript => ({ speed: 1, style: '', say: {}, scenes: [], made: {} });

/** the script kept in the document, read whatever was written there */
export function scriptOf(doc: TrammeDoc): VoiceScript {
  const v = doc.meta.voiceScript as Partial<VoiceScript> | undefined;
  if (!v || typeof v !== 'object') return emptyScript();
  return {
    ...emptyScript(), ...v,
    speed: typeof v.speed === 'number' ? Math.min(SPEED.max, Math.max(SPEED.min, v.speed)) : 1,
    say: v.say && typeof v.say === 'object' ? v.say : {},
    scenes: Array.isArray(v.scenes) ? v.scenes.filter((x) => x && typeof x.at === 'number' && typeof x.text === 'string') : [],
    made: v.made && typeof v.made === 'object' ? v.made : {},
  };
}

/** the scenes of the film: one per shot, the words already written for it kept */
export function scenesFor(c: Composition, had: VoiceScript['scenes']): VoiceScript['scenes'] {
  const starts = shotStarts(c);
  return starts.map((at) => ({ at, text: had.find((x) => Math.abs(x.at - at) < 0.5 / c.fps)?.text ?? '' }));
}

/** a sentence to say: its words, the silence after it */
export interface Line { key: string; scene: number; text: string; pause: number }

const PAUSE = /\[\s*(?:pause|silence)\s*([\d.,]*)\s*s?\s*\]|\.\.\.|…/giu;

/** the words with the pauses taken out, and the silence they asked for (a bare one: half a second) */
function pauses(text: string): { text: string; pause: number } {
  let pause = 0;
  const clean = text.replace(PAUSE, (_m, n: string | undefined) => { pause += n ? Number(n.replace(',', '.')) || 0.5 : 0.5; return ' '; }).replace(/\s+/g, ' ').trim();
  return { text: clean, pause };
}

/** a short key for what a sentence will sound like: its words as said, the voice, the tone */
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };

/** the words as the provider is given them: each word to say another way replaced, whole words only */
export function spoken(text: string, say: Record<string, string>): string {
  let out = text;
  for (const [word, as] of Object.entries(say)) {
    if (!word.trim() || !as.trim()) continue;
    const w = word.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${w}(?![\\p{L}\\p{N}])`, 'giu'), as.trim());
  }
  return out;
}

/** every sentence of the script, scene by scene, with the key of the sound it needs */
export function linesOf(s: VoiceScript): Line[] {
  const out: Line[] = [];
  s.scenes.forEach((scene, i) => {
    for (const raw of sentencesOf(scene.text.replace(/\[\s*(?:pause|silence)[^\]]*\]/giu, (m) => `\n${m.replace(/\./g, ',').replace(/[!?]/g, '')}\n`))) {
      const { text, pause } = pauses(raw);
      if (!text) { if (out.length) out[out.length - 1].pause += pause; continue; }
      out.push({ key: hash([spoken(text, s.say), s.provider ?? '', s.voice ?? '', s.style].join('|')), scene: i, text, pause });
    }
  });
  return out;
}

/** what is left to make: the sentences with no sound yet, their characters (what the providers count) */
export function toMake(s: VoiceScript): { lines: Line[]; characters: number } {
  const lines = linesOf(s).filter((l) => !s.made[l.key]);
  return { lines, characters: lines.reduce((n, l) => n + spoken(l.text, s.say).length, 0) };
}

/** where each made sentence goes: from its scene's start, one after the other, each followed by its pause */
export function placementsOf(s: VoiceScript): { line: Line; at: number; seconds: number }[] {
  const out: { line: Line; at: number; seconds: number }[] = [];
  let scene = -1, t = 0;
  for (const line of linesOf(s)) {
    const made = s.made[line.key];
    if (!made) continue;
    if (line.scene !== scene) { scene = line.scene; t = Math.max(t, s.scenes[scene].at); }
    const seconds = made.seconds / s.speed;
    out.push({ line, at: +t.toFixed(4), seconds: +seconds.toFixed(4) });
    t += seconds + line.pause;
  }
  return out;
}

/** the words of the laid sentences as a transcript: each sentence's words spread over its clip by their letters */
export function transcriptOf(s: VoiceScript): Transcript {
  const words: Transcript['words'] = [];
  let end = 0;
  for (const p of placementsOf(s)) {
    const list = p.line.text.split(/\s+/).filter(Boolean), letters = list.reduce((n, w) => n + w.length, 0) || 1;
    let t = p.at;
    for (const w of list) { const d = (p.seconds * w.length) / letters; words.push({ w, s: +t.toFixed(3), e: +(t + d).toFixed(3) }); t += d; }
    end = Math.max(end, p.at + p.seconds);
  }
  return { version: 1, duration: +end.toFixed(3), words, madeBy: ['voice-script'] };
}

/**
 * The made sentences laid on the voice track (a new one the first time),
 * those laid before taken away, at the script's speed with the pitch kept,
 * and the script kept in the document; one change.
 */
export function layScriptOps(doc: TrammeDoc, compId: string, s: VoiceScript, names: (line: Line) => string): { ops: Op[]; script: VoiceScript } {
  const ops: Op[] = [];
  let d = doc;
  const run = (more: Op[]) => { ops.push(...more); d = applyOps(d, more).doc; };
  const c = d.compositions[compId];
  const gone = (s.layers ?? []).filter((id) => c.layers[id]);
  if (gone.length) run(removeLayersOps(d, compId, gone));
  let track = s.track && d.compositions[compId].tracks?.some((x) => x.id === s.track && x.kind === 'audio') ? s.track : undefined;
  if (!track) { const made = voiceTrackOps(d, compId); run(made.ops); track = made.id; }
  const layers: string[] = [];
  for (const p of placementsOf(s)) {
    const made = s.made[p.line.key];
    const asset = d.assets[made.asset];
    if (!asset) continue;
    const r = takeOps(d, compId, made.asset, { src: asset.src, name: names(p.line), duration: p.seconds }, p.at, track);
    if (!r) continue;
    run(r.ops);
    layers.push(r.id);
    if (s.speed !== 1) {
      const base = pointer('compositions', compId, 'layers', r.id, 'props');
      run([{ op: 'add', path: `${base}/rate`, value: s.speed }, { op: 'add', path: `${base}/keepPitch`, value: true }]);
    }
  }
  const script: VoiceScript = { ...s, track, layers };
  run([{ op: 'add', path: pointer('meta', 'voiceScript'), value: script }]);
  return { ops, script };
}

/** the sentences made earlier that the script no longer says: their sounds stay in the project, forgotten here */
export function keepMade(s: VoiceScript): VoiceScript['made'] {
  const keys = new Set(linesOf(s).map((l) => l.key));
  return Object.fromEntries(Object.entries(s.made).filter(([k]) => keys.has(k)));
}

/** the captions layer still in the composition */
export const captionsAlive = (c: Composition, s: VoiceScript) => !!s.captions && c.layers[s.captions.layer]?.type === 'captions' && staticValue(c.layers[s.captions.layer].props?.transcript) === s.captions.asset;
