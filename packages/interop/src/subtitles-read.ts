// Subtitles made elsewhere, read (plan N10): SubRip (.srt), WebVTT (.vtt), SubStation Alpha (.ass, .ssa), YouTube's
// SBV (.sbv) and Timed Text (.ttml, .dfxp). Each cue keeps its times, its text, who says it when the file says so, and
// the time of each word when the file gives it (a karaoke's \k, a WebVTT's inline times); otherwise its words share
// the cue by their length. `subtitlesTranscript` makes of them a transcript of the project, each cue starting a new
// group of captions; an ASS file's first style and place come along, to dress the captions as the file did.

import type { Transcript, TranscriptWord } from '@tramme/core';

export interface ReadCue { from: number; to: number; text: string; speaker?: string; words?: { w: string; s: number; e: number }[]; pos?: [number, number] }
/** the look an ASS file gives its captions, in the file's own frame (PlayResX × PlayResY) */
export interface ReadStyle { font?: string; size?: number; color?: string; outline?: string; outlineWidth?: number; align?: number; marginV?: number; frame?: [number, number] }
export interface ReadSubtitles { format: 'srt' | 'vtt' | 'ass' | 'sbv' | 'ttml'; cues: ReadCue[]; style?: ReadStyle }

export const SUBTITLE_EXTENSIONS = ['srt', 'vtt', 'ass', 'ssa', 'sbv', 'ttml', 'dfxp'];
export const isSubtitleFile = (name: string) => SUBTITLE_EXTENSIONS.includes(name.split('.').pop()?.toLowerCase() ?? '');

/** a clock written as hours:minutes:seconds, with a comma or a dot before the fraction, hours optional */
function clockOf(s: string): number {
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[.,](\d+))?$/.exec(s.trim());
  if (!m) return NaN;
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + (m[4] ? Number(`0.${m[4]}`) : 0);
}

const unescapeXml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, '&');
/** the words of a text: its tags gone, its lines joined */
const plain = (s: string) => unescapeXml(s.replace(/<[^>]*>/g, '').replace(/\{[^}]*\}/g, '')).replace(/\\N|\\n/g, ' ').replace(/\s+/g, ' ').trim();

/** words sharing a span by their length (a cue with no time per word) */
export function spreadWords(text: string, from: number, to: number): { w: string; s: number; e: number }[] {
  const words = text.split(/\s+/).filter(Boolean);
  const weight = words.map((w) => w.length + 1), total = weight.reduce((a, b) => a + b, 0) || 1;
  let at = from;
  return words.map((w, i) => { const s = at; at += ((to - from) * weight[i]) / total; return { w, s: +s.toFixed(3), e: +(i === words.length - 1 ? to : at).toFixed(3) }; });
}

function readSrt(text: string): ReadCue[] {
  const cues: ReadCue[] = [];
  for (const block of text.split(/\r?\n\s*\r?\n/)) {
    const lines = block.split(/\r?\n/).filter((l) => l.trim() !== '');
    const at = lines.findIndex((l) => l.includes('-->'));
    if (at < 0) continue;
    const [a, b] = lines[at].split('-->').map((x) => clockOf(x.trim().split(/\s+/)[0]));
    const body = plain(lines.slice(at + 1).join('\n'));
    if (Number.isFinite(a) && Number.isFinite(b) && b > a && body) cues.push({ from: a, to: b, text: body });
  }
  return cues;
}

function readVtt(text: string): ReadCue[] {
  const cues: ReadCue[] = [];
  for (const block of text.replace(/^\uFEFF/, '').split(/\r?\n\s*\r?\n/)) {
    const lines = block.split(/\r?\n/);
    const at = lines.findIndex((l) => l.includes('-->'));
    if (at < 0 || /^(NOTE|STYLE|REGION)\b/.test(lines[0])) continue;
    const [a, b] = lines[at].split('-->').map((x) => clockOf(x.trim().split(/\s+/)[0]));
    const raw = lines.slice(at + 1).join('\n');
    const speaker = /<v(?:\.[^\s>]*)?\s+([^>]+)>/.exec(raw)?.[1]?.trim();
    const body = plain(raw);
    if (!(Number.isFinite(a) && Number.isFinite(b) && b > a) || !body) continue;
    // inline times (<00:00:01.200>): each part from its time to the next
    const parts = raw.split(/<(\d{1,2}:\d{2}(?::\d{2})?[.,]\d+)>/);
    let words: ReadCue['words'];
    if (parts.length > 1) {
      words = [];
      for (let i = 0; i < parts.length; i += 2) {
        const s = i === 0 ? a : clockOf(parts[i - 1]), e = i + 2 < parts.length ? clockOf(parts[i + 1]) : b;
        words.push(...spreadWords(plain(parts[i]), s, e));
      }
    }
    cues.push({ from: a, to: b, text: body, ...(speaker ? { speaker } : {}), ...(words?.length ? { words } : {}) });
  }
  return cues;
}

