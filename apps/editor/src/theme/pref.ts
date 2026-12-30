// The theme and the view chosen, read and put on the page. Shared by the
// settings (which keep and change them) and by boot.ts, a script of a few lines
// the page runs before it paints, so a light theme never starts dark. No import
// but types: boot.ts carries what this file does.

/** a theme is one palette; system follows the computer */
export type ThemeId = 'system' | 'studio' | 'obsidian' | 'carbon' | 'dusk' | 'paper' | 'linen' | 'porcelain' | 'frost' | 'liquid-glass' | 'contrast';
/**
 * simple: the film, its play and what to change in it (its texts, its pictures), for a first film (plan S6); the studio: the film
 * in front, directed by notes the assistant carries out; the atelier: the layers, the timeline and the inspector, for the detail
 */
export type View = 'simple' | 'studio' | 'atelier';

export const THEME_IDS: ThemeId[] = ['system', 'studio', 'obsidian', 'carbon', 'dusk', 'paper', 'linen', 'porcelain', 'frost', 'liquid-glass', 'contrast'];
/** the views, in the order they are offered */
export const VIEWS: View[] = ['simple', 'studio', 'atelier'];
const DARK_LEGACY: string[] = ['studio', 'obsidian', 'carbon', 'dusk'], LIGHT_LEGACY: string[] = ['paper', 'linen', 'porcelain'];
/** the themes the meta colour-scheme and the system mode resolve to */
/** the glass themes: they share the frosted material and its pointer light, and the home's wallpaper */
export const GLASS_THEMES: ThemeId[] = ['frost', 'liquid-glass'];
export const LIGHT_THEMES: ThemeId[] = ['paper', 'linen', 'porcelain', 'frost', 'liquid-glass'];
/** the window bar's colour, per theme (system resolves to one of the two) */
export const BAR: Record<string, string> = { studio: '#090f13', obsidian: '#050708', carbon: '#101010', dusk: '#150f0a', paper: '#f0f4f7', linen: '#f7f3ec', porcelain: '#eef2f6', frost: '#ededee', 'liquid-glass': '#ededee', contrast: '#000000' };

/** how much fits on screen (plan S11.2): the rows, fields and buttons as drawn, or tighter */
export type Density = 'comfortable' | 'compact';
export const DENSITIES: Density[] = ['comfortable', 'compact'];
/** a list's row, per density, in px: the stylesheet's --row, and what the timeline counts its rows by */
export const ROW_OF: Record<Density, number> = { comfortable: 28, compact: 24 };
/** the text sizes offered, in % of the interface's own */
export const TEXT_SIZES = [90, 100, 110, 120, 130];
/**
 * The accent colours offered beside each theme's own (plan S11.3): a shade for the dark themes and one for the light,
 * each read at 4.5:1 as text on every surface of those themes, its focus ring at 3:1, the words on it at 4.5:1
 * (accents.test.ts). [accent, hover, words on it, accent as text]
 */
export const ACCENTS = {
  blue: { dark: ['#6aa8ff', '#8cbcff', '#04182f', '#7fb4ff'], light: ['#1f62c4', '#1a53a6', '#ffffff', '#1d5cb8'] },
  violet: { dark: ['#a78bfa', '#bba5fb', '#1d1238', '#b49dfb'], light: ['#6d4fd1', '#5b40b3', '#ffffff', '#6447c9'] },
  rose: { dark: ['#f0709b', '#f48fb1', '#2e0a17', '#f383a8'], light: ['#c0386a', '#a32f5a', '#ffffff', '#b5325f'] },
  amber: { dark: ['#f2b24c', '#f5c26f', '#2b1a02', '#f2b24c'], light: ['#95600c', '#7d500a', '#ffffff', '#8a580b'] },
  green: { dark: ['#5ccf8a', '#7dd9a1', '#062614', '#5ccf8a'], light: ['#1d7a45', '#18663a', '#ffffff', '#1b7341'] },
} as const satisfies Record<string, { dark: readonly string[]; light: readonly string[] }>;
/** the theme's own accent, or one of the others */
export type Accent = 'theme' | keyof typeof ACCENTS;
export const ACCENT_IDS: Accent[] = ['theme', ...Object.keys(ACCENTS) as (keyof typeof ACCENTS)[]];
/** the themes that keep their own accent: high contrast's is chosen for its contrast */
const OWN_ACCENT: string[] = ['contrast'];

