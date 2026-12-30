// Run in the page's head before it paints (build.ts inlines it): puts the saved
// theme on the page, so the cover and the first paint are in the colours the
// editor will have, not the default's. settings.ts keeps it from then on.

import { FORMER_PREFERENCES_KEY, PREFERENCES_KEY, savedLook, savedTheme, showLook, showTheme, viewOf } from './pref.ts';

try {
  const raw = localStorage.getItem(PREFERENCES_KEY) ?? localStorage.getItem(FORMER_PREFERENCES_KEY);
  const saved = JSON.parse(raw ?? '{}') as Parameters<typeof savedTheme>[0] & Parameters<typeof savedLook>[0] & { view?: unknown };
  const view = viewOf(raw, saved);
  const theme = showTheme(document, savedTheme(saved), view, matchMedia('(prefers-color-scheme: light)').matches);
  showLook(document, savedLook(saved), theme);
} catch { /* no storage, no preferences: the default theme, as the stylesheet has it */ }
