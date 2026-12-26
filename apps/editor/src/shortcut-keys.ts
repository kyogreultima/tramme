// The keys of the commands, set by the user (plan L18): the table's keys (plan K18), a profile close to another
// editor's, and the user's own changes over it; a key told apart from another as a keyboard types it; the conflicts;
// and a key pressed that is one the user moved, run as its command (or held back, when it is the key it left).

import { COMMANDS, type CommandDef } from './commands.ts';

import { SHORTCUT_PROFILES, type ShortcutProfile, type ShortcutSettings } from './shortcut-profiles.ts';
export { SHORTCUT_PROFILES, type ShortcutProfile, type ShortcutSettings };

/** each profile's keys that differ from the table's ('' takes a key away) */
export const PROFILE_KEYS: Record<ShortcutProfile, Record<string, string>> = {
  tramme: {},
  // close to Premiere Pro: Ctrl+K cuts at the playhead (the command search moves to Ctrl+Shift+F)
  premiere: { split: 'Ctrl+K', search: 'Ctrl+Shift+F' },
  // close to After Effects: Ctrl+Shift+D cuts the layer, Alt+[ and Alt+] trim it to the playhead, * (Shift+8) drops a marker
  aftereffects: { split: 'Ctrl+Shift+D', trimIn: 'Alt+[', trimOut: 'Alt+]', marker: 'Shift+8' },
  // close to CapCut: Ctrl+B cuts, Q and W trim, Ctrl+Shift+F watches full screen, no key for the record of keys
  capcut: { watch: 'Ctrl+Shift+F', record: '' },
};

const MODS = ['Ctrl', 'Alt', 'Shift'] as const;

/** a key written the same way whatever order its parts came in: Ctrl, Alt, Shift, then the key, letters in capitals */
export function normalKeys(keys: string): string {
  const parts = keys.split('+').map((x) => x.trim());
  // « Ctrl++ »: the last part is the key « + »
  const key = parts.at(-1) === '' ? '+' : parts.at(-1)!;
  const mods = new Set(parts.slice(0, parts.at(-1) === '' ? -2 : -1).map((x) => ({ cmd: 'Ctrl', control: 'Ctrl', ctrl: 'Ctrl', option: 'Alt', alt: 'Alt', maj: 'Shift', shift: 'Shift' } as Record<string, string>)[x.toLowerCase()] ?? x));
  const name = key.length === 1 ? key.toUpperCase() : ({ esc: 'Escape', del: 'Delete', suppr: 'Delete', backspace: 'Delete', espace: 'Space', ' ': 'Space' } as Record<string, string>)[key.toLowerCase()] ?? key[0].toUpperCase() + key.slice(1);
  return [...MODS.filter((m) => mods.has(m)), name].join('+');
}

