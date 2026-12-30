// The math pack's layout against KaTeX's on sixty formulas (plan P10.5): each formula about as wide, each symbol
// about where KaTeX puts it, in ems. The script (scripts/audit/math-katex.ts) prints the table and draws the sheet;
// this test holds the averages to what the layout reached. Contributors without Chrome skip it.

import { describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import { compareWithKatex, FORMULAS } from '../../../scripts/audit/math-katex.ts';

describe.skipIf(!CHROME)('the formulas beside KaTeX', () => {
  it('lays sixty formulas out within a few hundredths of an em of KaTeX (plan P10.5)', async () => {
    expect(FORMULAS).toHaveLength(60);
    const { rows, mean } = await compareWithKatex();
    // on average: width within 7 %, a symbol's place within 0.08 em across and 0.05 em up and down
    expect(mean.ratio).toBeLessThan(0.07);
    expect(mean.dx).toBeLessThan(0.08);
    expect(mean.dy).toBeLessThan(0.05);
    // and no formula far off: every one between 80 % and 120 % of KaTeX's width, its symbols mostly found in both
    for (const r of rows) {
      expect(r.ratio, r.tex).toBeGreaterThan(0.8);
      expect(r.ratio, r.tex).toBeLessThan(1.2);
      expect(r.matched / r.of, r.tex).toBeGreaterThanOrEqual(0.5);
    }
  }, 120_000);
});
