// Correcting captions as in a word processor (plan I9): a group typed again keeps the time of its words, a cut or a
// join between two groups made by hand, times shifted, a word or a phrase replaced everywhere, a group's reading
// speed. Pure: each returns new words, so an edit is one step that can be undone.

import { wordKey } from './caption-words.ts';
import type { CaptionGroup, TranscriptWord } from './transcript.ts';

const r3 = (x: number) => Math.round(x * 1000) / 1000;

/**
 * The words from `from` to `to` (excluded) typed again as `text`: a word kept (the same word, its case or
 * punctuation changed) keeps its time; the words added share the time between the kept ones around them, by
 * their length. An empty text takes the words out.
 */
export function retextWords(words: readonly TranscriptWord[], from: number, to: number, text: string): TranscriptWord[] {
  const old = words.slice(from, to), tokens = text.trim() ? text.trim().split(/\s+/u) : [];
  if (!old.length) return [...words];
  // the longest run of the same words, in order (their keys compared)
  const a = old.map((w) => wordKey(w.w)), b = tokens.map(wordKey), L = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i][j] = a[i] && a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const pair = new Array<number>(b.length).fill(-1);
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i] && a[i] === b[j]) { pair[j] = i; i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
  }
  // a typed word with no pair but the same count of words: it takes the time of the word in its place
  if (tokens.length === old.length) tokens.forEach((_, j) => { if (pair[j] < 0 && !pair.includes(j)) pair[j] = j; });
  const out: TranscriptWord[] = [];
  const span0 = old[0].s, span1 = old[old.length - 1].e;
  for (let j = 0; j < tokens.length;) {
    if (pair[j] >= 0) { const w = old[pair[j]]; out.push({ ...w, w: tokens[j] }); j++; continue; }
    // a run of new words between two kept ones (or the span's ends): their time shared by their length
    let k = j; while (k < tokens.length && pair[k] < 0) k++;
    const s = j > 0 && pair[j - 1] >= 0 ? old[pair[j - 1]].e : j === 0 ? span0 : out[out.length - 1].e;
    const e = k < tokens.length ? old[pair[k]].s : span1;
    const run = tokens.slice(j, k), total = run.reduce((n, x) => n + [...x].length, 0) || 1;
    let at = s;
    for (const tok of run) { const d = (Math.max(0, e - s) * [...tok].length) / total; out.push({ w: tok, s: r3(at), e: r3(at + d) }); at += d; }
    j = k;
  }
  // a cut made by hand before the first word stays where the text starts
  if (out.length && old[0].br) out[0] = { ...out[0], br: true };
  return [...words.slice(0, from), ...out, ...words.slice(to)];
}

/** a group of captions starts at word i (a cut made by hand) */
export const cutBefore = (words: readonly TranscriptWord[], i: number): TranscriptWord[] => words.map((w, k) => (k === i ? { ...withoutFlags(w), br: true } : w));
/** word i stays with the word before it (a join made by hand) */
export const joinBefore = (words: readonly TranscriptWord[], i: number): TranscriptWord[] => words.map((w, k) => (k === i ? { ...withoutFlags(w), join: true } : w));
const withoutFlags = (w: TranscriptWord): TranscriptWord => { const { br: _b, join: _j, ...rest } = w; return rest; };

/** a group joined to the one after it: every word of the next joined to the one before */
export function joinGroups(words: readonly TranscriptWord[], groups: readonly CaptionGroup[], g: number): TranscriptWord[] {
  const next = groups[g + 1];
  if (!next) return [...words];
  const ids = new Set(next.words);
  return words.map((w) => (ids.has(w) ? { ...withoutFlags(w), join: true } : w));
}

/** the words from `from` to `to` (excluded) moved by dt seconds, never before 0 */
export function shiftWords(words: readonly TranscriptWord[], from: number, to: number, dt: number): TranscriptWord[] {
  const d = Math.max(dt, -Math.min(...words.slice(from, to).map((w) => w.s)));
  return words.map((w, k) => (k >= from && k < to ? { ...w, s: r3(w.s + d), e: r3(w.e + d) } : w));
}

/**
 * Every place a word or a phrase is said replaced by another (`whole`: whole words only), the replacement keeping
 * the time of what it replaces; with how many places were replaced.
 */
export function replaceWords(words: readonly TranscriptWord[], find: string, by: string, o: { caseSensitive?: boolean } = {}): { words: TranscriptWord[]; count: number } {
  const want = find.trim().split(/\s+/u).filter(Boolean);
  if (!want.length) return { words: [...words], count: 0 };
  const same = (w: string, x: string) => (o.caseSensitive ? w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '') === x.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '') : wordKey(w) === wordKey(x));
  let out = [...words], count = 0;
  for (let i = 0; i + want.length <= out.length; i++) {
    if (!want.every((x, k) => same(out[i + k].w, x))) continue;
    // the punctuation around the phrase kept: « mot, » stays « nouveau, »
    const lead = out[i].w.match(/^[^\p{L}\p{N}]*/u)![0], tail = out[i + want.length - 1].w.match(/[^\p{L}\p{N}]*$/u)![0];
    const text = by.trim() ? `${lead}${by.trim()}${tail}` : '';
    out = retextWords(out, i, i + want.length, text);
    count++;
    // on after what was put in (nothing put in: the word now at i is the next one)
    i += (text ? text.split(/\s+/u).length : 0) - 1;
  }
  return { words: out, count };
}

/** how fast a group must be read, in characters a second (spaces counted, as subtitles count them) */
export const readingSpeed = (g: CaptionGroup): number => g.words.map((w) => w.w).join(' ').length / Math.max(0.1, g.e - g.s);
/** past this, a group is read too fast */
export const MAX_READING_SPEED = 20;

/** a translation laid on the groups: one entry per group, its text in the other language, at the group's time */
export function translationOf(groups: readonly CaptionGroup[], texts: readonly string[], language?: string): { version: 1; language?: string; duration: number; words: TranscriptWord[] } {
  return { version: 1, ...(language ? { language } : {}), duration: groups.at(-1)?.e ?? 0, words: groups.map((g, k) => ({ w: texts[k] ?? '', s: g.s, e: g.e })).filter((w) => w.w.trim()) };
}
