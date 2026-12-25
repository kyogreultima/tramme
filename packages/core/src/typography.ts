// Typography as each language writes it (plan I10): French spaces before its double signs and inside its quotes,
// curly apostrophes and quotes, dashes and ellipses. Applied to what is typed, idempotent: typed twice, the same.

import { isRuns, type TextRun } from './rich-text.ts';
import type { TrammeDoc } from './types.ts';

/** a narrow no-break space (before ; ! ? in French) and a no-break space (before : and inside « ») */
const NNBSP = '\u202F', NBSP = '\u00A0';

/** curly apostrophes, ellipses and dashes, in every language */
function common(s: string): string {
  return s
    .replace(/\.\.\./g, '…')
    .replace(/(\p{L})'(?=\p{L})/gu, '$1’')
    .replace(/(^|\s)--(?=\s|$)/g, '$1—')
    .replace(/(\S) - (?=\S)/g, `$1 – `);
}

/** straight double quotes in pairs, made the language's own */
function quotes(s: string, open: string, close: string, inner = ''): string {
  let opened = false;
  return s.replace(/"/g, () => { opened = !opened; return opened ? open + inner : inner + close; });
}

/** a text set as `lang` writes it: French, English and German have their own rules; the rest, the common ones */
export function typeset(text: string, lang: string | undefined): string {
  const l = (lang ?? '').toLowerCase().slice(0, 2);
  let s = common(text);
  if (l === 'fr') {
    s = quotes(s, '«', '»', NBSP)
      // « and » with a no-break space inside, whatever was typed
      .replace(/«[ \u00A0\u202F]*/g, `«${NBSP}`).replace(/[ \u00A0\u202F]*»/g, `${NBSP}»`)
      // a narrow no-break space before ; ! ? (none after another sign of them: « ?! »)
      .replace(/(?<=[^\s;!?\u00A0\u202F])[ \u00A0]?([;!?])/g, `${NNBSP}$1`)
      // a no-break space before a colon that ends a phrase (not a time, not an address)
      .replace(/(?<=[^\s\d\u00A0\u202F])[ \u202F]?:(?=\s|$)/g, `${NBSP}:`);
  } else if (l === 'en') s = quotes(s, '“', '”').replace(/(^|[\s(])'(?=\S)/g, '$1‘').replace(/'/g, '’');
  else if (l === 'de') s = quotes(s, '„', '“');
  return s;
}

/** a text value (plain, or in runs) set as `lang` writes it; each run on its own */
export function typesetValue(v: unknown, lang: string | undefined): unknown {
  if (typeof v === 'string') return typeset(v, lang);
  if (isRuns(v)) return (v as TextRun[]).map((r) => ({ ...r, text: typeset(r.text, lang) }));
  return v;
}

/** the project's language (meta.lang), if it has one */
export const docLanguage = (doc: Pick<TrammeDoc, 'meta'>): string | undefined => (typeof doc.meta?.lang === 'string' && doc.meta.lang ? doc.meta.lang : undefined);
/** whether what is typed is set as the project's language writes it: asked, or on for a project in French */
export const docTypography = (doc: Pick<TrammeDoc, 'meta'>): boolean => (typeof doc.meta?.typography === 'boolean' ? doc.meta.typography : (docLanguage(doc) ?? '').toLowerCase().startsWith('fr'));
