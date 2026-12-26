// A number typed in a field (plan K15): a comma or a point for decimals, a sum worked out (1920/2+40), a share of the
// value it holds (50% is half of it, in a field whose unit is not a percentage), and the field's own unit written after
// it (12px, 45°, 45deg, 2s or 500ms in seconds).

/** the units a field's number may be written with, and what each is worth in the field's own unit */
const UNITS: Record<string, Record<string, number>> = {
  px: { px: 1 }, deg: { deg: 1, '°': 1 }, s: { s: 1, ms: 0.001 }, x: { x: 1, '×': 1 }, em: { em: 1 }, dB: { db: 1 }, '%': { '%': 1 },
};

export function parseNumber(s: string, o: { current?: number; unit?: string } = {}): number | null {
  let t = s.replace(/,/g, '.').replace(/\s+/g, '').toLowerCase();
  // its unit written after it: taken off, and a value given in another unit of the same kind converted
  const units = o.unit ? UNITS[o.unit] : undefined;
  let factor = 1;
  if (units) for (const [u, k] of Object.entries(units).sort((a, b) => b[0].length - a[0].length)) {
    if (t.endsWith(u) && (u !== '%' || o.unit === '%')) { t = t.slice(0, -u.length); factor = k; break; }
  }
  // a share of the value the field holds
  if (o.current !== undefined && o.unit !== '%') t = t.replace(/(\d+(?:\.\d+)?)%/g, (_, n) => `(${o.current}*${n}/100)`);
  if (!/^[-+*/().\d]+$/.test(t)) return null;
  try { const v = Function(`"use strict";return (${t});`)(); return Number.isFinite(v) ? v * factor : null; } catch { return null; }
}
