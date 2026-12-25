// Numbers, dates and money as a language writes them (plan I12): a value typed by a person read back as a number,
// and a number written in the project's language: its separators, its currency, its percent, "1.2M", a duration
// "mm:ss", a date, a time of day. What the number layer shows, and what a counter counts. (A number written with a
// pattern of its own, '£0.00', is events.ts's formatValue.)

export type ValueFormat = 'number' | 'currency' | 'percent' | 'compact' | 'duration' | 'date' | 'clock';
export const VALUE_FORMATS: ValueFormat[] = ['number', 'currency', 'percent', 'compact', 'duration', 'date', 'clock'];

export interface WriteOptions {
  format?: ValueFormat;
  /** digits after the decimal separator (a duration's: of its seconds) */
  decimals?: number;
  /** an ISO 4217 code (EUR, XOF, USD...), for the currency format */
  currency?: string;
  /** a unit written after the number: km, kg, °C... */
  unit?: string;
  /** a + before a value above zero */
  sign?: boolean;
  /** thousands separators (on unless off) */
  grouping?: boolean;
  /** the language the number is written in (the project's); the browser's own without one */
  lang?: string;
}

const DAY = 86400;
const cache = new Map<string, Intl.NumberFormat | Intl.DateTimeFormat>();
const once = <T extends Intl.NumberFormat | Intl.DateTimeFormat>(key: string, make: () => T): T => {
  let f = cache.get(key) as T | undefined;
  if (!f) { f = make(); cache.set(key, f); }
  return f;
};
const locales = (lang?: string) => { try { return lang ? Intl.getCanonicalLocales(lang) : undefined; } catch { return undefined; } };
const numberFmt = (lang: string | undefined, o: Intl.NumberFormatOptions) => once(`n|${lang}|${JSON.stringify(o)}`, () => {
  try { return new Intl.NumberFormat(locales(lang), o); } catch { return new Intl.NumberFormat(locales(lang), { ...o, style: 'decimal', currency: undefined }); }
});
const dateFmt = (lang: string | undefined, o: Intl.DateTimeFormatOptions) => once(`d|${lang}|${JSON.stringify(o)}`, () => new Intl.DateTimeFormat(locales(lang), { ...o, timeZone: 'UTC' }));

/** the decimal separator of a language */
export function decimalSeparator(lang?: string): string {
  return numberFmt(lang, {}).formatToParts(1.5).find((x) => x.type === 'decimal')?.value ?? '.';
}

/**
 * A value as a person types it, as a number: "1 234,5" or "1,234.5" (the language's decimal separator decides a
 * lone comma), "-3", "42 %"; for a duration "1:30" (90 s) or "1:02:03"; for a time of day "14:05" or "14:05:30"
 * (seconds since midnight); a date "2024-05-01" (days since 1970-01-01). NaN when nothing reads.
 */
export function readValue(text: string | number, format: ValueFormat = 'number', lang?: string): number {
  if (typeof text === 'number') return text;
  const s = text.trim();
  const iso = /^(-?\d{1,6})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (iso) return Math.round(Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])) / 1000 / DAY);
  if (/^-?\d+(:\d+){1,2}([.,]\d+)?$/.test(s)) {
    const neg = s.startsWith('-'), parts = s.replace('-', '').replace(',', '.').split(':').map(Number);
    // two parts: minutes and seconds of a duration, hours and minutes of a time of day
    const [h, m, sec] = parts.length === 3 ? parts : format === 'clock' ? [parts[0], parts[1], 0] : [0, parts[0], parts[1]];
    return (neg ? -1 : 1) * (h * 3600 + m * 60 + sec);
  }
  let t = s.replace(/[\s\u00A0\u202F'’_%]/g, '').replace(/[^\d.,+-]/g, '');
  const comma = t.lastIndexOf(','), dot = t.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) t = comma > dot ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else if (comma >= 0) {
    // a lone comma: thousands when three digits follow it (or several commas) in a language whose decimal is a dot
    const thousands = (t.match(/,/g)!.length > 1 || /,\d{3}$/.test(t)) && decimalSeparator(lang) !== ',';
    t = thousands ? t.replace(/,/g, '') : t.replace(',', '.');
  } else if ((t.match(/\./g)?.length ?? 0) > 1 || (/\.\d{3}$/.test(t) && decimalSeparator(lang) === ',')) t = t.replace(/\./g, '');
  return t && /\d/.test(t) ? Number(t) : NaN;
}

/** a value rounded to its step the way a counter shows it: down as it climbs, up as it falls (a countdown's 0:59) */
export function steppedValue(v: number, decimals = 0, falling = false): number {
  const q = 10 ** Math.max(0, Math.round(decimals));
  return (falling ? Math.ceil(v * q - 1e-7) : Math.floor(v * q + 1e-7)) / q;
}