function readSbv(text: string): ReadCue[] {
  const cues: ReadCue[] = [];
  for (const block of text.split(/\r?\n\s*\r?\n/)) {
    const lines = block.split(/\r?\n/).filter((l) => l.trim() !== '');
    const m = lines.length ? /^(\d+:\d{2}:\d{2}[.,]\d+),(\d+:\d{2}:\d{2}[.,]\d+)$/.exec(lines[0].trim()) : null;
    if (!m) continue;
    const a = clockOf(m[1]), b = clockOf(m[2]), body = plain(lines.slice(1).join('\n'));
    if (b > a && body) cues.push({ from: a, to: b, text: body });
  }
  return cues;
}

/** an ASS colour (&HAABBGGRR or &HBBGGRR) as CSS */
function assColour(v: string | undefined): string | undefined {
  const m = v ? /&H([0-9A-F]{6,8})/i.exec(v) : null;
  if (!m) return undefined;
  const hex = m[1].padStart(8, '0'), a = 1 - parseInt(hex.slice(0, 2), 16) / 255, b = hex.slice(2, 4), g = hex.slice(4, 6), r = hex.slice(6, 8);
  return a >= 0.999 ? `#${r}${g}${b}`.toUpperCase() : `rgba(${parseInt(r, 16)},${parseInt(g, 16)},${parseInt(b, 16)},${+a.toFixed(3)})`;
}

function readAss(text: string): { cues: ReadCue[]; style?: ReadStyle } {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const info = (k: string) => Number(lines.find((l) => l.startsWith(`${k}:`))?.split(':')[1]);
  const frame: [number, number] | undefined = info('PlayResX') > 0 && info('PlayResY') > 0 ? [info('PlayResX'), info('PlayResY')] : undefined;
  let section = '', styleFormat: string[] = [], eventFormat: string[] = [];
  const styles = new Map<string, Record<string, string>>(), cues: ReadCue[] = [];
  let used: string | undefined;
  for (const line of lines) {
    const head = /^\[(.+)\]$/.exec(line.trim());
    if (head) { section = head[1].toLowerCase(); continue; }
    const [key, ...rest] = line.split(':'), value = rest.join(':').trim();
    if (key === 'Format') { const f = value.split(',').map((x) => x.trim()); if (section.includes('styles')) styleFormat = f; else if (section === 'events') eventFormat = f; continue; }
    if (key === 'Style' && styleFormat.length) {
      const v = value.split(','), rec = Object.fromEntries(styleFormat.map((k, i) => [k, (v[i] ?? '').trim()]));
      styles.set(rec.Name, rec);
      continue;
    }
    if (key === 'Dialogue' && eventFormat.length) {
      // the text is the last field and may hold commas
      const v = value.split(','), n = eventFormat.length, rec = Object.fromEntries(eventFormat.map((k, i) => [k, i === n - 1 ? v.slice(i).join(',') : (v[i] ?? '').trim()]));
      const a = clockOf(rec.Start), b = clockOf(rec.End), raw = rec.Text ?? '';
      const body = plain(raw);
      if (!(b > a) || !body) continue;
      used ??= rec.Style;
      const pos = /\\pos\(\s*([\d.]+)\s*,\s*([\d.]+)\s*\)/.exec(raw);
      // karaoke: {\k20} before each syllable, in hundredths of a second
      let words: ReadCue['words'];
      if (/\\[kK][fo]?\d+/.test(raw)) {
        words = [];
        let at = a;
        for (const m of raw.matchAll(/\{[^}]*\\[kK][fo]?(\d+)[^}]*\}([^{]*)/g)) {
          const d = Number(m[1]) / 100, part = plain(m[2]);
          if (part) {
            // a syllable glued to the one before (no space) joins its word
            if (words.length && !/^\s/.test(m[2])) { const last = words[words.length - 1]; last.w += part; last.e = +(at + d).toFixed(3); }
            else words.push({ w: part, s: +at.toFixed(3), e: +(at + d).toFixed(3) });
          }
          at += d;
        }
      }
      cues.push({ from: a, to: b, text: body, ...(rec.Name ? { speaker: rec.Name } : {}), ...(words?.length ? { words } : {}), ...(pos ? { pos: [Number(pos[1]), Number(pos[2])] as [number, number] } : {}) });
    }
  }
  const s = used ? styles.get(used) ?? styles.values().next().value : styles.values().next().value;
  const style: ReadStyle | undefined = s ? {
    ...(s.Fontname ? { font: s.Fontname } : {}), ...(Number(s.Fontsize) > 0 ? { size: Number(s.Fontsize) } : {}),
    ...(assColour(s.PrimaryColour) ? { color: assColour(s.PrimaryColour) } : {}), ...(assColour(s.OutlineColour) ? { outline: assColour(s.OutlineColour) } : {}),
    ...(Number(s.Outline) > 0 ? { outlineWidth: Number(s.Outline) } : {}), ...(Number(s.Alignment) > 0 ? { align: Number(s.Alignment) } : {}),
    ...(s.MarginV !== undefined && s.MarginV !== '' ? { marginV: Number(s.MarginV) } : {}), ...(frame ? { frame } : {}),
  } : frame ? { frame } : undefined;
  return { cues, ...(style ? { style } : {}) };
}

