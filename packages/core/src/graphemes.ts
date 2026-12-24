// Text cut where a reader sees letters (plan C11): « 👩‍👩‍👧 » is one sign, « é » written as e and an
// accent is one, an Arabic, Devanagari or Thai word holds together. Every place that animates or
// truncates text letter by letter cuts it here.

/** the scripts whose letters join or stack: they move by word, never letter by letter */
const JOINED = /[\u0600-\u06FF\u0700-\u074F\u0750-\u077F\u0780-\u07BF\u07C0-\u07FF\u0860-\u08FF\u0900-\u0DFF\u0E00-\u0EFF\u0F00-\u0FFF\u1000-\u109F\u1780-\u17FF\u1800-\u18AF\uA8E0-\uA8FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
/** the scripts written right to left */
const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
/** the first letter that sets a direction */
const STRONG = /[\p{L}]/u;

type Segmenter = { segment(s: string): Iterable<{ segment: string; isWordLike?: boolean }> };
const segmenters = new Map<string, Segmenter | null>();
function segmenter(granularity: 'grapheme' | 'word', lang?: string): Segmenter | null {
  const key = `${granularity}|${lang ?? ''}`;
  if (!segmenters.has(key)) {
    const S = (Intl as unknown as { Segmenter?: new (l?: string, o?: { granularity: string }) => Segmenter }).Segmenter;
    let s: Segmenter | null = null;
    try { s = S ? new S(lang, { granularity }) : null; } catch { s = S ? new S(undefined, { granularity }) : null; }
    segmenters.set(key, s);
  }
  return segmenters.get(key)!;
}

/** a cluster without Intl.Segmenter: a base with its combining marks, variation selectors and zero-width joins, a pair of flags */
const FALLBACK = /\p{Regional_Indicator}{2}|(?:\P{M}|\p{M})(?:\p{M}|\uFE0F|\uFE0E|\u200D(?:\P{M})|[\u{1F3FB}-\u{1F3FF}]|[\u{E0020}-\u{E007F}])*/gsu;

/** the letters of a text as a reader counts them (grapheme clusters), in the language given where it matters */
export function graphemes(text: string, lang?: string): string[] {
  const s = String(text ?? '');
  if (!s) return [];
  const seg = segmenter('grapheme', lang);
  if (seg) return [...seg.segment(s)].map((x) => x.segment);
  return s.match(FALLBACK) ?? [...s];
}

/** true when the text is written right to left (its first strong letter is Hebrew, Arabic or the like) */
export function isRtl(text: string): boolean {
  for (const ch of String(text ?? '')) if (STRONG.test(ch)) return RTL.test(ch);
  return false;
}

/**
 * The pieces a line moves by (plan C11): its letters, or its words (each with the spaces after it)
 * where the script joins or stacks its letters (Arabic, Devanagari, Thai…), in reading order; `rtl`
 * when the line reads right to left. The pieces joined give the line back.
 */
export function textUnits(line: string, lang?: string): { units: string[]; rtl: boolean } {
  const s = String(line ?? '');
  const rtl = isRtl(s);
  if (!JOINED.test(s)) return { units: graphemes(s, lang), rtl };
  // by word: spaces stay with the word before them; a script without spaces (Thai) cut by the segmenter
  const words = segmenter('word', lang);
  const units: string[] = [];
  if (words) {
    for (const { segment, isWordLike } of words.segment(s)) {
      if (!isWordLike && units.length && !/\p{L}|\p{N}/u.test(segment)) units[units.length - 1] += segment;
      else units.push(segment);
    }
  } else for (const m of s.matchAll(/\S+\s*|\s+/gu)) units.push(m[0]);
  return { units, rtl };
}
