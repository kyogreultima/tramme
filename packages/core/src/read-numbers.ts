// Numbers and lists as people type them (plan C9): « 12,5 », « 1 200 » (with a normal, a no-break
// or a thin space), « 1,200.50 », « −3 », « 12 % », « 3,2 M€ », « 1.5k »; items separated by commas,
// or by semicolons and line breaks when there are any (then a comma is a decimal one). Every tool that
// takes data as text reads it here, and says what it could not read instead of dropping it.

/** a number read from text, with what was around it (a unit, a currency, a % sign) */
export interface ReadNumber { value: number; unit: string }

const SPACES = /[\s\u00A0\u202F\u2009\u2007]/g;
const MINUS = /^[\u2212\u2013\u2012-]/;
const SCALE: Record<string, number> = { k: 1e3, K: 1e3, M: 1e6, Md: 1e9, G: 1e9, B: 1e9, bn: 1e9 };

/**
 * A number as written. `decimalComma`: the comma is a decimal one (the list was separated by
 * semicolons or lines); otherwise « 1,200 » with groups of three reads as twelve hundred and any other
 * comma as a decimal one. Spaces between digits are thousands; « 1.200,50 » reads the European way.
 * A k, M or Md after the number multiplies it; a %, a currency or a word stays as its unit. Null when
 * there is no number to read.
 */
export function readNumber(text: string, { decimalComma }: { decimalComma?: boolean } = {}): ReadNumber | null {
  let s = String(text ?? '').trim();
  if (!s) return null;
  // what comes before the number (a currency) and after it (a scale, a unit)
  const m = /^([^\d\u2212\u2013\u2012+\-.,]*?)\s*([\u2212\u2013\u2012+-]?)\s*([\d][\d\s\u00A0\u202F\u2009\u2007.,]*\d|\d)(?:\s*(Md|bn|[kKMGB])(?![a-zA-Z]))?\s*(.*)$/u.exec(s);
  if (!m) return null;
  const [, before, sign, digits, scale, after] = m;
  // a word before the number is not a unit (« about 12 » is not a number); a currency sign or code is
  if (before && /\p{Ll}{2,}/u.test(before)) return null;
  // spaces only group thousands (« 1 200 », not « 12, 2023 »), and a unit holds no digits
  if (/[\s\u00A0\u202F\u2009\u2007]/.test(digits) && !/^\d{1,3}([\s\u00A0\u202F\u2009\u2007]\d{3})+([.,]\d+)?$/.test(digits)) return null;
  if (/\d/.test(after)) return null;
  s = digits.replace(SPACES, '');
  const commas = (s.match(/,/g) ?? []).length, dots = (s.match(/\./g) ?? []).length;
  if (commas && dots) {
    // the last of the two is the decimal one: 1,200.50 or 1.200,50
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (commas) {
    s = !decimalComma && commas >= 1 && /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : commas === 1 ? s.replace(',', '.') : '';
  } else if (dots > 1) {
    s = /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : '';
  }
  const n = Number(s);
  if (!s || !Number.isFinite(n)) return null;
  const value = (MINUS.test(sign) ? -n : n) * (scale ? SCALE[scale] : 1);
  return { value, unit: `${before.trim()}${after.trim()}`.trim() };
}

/**
 * Items of a list as typed: separated by semicolons or line breaks when there are any, otherwise by
 * commas. `belongs(part)`, when given, tells a part that only continues the item before it (a decimal
 * after a comma, a clause of a sentence); those are joined back with their comma.
 */
export function splitItems(text: string, belongs?: (part: string, parts: string[]) => boolean): string[] {
  const s = String(text ?? '');
  if (/[;\n]/.test(s)) return s.split(/[;\n]/).map((x) => x.trim()).filter(Boolean);
  const parts = s.split(',');
  const out: string[] = [];
  for (const p of parts) {
    if (out.length && belongs?.(p, parts)) out[out.length - 1] += `,${p}`;
    else out.push(p);
  }
  return out.map((x) => x.trim()).filter(Boolean);
}

const LABELLED = /^\s*(.*?)\s*[:=：]\s*(.+?)\s*$/;

/**
 * « Label: value » items read as data (« A: 12,5; B: 30 », « 2022: 12, 2023: 30 », « 3, 7 »): a label
 * before a colon or =, a number after it (or a bare number, its place as label). With commas between
 * items, a bare number after a comma, when the other items have labels, is the decimals of the one
 * before (« A: 12,5, B: 30 »). What reads as no number is listed in `unread`.
 */
export function readData(text: string): { rows: { label: string; value: number; unit: string }[]; unread: string[] } {
  const s = String(text ?? '');
  const labelled = (p: string) => LABELLED.test(p);
  const items = splitItems(s, (p, parts) => !labelled(p) && /^\s*\d+\s*(%|[kKM]|\p{Sc})?\s*$/u.test(p) && parts.some(labelled));
  const rows: { label: string; value: number; unit: string }[] = [], unread: string[] = [];
  items.forEach((item, i) => {
    const lm = LABELLED.exec(item);
    // what commas are left in an item are decimal ones: the separators were taken out first
    const n = readNumber(lm ? lm[2] : item, { decimalComma: true });
    if (!n) { unread.push(item); return; }
    rows.push({ label: (lm?.[1] ?? '').trim() || String(i + 1), value: n.value, unit: n.unit });
  });
  return { rows, unread };
}