/** a Timed Text time: a clock, or a number with its unit (h, m, s, ms, f frames, t ticks) */
function ttmlTime(v: string | undefined, rate: number, ticks: number): number {
  if (!v) return NaN;
  const unit = /^([\d.]+)(h|ms|m|s|f|t)$/.exec(v.trim());
  if (unit) { const n = Number(unit[1]); return unit[2] === 'h' ? n * 3600 : unit[2] === 'm' ? n * 60 : unit[2] === 's' ? n : unit[2] === 'ms' ? n / 1000 : unit[2] === 'f' ? n / rate : n / ticks; }
  // hh:mm:ss:ff (frames) or a clock
  const f = /^(\d+):(\d{2}):(\d{2}):(\d+)$/.exec(v.trim());
  if (f) return Number(f[1]) * 3600 + Number(f[2]) * 60 + Number(f[3]) + Number(f[4]) / rate;
  return clockOf(v);
}

function readTtml(text: string): ReadCue[] {
  const attr = (tag: string, name: string) => new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`).exec(tag)?.[1];
  const root = /<tt\b[^>]*>/.exec(text)?.[0] ?? '';
  const rate = Number(attr(root, 'ttp:frameRate')) || 30, ticks = Number(attr(root, 'ttp:tickRate')) || 10_000_000;
  const cues: ReadCue[] = [];
  for (const m of text.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/g)) {
    const a = ttmlTime(attr(m[1], 'begin'), rate, ticks), end = ttmlTime(attr(m[1], 'end'), rate, ticks), dur = ttmlTime(attr(m[1], 'dur'), rate, ticks);
    const b = Number.isFinite(end) ? end : a + dur, body = plain(m[2].replace(/<br\s*\/?>/g, ' '));
    if (Number.isFinite(a) && b > a && body) cues.push({ from: a, to: b, text: body });
  }
  return cues;
}

/** subtitles of any of the formats read, by the file's name (its extension), or by what the text looks like */
export function readSubtitles(text: string, name = ''): ReadSubtitles {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'vtt' || /^\uFEFF?WEBVTT/.test(text)) return { format: 'vtt', cues: readVtt(text) };
  if (ext === 'ass' || ext === 'ssa' || /^\uFEFF?\[Script Info\]/.test(text)) return { format: 'ass', ...readAss(text) };
  if (ext === 'ttml' || ext === 'dfxp' || /<tt\b/.test(text)) return { format: 'ttml', cues: readTtml(text) };
  if (ext === 'sbv' || /^\d+:\d{2}:\d{2}[.,]\d+,\d+:\d{2}:\d{2}[.,]\d+/m.test(text)) return { format: 'sbv', cues: readSbv(text) };
  return { format: 'srt', cues: readSrt(text) };
}

/** the cues as a transcript of the project: each cue's words (its own times, or shared by length), each cue a new group of captions */
export function subtitlesTranscript(r: ReadSubtitles, source?: string): Transcript {
  const words: TranscriptWord[] = [];
  for (const c of [...r.cues].sort((a, b) => a.from - b.from)) {
    const ws = c.words?.length ? c.words : spreadWords(c.text, c.from, c.to);
    ws.forEach((w, i) => words.push({ w: w.w, s: w.s, e: w.e, ...(c.speaker ? { speaker: c.speaker } : {}), ...(i === 0 && words.length ? { br: true } : {}) }));
  }
  return { version: 1, ...(source ? { source } : {}), duration: words.length ? words[words.length - 1].e : 0, words, madeBy: [`subtitles:${r.format}`] };
}