export interface Look { density: Density; textSize: number; accent: Accent }
/** the density, the text size and the accent in saved preferences, the defaults for anything else */
export const savedLook = (saved: { density?: unknown; textSize?: unknown; accent?: unknown }): Look => ({
  density: DENSITIES.includes(saved.density as Density) ? saved.density as Density : 'comfortable',
  textSize: TEXT_SIZES.includes(saved.textSize as number) ? saved.textSize as number : 100,
  accent: ACCENT_IDS.includes(saved.accent as Accent) ? saved.accent as Accent : 'theme',
});
const ACCENT_VARS = ['--accent', '--accent-hover', '--on-accent', '--accent-text', '--accent-line', '--accent-soft'];
/**
 * The density, the text size and the accent on the page, over the theme shown (the one showTheme returned): data-density
 * and --text-scale on <html>, read by the stylesheet's tokens, and the accent's colours set on it, over the theme's own.
 */
export function showLook(doc: Document, look: Look, theme: ThemeId) {
  const root = doc.documentElement;
  root.dataset.density = look.density;
  // a page with no style to set (a test's stand-in document)
  if (!root.style) return;
  if (look.textSize === 100) root.style.removeProperty('--text-scale');
  else root.style.setProperty('--text-scale', String(look.textSize / 100));
  const shades = look.accent !== 'theme' && !OWN_ACCENT.includes(theme) ? ACCENTS[look.accent][LIGHT_THEMES.includes(theme) ? 'light' : 'dark'] : null;
  if (!shades) { for (const v of ACCENT_VARS) root.style.removeProperty(v); delete root.dataset.accent; return; }
  const [accent, hover, on, text] = shades;
  root.dataset.accent = look.accent;
  for (const [v, value] of [['--accent', accent], ['--accent-hover', hover], ['--on-accent', on], ['--accent-text', text], ['--accent-line', accent], ['--accent-soft', `color-mix(in srgb, ${accent} 14%, transparent)`]]) root.style.setProperty(v, value);
}

/** where the preferences are kept in the browser */
export const PREFERENCES_KEY = 'tramme.preferences';
/** and where they were kept under the tool's earlier name */
export const FORMER_PREFERENCES_KEY = 'emotion.preferences';

/** Liquid Glass: the frosted surfaces that bend the picture behind them (refraction.ts) */
export const DEFAULT_THEME: ThemeId = 'liquid-glass';
export const DEFAULT_VIEW: View = 'studio';
/** the view of someone who has never been here (nothing saved yet): the simple one (plan S6.1) */
export const NEWCOMER_VIEW: View = 'simple';
/** the view the saved preferences say, a newcomer's when nothing is saved */
export const viewOf = (raw: string | null, saved: { view?: unknown }): View => (VIEWS.includes(saved.view as View) ? saved.view as View : raw === null ? NEWCOMER_VIEW : DEFAULT_VIEW);

/** the theme in saved preferences: the one chosen, or what the former mode and per-mode themes mean, else the default */
export function savedTheme(saved: { theme?: unknown; mode?: unknown; lightTheme?: unknown; darkTheme?: unknown }): ThemeId {
  const { theme, mode } = saved;
  if (typeof theme === 'string' && THEME_IDS.includes(theme as ThemeId)) return theme as ThemeId;
  if (mode === 'light') return LIGHT_LEGACY.includes(String(saved.lightTheme)) ? saved.lightTheme as ThemeId : 'paper';
  if (mode === 'dark') return DARK_LEGACY.includes(String(saved.darkTheme)) ? saved.darkTheme as ThemeId : 'studio';
  if (theme === 'dark') return 'studio';
  if (theme === 'light') return 'paper';
  return DEFAULT_THEME;
}

/** the theme and the view on the page: data-theme and data-view on <html>, read by the stylesheet's tokens, and the colours the browser draws (its bar, its scrollbars) */
export function showTheme(doc: Document, chosen: ThemeId, view: View, systemLight: boolean): ThemeId {
  const theme = chosen === 'system' ? (systemLight ? 'paper' : 'studio') : chosen;
  doc.documentElement.dataset.theme = theme;
  doc.documentElement.dataset.view = view;
  doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR[theme] ?? BAR.studio);
  doc.querySelector('meta[name="color-scheme"]')?.setAttribute('content', LIGHT_THEMES.includes(theme) ? 'light' : 'dark');
  return theme;
}
