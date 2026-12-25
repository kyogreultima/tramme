// Subtitles exported with a film (plan D17): the captions of the composition
// (captionCues) in the part of the film exported, written as SRT, WebVTT
// (its words timed), ASS (the caption layer's look: font, size, colours,
// background or outline, place, and the spoken word highlighted as the
// layer highlights it) or plain text.

import { isTranscript, parseColor, staticValue, type TrammeDoc } from '@tramme/core';
import { captionCues, toSrt, type Cue } from './premiere.ts';

export type SubtitleFormat = 'srt' | 'vtt' | 'ass' | 'txt';

export interface SubtitleTrack {
  cues: Cue[];
  /** the transcripts' language (ISO 639-1 or -3, as the transcription gave it), when they say one */
  language?: string;
}

/** the captions of a composition within [from, to) of its time, moved to start at 0 (the part of the film exported) */
export function subtitleTrack(doc: TrammeDoc, compId: string, readJson: (asset: string) => unknown, range?: [number, number]): SubtitleTrack {
  const [a, b] = range ?? [0, doc.compositions[compId]?.duration ?? Infinity];
  const clip = (x: number) => Math.min(b, Math.max(a, x)) - a;
  const cues = captionCues(doc, compId, readJson)
    .filter((c) => c.to > a && c.from < b)
    .map((c) => ({ ...c, from: clip(c.from), to: clip(c.to), words: c.words?.filter((w) => w.to > a && w.from < b).map((w) => ({ ...w, from: clip(w.from), to: clip(w.to) })) }))
    .filter((c) => c.to > c.from);
  let language: string | undefined;
  for (const id of doc.compositions[compId]?.order ?? []) {
    const l = doc.compositions[compId].layers[id];
    const asset = l?.type === 'captions' ? staticValue(l.props?.transcript) : null;
    const t = typeof asset === 'string' ? readJson(asset) : null;
    if (isTranscript(t) && t.language) { language = t.language; break; }
  }
  return { cues, ...(language ? { language } : {}) };
}

const clock = (s: number, sep: string, msDigits: 2 | 3) => {
  const ms = Math.round(s * 1000), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, sec = Math.floor(ms / 1000) % 60;
  const frac = msDigits === 3 ? String(ms % 1000).padStart(3, '0') : String(Math.floor((ms % 1000) / 10)).padStart(2, '0');
  return `${msDigits === 3 ? String(h).padStart(2, '0') : h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}${sep}${frac}`;
};

/** WebVTT, each word after the first preceded by its time (karaoke timing that players and the MP4/WebM track keep) */
export function toVtt(cues: Cue[]): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const body = cues.map((c) => {
    const text = c.words && c.words.length > 1
      ? c.words.map((w, i) => (i === 0 ? esc(w.w) : `<${clock(w.from, '.', 3)}>${esc(w.w)}`)).join(' ')
      : esc(c.text);
    return `${clock(c.from, '.', 3)} --> ${clock(c.to, '.', 3)}\n${text}\n`;
  }).join('\n');
  return `WEBVTT\n\n${body}`;
}

/** plain text: the words as said, a new paragraph after a pause of more than PAUSE seconds */
export function toTxt(cues: Cue[]): string {
  const PAUSE = 1.5;
  let out = '';
  cues.forEach((c, i) => { out += i === 0 ? c.text : `${c.from - cues[i - 1].to > PAUSE ? '\n\n' : ' '}${c.text}`; });
  return out ? `${out}\n` : '';
}

/** an ASS colour: &HAABBGGRR, its alpha counted as transparency */
function assColor(css: unknown, fallback = '#FFFFFF'): string {
  const [r, g, b, a] = parseColor(typeof css === 'string' ? css : fallback);
  const hex = (x: number) => Math.round(x).toString(16).padStart(2, '0').toUpperCase();
  return `&H${hex((1 - a) * 255)}${hex(b)}${hex(g)}${hex(r)}`;
}

const assText = (s: string) => s.replace(/\\/g, '\\\\').replace(/\{/g, '\\{').replace(/\}/g, '\\}').replace(/\n/g, '\\N');

