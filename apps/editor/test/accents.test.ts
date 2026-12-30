// Accent colours and high contrast (plan S11.3): every accent offered reads at 4.5:1 as text on every surface of every
// theme it can sit on (its dark shade on the dark themes, its light one on the light), its focus ring at 3:1, the words
// on it at 4.5:1; the high-contrast theme has its words at 7:1 on every surface, its outlines at 3:1 and nothing
// see-through. The colours are read from the stylesheets themselves.

import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ACCENTS, LIGHT_THEMES, savedLook, THEME_IDS, type ThemeId } from '../src/theme/pref.ts';

const read = (f: string) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const brand = read('../../../brand/theme.css'), tokens = read('../src/theme/tokens.css'), frost = read('../src/theme/frost.css');
const vars = (block: string) => Object.fromEntries([...block.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const blockOf = (sheet: string, selector: string) => {
  const i = sheet.indexOf(selector + ' {');
  if (i < 0) throw new Error(`no rule ${selector}`);
  return sheet.slice(i, sheet.indexOf('\n}', i));
};

/** a theme's variables, as the cascade gives them: the brand's, the studio's under every theme, then the theme's own */
function themeVars(theme: ThemeId): Record<string, string> {
  const own = theme === 'studio' ? {} : theme === 'frost' || theme === 'liquid-glass'
    ? vars(blockOf(frost, ':root:is([data-theme="frost"], [data-theme="liquid-glass"])'))
    : vars(blockOf(tokens, `:root[data-theme="${theme}"]`));
  const brandVars = { ...vars(blockOf(brand, ':root')), ...(theme === 'paper' ? vars(blockOf(brand, ":root:is([data-theme='light'], [data-theme='paper'])")) : {}) };
  return { ...brandVars, ...vars(blockOf(tokens, ':root, :root[data-theme="studio"]')), ...own };
}
type RGBA = [number, number, number, number];
function color(c: string, all: Record<string, string>): RGBA {
  const ref = /^var\(--([\w-]+)\)$/.exec(c);
  if (ref) return color(all[ref[1]], all);
  const hex = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(c);
  if (hex) return [...[0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)), hex[2] ? parseInt(hex[2], 16) / 255 : 1] as RGBA;
  const m = /^rgba?\(([^)]+)\)$/.exec(c);
  if (!m) throw new Error(`not a plain colour: ${c}`);
  const v = m[1].split(',').map(Number);
  return [v[0], v[1], v[2], v[3] ?? 1];
}
const over = (top: RGBA, under: RGBA): RGBA => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1) as RGBA;
const luminance = (c: RGBA) => {
  const [r, g, b] = c.slice(0, 3).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: RGBA, b: RGBA) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** a theme's surfaces, each as it shows over what lies under it */
function surfaces(theme: ThemeId) {
  const all = themeVars(theme), c = (k: string) => color(all[k], all);
  const bg = c('bg'), surface = over(c('surface'), bg);
  return { all, c, list: { bg, surface, raised: over(c('raised'), bg), field: over(c('field'), surface) } };
}
const THEMES = THEME_IDS.filter((t) => t !== 'system');

describe('the accent colours', () => {
  it('read on every surface of every theme they sit on, and the words on them read too', () => {
    for (const theme of THEMES.filter((t) => t !== 'contrast')) {
      const { list } = surfaces(theme);
      for (const [name, a] of Object.entries(ACCENTS)) {
        const [accent, , on, text] = a[LIGHT_THEMES.includes(theme) ? 'light' : 'dark'].map((x) => color(x, {}));
        for (const [s, under] of Object.entries(list)) {
          expect(contrast(text, under), `${name} as text on ${theme} ${s}`).toBeGreaterThanOrEqual(4.5);
          expect(contrast(accent, under), `${name} focus on ${theme} ${s}`).toBeGreaterThanOrEqual(3);
        }
        expect(contrast(on, accent), `words on ${name}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('is kept as saved, the theme\'s own otherwise', () => {
    expect(savedLook({ accent: 'violet' }).accent).toBe('violet');
    expect(savedLook({ accent: 'chartreuse' }).accent).toBe('theme');
  });
});

describe('high contrast', () => {
  const { all, c, list } = surfaces('contrast');
  it('has its words at 7:1 on every surface, its outlines at 3:1', () => {
    for (const [s, under] of Object.entries(list)) {
      for (const word of ['text', 'text-2', 'text-3', 'accent-text', 'ok', 'danger', 'key', 'expr', 'link']) expect(contrast(c(word), under), `${word} on ${s}`).toBeGreaterThanOrEqual(7);
      for (const line of ['line', 'line-strong', 'accent-line']) expect(contrast(c(line), under), `${line} on ${s}`).toBeGreaterThanOrEqual(3);
    }
    expect(contrast(c('on-accent'), c('accent'))).toBeGreaterThanOrEqual(7);
    expect(contrast(c('on-danger'), c('danger'))).toBeGreaterThanOrEqual(7);
  });

  it('lets nothing show through but the veil under a dialog', () => {
    const own = vars(blockOf(tokens, ':root[data-theme="contrast"]'));
    for (const [k, v] of Object.entries(own)) if (/^#|rgba?\(/.test(v) && k !== 'scrim') expect(color(v, all)[3], k).toBe(1);
    expect(tokens).toMatch(/:root\[data-theme="contrast"\] \* \{[^}]*backdrop-filter: none/);
  });
});
