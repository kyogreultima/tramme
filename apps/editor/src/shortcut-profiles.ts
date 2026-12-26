// The profiles of the keys (plan L18), apart from the table so the settings can read them without the commands.

export type ShortcutProfile = 'tramme' | 'premiere' | 'aftereffects' | 'capcut';
export const SHORTCUT_PROFILES: ShortcutProfile[] = ['tramme', 'premiere', 'aftereffects', 'capcut'];
export interface ShortcutSettings { profile: ShortcutProfile; keys: Record<string, string> }
