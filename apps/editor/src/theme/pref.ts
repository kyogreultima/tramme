// The theme and the view chosen, read and put on the page. Shared by the
// settings (which keep and change them) and by boot.ts, a script of a few lines
// the page runs before it paints, so a light theme never starts dark. No import
// but types: boot.ts carries what this file does.

/** a theme is one palette; system follows the computer */
export type ThemeId = 'system' | 'studio' | 'obsidian' | 'carbon' | 'dusk' | 'paper' | 'linen' | 'porcelain' | 'frost' | 'liquid-glass';
/**
 * simple: the film, its play and what to change in it (its texts, its pictures), for a first film (plan S6); the studio: the film
 * in front, directed by notes the assistant carries out; the atelier: the layers, the timeline and the inspector, for the detail
 */
export type View = 'simple' | 'studio' | 'atelier';

export const THEME_IDS: ThemeId[] = ['system', 'studio', 'obsidian', 'carbon', 'dusk', 'paper', 'linen', 'porcelain', 'frost', 'liquid-glass'];
/** the views, in the order they are offered */
export const VIEWS: View[] = ['simple', 'studio', 'atelier'];
const DARK_LEGACY: string[] = ['studio', 'obsidian', 'carbon', 'dusk'], LIGHT_LEGACY: string[] = ['paper', 'linen', 'porcelain'];
/** the themes the meta colour-scheme and the system mode resolve to */
/** the glass themes: they share the frosted material and its pointer light, and the home's wallpaper */
export const GLASS_THEMES: ThemeId[] = ['frost', 'liquid-glass'];
export const LIGHT_THEMES: ThemeId[] = ['paper', 'linen', 'porcelain', 'frost', 'liquid-glass'];
/** the window bar's colour, per theme (system resolves to one of the two) */
export const BAR: Record<string, string> = { studio: '#090f13', obsidian: '#050708', carbon: '#101010', dusk: '#150f0a', paper: '#f0f4f7', linen: '#f7f3ec', porcelain: '#eef2f6', frost: '#ededee', 'liquid-glass': '#ededee' };

/** how much fits on screen (plan S11.2): the rows, fields and buttons as drawn, or tighter */
export type Density = 'comfortable' | 'compact';
export const DENSITIES: Density[] = ['comfortable', 'compact'];
/** a list's row, per density, in px: the stylesheet's --row, and what the timeline counts its rows by */
export const ROW_OF: Record<Density, number> = { comfortable: 28, compact: 24 };
/** the text sizes offered, in % of the interface's own */
export const TEXT_SIZES = [90, 100, 110, 120, 130];
/** the density and the text size in saved preferences, the defaults for anything else */
export const savedLook = (saved: { density?: unknown; textSize?: unknown }): { density: Density; textSize: number } => ({
  density: DENSITIES.includes(saved.density as Density) ? saved.density as Density : 'comfortable',
  textSize: TEXT_SIZES.includes(saved.textSize as number) ? saved.textSize as number : 100,
});
/** the density and the text size on the page: data-density and --text-scale on <html>, read by the stylesheet's tokens */
export function showLook(doc: Document, look: { density: Density; textSize: number }) {
  doc.documentElement.dataset.density = look.density;
  if (look.textSize === 100) doc.documentElement.style.removeProperty('--text-scale');
  else doc.documentElement.style.setProperty('--text-scale', String(look.textSize / 100));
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
