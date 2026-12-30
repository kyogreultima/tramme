// The code view's themes against shiki's on thirty snippets in fifteen languages (plan P13.1): the share of the
// characters both draw in the same colour. The script (scripts/audit/codeview-shiki.ts) prints the table and fits
// the themes; this test holds the shares to what the lexer reached. The pack keeps every colour readable on its
// panel (4.5:1, comments 3:1), so a theme whose colours fall short of that loses those characters here.

import { describe, expect, it } from 'vitest';
import { compareWithShiki, SNIPPETS } from '../../../scripts/audit/codeview-shiki.ts';

describe('the code view beside shiki', () => {
  it('colours thirty snippets in fifteen languages as shiki does, theme by theme (plan P13.1)', async () => {
    expect(SNIPPETS).toHaveLength(30);
    expect(new Set(SNIPPETS.map((s) => s.lang)).size).toBe(15);
    const { rows, mean, byTheme } = await compareWithShiki();
    // nine in ten characters on average; every theme above three in four
    expect(mean).toBeGreaterThan(0.88);
    for (const [theme, share] of Object.entries(byTheme)) expect(share, theme).toBeGreaterThan(0.77);
    // and no language far off: each above four in five, averaged over the themes
    for (const lang of new Set(SNIPPETS.map((s) => s.lang))) {
      const rs = rows.filter((r) => r.lang === lang);
      expect(rs.reduce((a, r) => a + r.share, 0) / rs.length, lang).toBeGreaterThan(0.8);
    }
  }, 120_000);
});
