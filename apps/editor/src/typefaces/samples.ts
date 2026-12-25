// A few letters of a family in its own script (plan I4): a picker shows a Cyrillic face in Cyrillic, a Japanese
// one in kana and kanji, so what is seen is what the family is for.

const SAMPLES: Record<string, string> = {
  latin: 'Aa Gg Rr 24', cyrillic: 'Аа Жж Яя', greek: 'Αα Ωω Σσ', arabic: 'أبجد هوز', hebrew: 'אבגד הוז', devanagari: 'कखग घङ', bengali: 'কখগ ঘঙ',
  tamil: 'கஙச ஞட', thai: 'กขค ฆง', japanese: 'あいう 漢字', korean: '가나다 라마', 'chinese-simplified': '中文 字体', 'chinese-traditional': '中文 字體',
  'chinese-hongkong': '中文 字體', georgian: 'აბგ დევ', armenian: 'Աա Բբ Գգ', khmer: 'កខគ ឃង', vietnamese: 'Ăă Ơơ Ưư', math: '∑ ∫ √ ∞', symbols: '★ ☂ ♫',
};

/** the script a family is mostly for: its first one that is not Latin when it has no Latin letters, else Latin */
export function mainScript(subsets: string[]): string {
  if (subsets.includes('latin')) return 'latin';
  return subsets.find((s) => SAMPLES[s]) ?? subsets[0] ?? 'latin';
}

/** a few letters in a family's own script */
export const scriptSample = (subsets: string[]) => SAMPLES[mainScript(subsets)] ?? SAMPLES.latin;