/** a number written in a language: its separators, its currency or percent, a duration, a date, a time of day */
export function writeValue(v: number, o: WriteOptions = {}): string {
  if (!Number.isFinite(v)) return '';
  const lang = o.lang, d = Math.max(0, Math.min(10, Math.round(o.decimals ?? 0)));
  const sign: Intl.NumberFormatOptions['signDisplay'] = o.sign ? 'exceptZero' : 'auto';
  const grouping = o.grouping !== false;
  let out: string;
  switch (o.format ?? 'number') {
    case 'currency': {
      const code = /^[A-Za-z]{3}$/.test(o.currency ?? '') ? o.currency!.toUpperCase() : 'USD';
      out = numberFmt(lang, { style: 'currency', currency: code, minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: grouping, signDisplay: sign }).format(v);
      break;
    }
    case 'percent': out = numberFmt(lang, { style: 'percent', minimumFractionDigits: d, maximumFractionDigits: d, signDisplay: sign }).format(v / 100); break;
    case 'compact': out = numberFmt(lang, { notation: 'compact', maximumFractionDigits: Math.max(1, d), signDisplay: sign }).format(v); break;
    case 'duration': {
      // [h:]mm:ss in the language's digits, its decimal separator for the parts of a second
      const two = numberFmt(lang, { minimumIntegerDigits: 2, useGrouping: false });
      const a = Math.abs(v), h = Math.floor(a / 3600), m = Math.floor((a % 3600) / 60), s = a % 60;
      const secs = numberFmt(lang, { minimumIntegerDigits: 2, minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: false, roundingMode: 'trunc' } as Intl.NumberFormatOptions).format(s);
      const head = h > 0 ? `${numberFmt(lang, { useGrouping: false }).format(h)}:${two.format(m)}` : numberFmt(lang, { useGrouping: false }).format(m);
      out = `${v < 0 ? '-' : o.sign && v > 0 ? '+' : ''}${head}:${secs}`;
      break;
    }
    case 'date': out = dateFmt(lang, { dateStyle: 'medium' }).format(new Date(Math.floor(v) * DAY * 1000)); break;
    case 'clock': {
      const s = ((Math.floor(v) % DAY) + DAY) % DAY;
      out = dateFmt(lang, { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date(s * 1000));
      break;
    }
    default: out = numberFmt(lang, { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: grouping, signDisplay: sign }).format(v);
  }
  return o.unit ? `${out}\u202F${o.unit}` : out;
}

export interface CountOptions extends WriteOptions {
  from: string | number;
  to: string | number;
  /** how far from `from` to `to` (0..1), in the progress mode */
  progress?: number;
  /** progress: counts from `from` to `to` by its progress; timer: runs from `from` at `rate` per second of the layer, stopping at `to` */
  mode?: 'progress' | 'timer';
  rate?: number;
  /** seconds since the layer began, in the timer mode */
  elapsed?: number;
}

/** what a counter shows now: its value, stepped as shown, written, how far it is past its last change (0..1 of a step), and whether it rests (not begun, or arrived) */
export function countValue(o: CountOptions): { value: number; shown: number; text: string; phase: number; step: number; falling: boolean; still: boolean } {
  const fmt = o.format ?? 'number';
  const a = readValue(o.from, fmt, o.lang), b = readValue(o.to, fmt, o.lang);
  const from = Number.isFinite(a) ? a : 0;
  let value: number, still = false;
  if (o.mode === 'timer') {
    const rate = o.rate ?? 1;
    value = from + (o.elapsed ?? 0) * rate;
    // it stops where it was going (a countdown at zero), when it was given where
    if (Number.isFinite(b) && (rate > 0 ? value >= b : rate < 0 && value <= b)) { value = b; still = true; }
    if ((o.elapsed ?? 0) <= 0 || rate === 0) still = true;
  } else {
    const to = Number.isFinite(b) ? b : from, pr = Math.max(0, Math.min(1, o.progress ?? 1));
    value = pr >= 1 ? to : from + (to - from) * pr;
    still = pr <= 0 || pr >= 1;
  }
  const falling = o.mode === 'timer' ? (o.rate ?? 1) < 0 : (Number.isFinite(b) ? b : from) < from;
  // a date counts in days, a duration or a time of day in its decimals of a second, a number in its decimals
  const decimals = fmt === 'date' || fmt === 'clock' ? 0 : fmt === 'compact' ? Math.max(1, o.decimals ?? 0) : (o.decimals ?? 0);
  const shown = steppedValue(value, decimals, falling), step = 10 ** -Math.max(0, Math.round(decimals));
  const phase = Math.min(1, Math.abs(value - shown) / step);
  return { value, shown, text: writeValue(shown, { ...o, format: fmt }), phase, step, falling, still };
}
