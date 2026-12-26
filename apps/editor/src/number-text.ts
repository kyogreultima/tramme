// A number typed in a field: a comma or a point for decimals, a sum (1920/2+40) worked out.

export function parseNumber(s: string): number | null {
  const t = s.replace(/,/g, '.').replace(/\s+/g, '');
  if (!/^[-+*/().\d]+$/.test(t)) return null;
  try { const v = Function(`"use strict";return (${t});`)(); return Number.isFinite(v) ? v : null; } catch { return null; }
}
