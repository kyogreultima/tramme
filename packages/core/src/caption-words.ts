// Which words of a caption stand out (plan I8): the key words chosen by hand or proposed from the transcript,
// a word's emoji, each speaker's colour. Pure, so the preview, the exports and the checks agree.

import type { TranscriptWord } from './transcript.ts';

/** a word as compared: lower case, its punctuation and apostrophes' tails left out ("Paris," and "paris" are one) */
export const wordKey = (w: string) => w.toLocaleLowerCase().normalize('NFC').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

/** the words of a list typed by hand ("prix, Paris, 50 %"), as keys */
export const keyList = (s: string | null | undefined): Set<string> => new Set(String(s ?? '').split(/[,;\n]+/).map(wordKey).filter(Boolean));

/** words too common to stand out, in the languages the app speaks */
const COMMON = new Set(['the', 'and', 'that', 'this', 'with', 'have', 'from', 'they', 'what', 'about', 'there', 'their', 'would', 'which', 'because', 'really', 'something', 'everything', 'les', 'des', 'une', 'que', 'qui', 'pour', 'dans', 'avec', 'mais', 'nous', 'vous', 'elle', 'est', 'sont', 'parce', 'quelque', 'toujours', 'vraiment', 'comment', 'pourquoi', 'quand', 'alors', 'aussi', 'beaucoup', 'encore', 'cette', 'notre', 'votre', 'leurs']);

/**
 * Key words proposed for a transcript: figures, names (a capital inside a sentence) and long rare words, about one
 * word in `every`, at most once each, in the order they are said.
 */
export function suggestKeywords(words: readonly TranscriptWord[], every = 8): Set<string> {
  const count = new Map<string, number>();
  for (const w of words) { const k = wordKey(w.w); if (k) count.set(k, (count.get(k) ?? 0) + 1); }
  const score = (w: TranscriptWord, i: number) => {
    const k = wordKey(w.w);
    if (!k || COMMON.has(k)) return 0;
    if (/\p{N}/u.test(k)) return 3;
    const start = i === 0 || /[.!?…]$/.test(words[i - 1].w);
    if (!start && /^\p{Lu}/u.test(w.w.replace(/^[^\p{L}]+/u, ''))) return 2.5;
    const n = [...k].length;
    return n >= 7 ? 1 + n / 10 - (count.get(k)! - 1) * 0.5 : 0;
  };
  const ranked = words.map((w, i) => ({ k: wordKey(w.w), s: score(w, i) })).filter((x) => x.s > 1).sort((a, b) => b.s - a.s);
  const out = new Set<string>(), most = Math.max(1, Math.round(words.length / Math.max(1, every)));
  for (const x of ranked) { if (out.size >= most) break; out.add(x.k); }
  return out;
}

/** a word's emoji from a map typed by hand ({ "feu": "🔥" }), its key compared */
export function emojiOf(map: unknown, w: string): string | null {
  if (!map || typeof map !== 'object') return null;
  const k = wordKey(w);
  for (const [word, e] of Object.entries(map as Record<string, unknown>)) if (wordKey(word) === k && typeof e === 'string' && e) return e;
  return null;
}

/** the speakers of a transcript in the order they first speak */
export function speakersOf(words: readonly TranscriptWord[]): string[] {
  const out: string[] = [];
  for (const w of words) if (w.speaker && !out.includes(w.speaker)) out.push(w.speaker);
  return out;
}
