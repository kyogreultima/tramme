// The projects as this device last listed them: the home page draws them at
// once on its way back from a project (a new page, its memory gone), then the
// list asked again replaces them when it answers. Whose they are changes only
// with a sign-in or a sign-out, which forget them (accounts.ts).

import type { Manifest } from '@tramme/project';

const KEY = 'tramme.projects';

/** the last list, or null when there is none (a first visit, another account since) */
export function lastProjects(): Manifest[] | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return Array.isArray(v) ? v as Manifest[] : null;
  } catch { return null; }
}

/** the list as the server just gave it */
export function keepProjects(list: Manifest[]): void {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* private mode, or full: listed again next time */ }
}

/** another person's projects from now on: none drawn before theirs answer */
export function forgetProjects(): void {
  try { localStorage.removeItem(KEY); localStorage.removeItem(OPENED); } catch { /* private mode */ }
}

// ── the projects last opened on this device (plan S3.3), for the editor's menu of recent projects ──

const OPENED = 'tramme.projects.opened';
const OPENED_MAX = 12;

const openedIds = (): string[] => {
  try { const v = JSON.parse(localStorage.getItem(OPENED) ?? '[]'); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []; } catch { return []; }
};

/** a project opened: first of the list */
export function noteOpened(id: string): void {
  try { localStorage.setItem(OPENED, JSON.stringify([id, ...openedIds().filter((x) => x !== id)].slice(0, OPENED_MAX))); } catch { /* private mode */ }
}

/** the projects to offer, the last opened first, then the last changed, the one open left out */
export function recentProjects(list: Manifest[], current: string, n = 6): Manifest[] {
  const byId = new Map(list.map((m) => [m.id, m]));
  const opened = openedIds().map((id) => byId.get(id)).filter((m): m is Manifest => !!m);
  const rest = [...list].sort((a, b) => b.modified.localeCompare(a.modified));
  return [...new Set([...opened, ...rest])].filter((m) => m.id !== current).slice(0, n);
}