/** the ways a key pressed can be written: by the key's place (a layout that moves the letters keeps them) and by what it types */
export function keysOfEvent(e: { key: string; code?: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }): string[] {
  const mods = [e.ctrlKey || e.metaKey ? 'Ctrl' : '', e.altKey ? 'Alt' : '', e.shiftKey ? 'Shift' : ''].filter(Boolean);
  const names = new Set<string>();
  const code = e.code ?? '';
  if (/^Key[A-Z]$/.test(code)) names.add(code.slice(3));
  else if (/^(Digit|Numpad)\d$/.test(code)) names.add(code.slice(-1));
  else if (code === 'BracketLeft') names.add('['); else if (code === 'BracketRight') names.add(']');
  else if (code === 'Comma') names.add(','); else if (code === 'Period') names.add('.');
  else if (code === 'Minus' || code === 'NumpadSubtract') names.add('-'); else if (code === 'NumpadAdd') names.add('+');
  if (e.key === ' ') names.add('Space');
  else if (e.key === 'Backspace' || e.key === 'Delete') names.add('Delete');
  else if (e.key.length === 1) names.add(e.key.toUpperCase());
  else if (!['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) names.add(e.key);
  // « + » typed with Shift on most keyboards: Ctrl++ is met with or without that Shift
  const out = [...names].map((n) => normalKeys([...mods, n].join('+')));
  if (names.has('+')) out.push(normalKeys([...mods.filter((m) => m !== 'Shift'), '+'].join('+')));
  return [...new Set(out)];
}

/** every command's key now: the table's, then the profile's, then the user's (none where '' is written) */
export function effectiveKeys(s: ShortcutSettings, commands: readonly CommandDef[] = COMMANDS): Record<string, string | undefined> {
  const profile = PROFILE_KEYS[s.profile] ?? {};
  return Object.fromEntries(commands.map((c) => {
    const k = c.id in s.keys ? s.keys[c.id] : c.id in profile ? profile[c.id] : c.keys;
    return [c.id, k ? normalKeys(k) : undefined];
  }));
}

/** the keys given to more than one command in one place: each with the commands that share it */
export function keyConflicts(keys: Record<string, string | undefined>, commands: readonly CommandDef[] = COMMANDS): Map<string, string[]> {
  const by = new Map<string, string[]>();
  for (const c of commands) {
    const k = keys[c.id];
    if (!k) continue;
    const at = `${c.where ?? 'everywhere'}|${k}`;
    by.set(at, [...(by.get(at) ?? []), c.id]);
  }
  return new Map([...by].filter(([, ids]) => ids.length > 1));
}

/**
 * What a key pressed comes to when the user's keys differ from the table's: the command to run (its key moved here),
 * `hold` (the key a moved command left, now no one's: held back so the old action does not run), or null (the
 * editor's own handling goes on). `overTimeline`: the timeline's own keys count.
 */
export function remapped(e: Parameters<typeof keysOfEvent>[0], s: ShortcutSettings, overTimeline: boolean, commands: readonly CommandDef[] = COMMANDS): { run: string } | 'hold' | null {
  const now = effectiveKeys(s, commands), base = effectiveKeys({ profile: 'tramme', keys: {} }, commands);
  const moved = commands.filter((c) => now[c.id] !== base[c.id]);
  if (!moved.length) return null;
  const pressed = keysOfEvent(e);
  const here = (c: CommandDef) => !c.where || (c.where === 'timeline' && overTimeline);
  const hit = moved.find((c) => here(c) && now[c.id] && pressed.includes(now[c.id]!));
  if (hit) return { run: hit.id };
  const left = moved.some((c) => base[c.id] && pressed.includes(base[c.id]!) && here(c));
  const owned = commands.some((c) => here(c) && now[c.id] && pressed.includes(now[c.id]!));
  return left && !owned ? 'hold' : null;
}

/** a key being chosen in the settings: the keys pressed meanwhile are the settings', not the commands' */
export const keyCapture = { on: false };

/** the user's keys as a file to keep or give (and read back) */
export const shortcutsFile = (s: ShortcutSettings) => JSON.stringify({ kind: 'tramme-shortcuts', version: 1, profile: s.profile, keys: s.keys }, null, 2);
export function readShortcutsFile(text: string): ShortcutSettings | null {
  try {
    const j = JSON.parse(text) as { kind?: string; profile?: string; keys?: Record<string, unknown> };
    if (j?.kind !== 'tramme-shortcuts' || !j.keys || typeof j.keys !== 'object') return null;
    const ids = new Set(COMMANDS.map((c) => c.id));
    const keys = Object.fromEntries(Object.entries(j.keys).filter(([id, k]) => ids.has(id) && typeof k === 'string' && k.length <= 40).map(([id, k]) => [id, k === '' ? '' : normalKeys(k as string)]));
    return { profile: SHORTCUT_PROFILES.includes(j.profile as ShortcutProfile) ? j.profile as ShortcutProfile : 'tramme', keys };
  } catch { return null; }
}
