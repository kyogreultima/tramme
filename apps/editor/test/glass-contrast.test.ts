// The default theme, measured (plan S11.1): its words read at 4.5:1 on its surfaces and, on the glass that floats over
// the picture, even when the picture behind is black; its focus ring and its colours of meaning hold too. The colours
// are read from the stylesheets themselves, so a change to them is measured here. Frames are weighed apart: on a
// computer where bending the picture costs a quarter of the frosted look's frames, the glass stays frosted.

import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME } from '../src/theme/pref.ts';
import { REFRACTION_KEY, refractionSlow, refractionVerdict } from '../src/theme/refraction.ts';

const css = (f: string) => fs.readFileSync(new URL(`../src/theme/${f}`, import.meta.url), 'utf8');
/** the custom properties a rule block declares */
const vars = (block: string) => Object.fromEntries([...block.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const blockOf = (sheet: string, selector: string) => {
  const i = sheet.indexOf(selector + ' {');
  if (i < 0) throw new Error(`no rule ${selector}`);
  return sheet.slice(i, sheet.indexOf('\n}', i));
};

type RGBA = [number, number, number, number];
const color = (c: string): RGBA => {
  const hex = /^#([0-9a-f]{6})$/i.exec(c);
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)).concat(1) as RGBA;
  const m = /^rgba?\(([^)]+)\)$/.exec(c);
  if (!m) throw new Error(`not a plain colour: ${c}`);
  const v = m[1].split(',').map(Number);
  return [v[0], v[1], v[2], v[3] ?? 1];
};
const over = (top: RGBA, under: RGBA): RGBA => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1) as RGBA;
const luminance = (c: RGBA) => {
  const [r, g, b] = c.slice(0, 3).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: RGBA, b: RGBA) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

describe('the default theme', () => {
  const frost = css('frost.css'), glass = css('liquid-glass.css');
  const base = vars(blockOf(frost, ':root:is([data-theme="frost"], [data-theme="liquid-glass"])'));
  const refracted = { ...base, ...vars(blockOf(glass, ':root[data-theme="liquid-glass"][data-refraction]')) };
  const v = (k: string) => color(base[k]);
  const bg = v('bg'), black: RGBA = [0, 0, 0, 1];

  it('is the refractive glass, built on the frosted one', () => {
    expect(DEFAULT_THEME).toBe('liquid-glass');
  });

  it('reads at 4.5:1 on each of its surfaces, its focus ring at 3:1', () => {
    const surfaces = { bg, surface: over(v('surface'), bg), raised: v('raised'), field: over(v('field'), over(v('surface'), bg)) };
    for (const [name, under] of Object.entries(surfaces)) {
      for (const word of ['text', 'text-2', 'text-3', 'accent-text', 'danger', 'ok', 'key', 'expr', 'link']) expect(contrast(v(word), under), `${word} on ${name}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(v('accent-line'), under), `focus on ${name}`).toBeGreaterThanOrEqual(3);
    }
    expect(contrast(v('on-accent'), v('accent'))).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps the words of its floating glass readable over a black picture, bent or frosted', () => {
    for (const [name, fill] of [['frosted', base.float], ['refracted', refracted.float]]) {
      expect(contrast(v('text'), over(color(fill), black)), `text on ${name} controls`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(v('text-2'), over(color(fill), black)), `icons on ${name} controls`).toBeGreaterThanOrEqual(3);
    }
    const menu = /:is\(\.command-menu, \.menu, \.popover, \.toast\) \{\s*background: var\(--glass-sheen\), (rgba\([^)]+\))/.exec(glass)?.[1];
    expect(menu).toBeTruthy();
    for (const word of ['text', 'text-2']) expect(contrast(v(word), over(color(menu!), black)), `${word} on a menu`).toBeGreaterThanOrEqual(4.5);
  });
});

describe('what bending the picture costs', () => {
  it('keeps the frosted look where it costs more than a quarter of the frames', () => {
    expect(refractionVerdict(32, 17)).toBe('slow');
    expect(refractionVerdict(60, 56)).toBe('ok');
    expect(refractionSlow({ getItem: (k) => (k === REFRACTION_KEY ? 'slow' : null) })).toBe(true);
    expect(refractionSlow({ getItem: () => 'ok' })).toBe(false);
  });
});