/** Advanced SubStation Alpha: a style for each caption layer, its place, and each spoken word highlighted in its time as the layer highlights it */
export function toAss(doc: TrammeDoc, compId: string, cues: Cue[]): string {
  const comp = doc.compositions[compId];
  const prop = (id: string | undefined, name: string, def: unknown) => {
    const v = id ? staticValue(comp.layers[id]?.props?.[name]) : undefined;
    return v === undefined || v === null ? def : v;
  };
  const styleName = (id: string | undefined) => (id ? `L_${id.replace(/[^A-Za-z0-9_]/g, '_')}` : 'Default');
  const layers = [...new Set(cues.map((c) => c.layer))];
  const styles = layers.map((id) => {
    const fontId = prop(id, 'font', null) as string | null, family = fontId ? doc.assets[fontId]?.family || 'sans-serif' : 'sans-serif';
    const box = prop(id, 'box', null), stroke = prop(id, 'stroke', null), sw = Number(prop(id, 'strokeWidth', 0));
    const pad = prop(id, 'boxPadding', [28, 14]) as number[];
    // a background: an opaque box around the text (its padding as the box's border); an outline otherwise
    const border = typeof box === 'string' ? `3,${Math.round(Math.max(pad[1] ?? 0, 1))},0` : `1,${typeof stroke === 'string' ? Math.round(sw) : 0},0`;
    const outline = typeof box === 'string' ? assColor(box) : assColor(stroke ?? '#000000');
    return `Style: ${styleName(id)},${family},${Math.round(Number(prop(id, 'size', 72)))},${assColor(prop(id, 'color', '#FFFFFF'))},${assColor(prop(id, 'activeColor', '#2EC4B6'))},${outline},${typeof box === 'string' ? assColor(box) : '&H80000000'},${Number(prop(id, 'weight', 800)) >= 600 ? -1 : 0},0,0,0,100,100,0,0,${border},5,0,0,0,1`;
  });
  const events: string[] = [];
  for (const c of cues) {
    const id = c.layer, upper = prop(id, 'uppercase', false) === true, highlight = prop(id, 'highlight', 'color');
    const tr = id ? comp.layers[id]?.transform : undefined, pos = staticValue(tr?.position) as number[] | undefined;
    const at = Array.isArray(pos) ? `{\\pos(${Math.round(pos[0])},${Math.round(pos[1])})}` : `{\\pos(${Math.round(comp.width / 2)},${Math.round(comp.height * 0.8)})}`;
    const word = (w: string) => assText(upper ? w.toUpperCase() : w);
    const line = (from: number, to: number, text: string) => { if (to > from) events.push(`Dialogue: 0,${clock(from, '.', 2)},${clock(to, '.', 2)},${styleName(id)},,0,0,0,,${at}${text}`); };
    const words = c.words ?? [];
    if (highlight !== 'color' || words.length < 2) { line(c.from, c.to, words.length ? words.map((w) => word(w.w)).join(' ') : word(c.text)); continue; }
    // the spoken word in the active colour while it is said, the others in the layer's colour
    const active = assColor(prop(id, 'activeColor', '#2EC4B6')), base = assColor(prop(id, 'color', '#FFFFFF'));
    const said = (k: number) => words.map((w, i) => (i === k ? `{\\1c${active}}${word(w.w)}{\\1c${base}}` : word(w.w))).join(' ');
    line(c.from, words[0].from, said(-1));
    words.forEach((w, k) => line(w.from, k + 1 < words.length ? words[k + 1].from : c.to, said(k)));
  }
  return [
    '[Script Info]', 'ScriptType: v4.00+', `PlayResX: ${comp.width}`, `PlayResY: ${comp.height}`, 'WrapStyle: 0', 'ScaledBorderAndShadow: yes', '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    ...styles, '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...events, '',
  ].join('\n');
}

/** the subtitles of a track in a format: the text of the file, its extension and its type */
export function subtitleFile(doc: TrammeDoc, compId: string, track: SubtitleTrack, format: SubtitleFormat): { text: string; ext: string; mime: string } {
  switch (format) {
    case 'vtt': return { text: toVtt(track.cues), ext: 'vtt', mime: 'text/vtt' };
    case 'ass': return { text: toAss(doc, compId, track.cues), ext: 'ass', mime: 'text/x-ssa' };
    case 'txt': return { text: toTxt(track.cues), ext: 'txt', mime: 'text/plain' };
    default: return { text: toSrt(track.cues), ext: 'srt', mime: 'application/x-subrip' };
  }
}

/** a document whose caption layers are hidden: the film without its burned-in captions, when they go apart */
export function withoutCaptions(doc: TrammeDoc): TrammeDoc {
  const out: TrammeDoc = { ...doc, compositions: { ...doc.compositions } };
  for (const [cid, c] of Object.entries(doc.compositions)) {
    if (!Object.values(c.layers).some((l) => l.type === 'captions')) continue;
    out.compositions[cid] = { ...c, layers: Object.fromEntries(Object.entries(c.layers).map(([id, l]) => [id, l.type === 'captions' ? { ...l, visible: false } : l])) };
  }
  return out;
}

/** whether a composition has captions to export (a caption layer showing, with its transcript) */
export const hasCaptions = (doc: TrammeDoc, compId: string): boolean =>
  Object.values(doc.compositions[compId]?.layers ?? {}).some((l) => l.type === 'captions' && l.visible !== false && typeof staticValue(l.props?.transcript) === 'string');

const THREE: Record<string, string> = {
  ar: 'ara', bn: 'ben', ca: 'cat', cs: 'ces', da: 'dan', de: 'deu', el: 'ell', en: 'eng', es: 'spa', fa: 'fas', fi: 'fin', fr: 'fra', ha: 'hau', he: 'heb', hi: 'hin',
  hu: 'hun', id: 'ind', ig: 'ibo', it: 'ita', ja: 'jpn', ko: 'kor', ln: 'lin', ms: 'msa', nl: 'nld', no: 'nor', pl: 'pol', pt: 'por', ro: 'ron', ru: 'rus', sv: 'swe',
  sw: 'swa', th: 'tha', tr: 'tur', uk: 'ukr', ur: 'urd', vi: 'vie', wo: 'wol', yo: 'yor', zh: 'zho', zu: 'zul',
};

/** a language as an MP4 or WebM track carries it (ISO 639-2/T, three letters): 'und' when it is not known */
export function trackLanguage(lang?: string): string {
  const l = (lang ?? '').toLowerCase().split(/[-_]/)[0];
  if (/^[a-z]{3}$/.test(l)) return l;
  return THREE[l] ?? 'und';
}
