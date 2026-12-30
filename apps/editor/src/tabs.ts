// Two tabs of this browser on the same project (plan S13.3). The first holds the project (a Web Lock in its name); a
// second one opened on it shows the project and changes nothing, saves nothing, and says so. « Work here » asks the
// other tab to save what it has, takes the project from it and reads it again; the other tab then shows it the same way.
// A tab closed or crashed lets the project go by itself (the browser frees its lock).

import { signal } from '@preact/signals';
import { elsewhere, saveNow } from './state.ts';

const lockName = (id: string) => `tramme-project-${id}`;
/** a « Work here » under way: the other tab saving, then the page read again */
export const takingOver = signal(false);

let channel: BroadcastChannel | null = null, project = '';

/** for tests and old browsers: no locks, no second tab to warn about */
const locks = (): LockManager | null => (typeof navigator !== 'undefined' && navigator.locks) || null;

function hold(id: string, options: LockOptions): Promise<boolean> {
  const manager = locks();
  if (!manager) return Promise.resolve(true);
  return new Promise<boolean>((given) => {
    manager.request(lockName(id), options, (lock) => {
      if (!lock) { given(false); return undefined; }
      given(true);
      // held while this page lives: the browser lets it go when the tab closes
      return new Promise<void>(() => {});
    }).catch(() => {
      // taken by another tab (« Work here » there): this one shows the project and changes nothing
      if (project === id) elsewhere.value = true;
      given(false);
    });
  });
}

/** the project opened in this tab: held, or shown as worked on elsewhere */
export async function holdProject(id: string): Promise<void> {
  project = id;
  channel?.close();
  channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(lockName(id)) : null;
  if (channel) channel.onmessage = (e: MessageEvent<{ kind?: string }>) => {
    // another tab is about to work on it: what this one has goes to the server first
    if (e.data?.kind === 'yield' && !elsewhere.peek()) void saveNow().catch(() => {}).finally(() => channel?.postMessage({ kind: 'yielded' }));
  };
  // read again after « Work here »: the project is this tab's, even before the page that took it let it go
  const taken = (() => { try { const v = sessionStorage.getItem(TAKEN) === id; sessionStorage.removeItem(TAKEN); return v; } catch { return false; } })();
  elsewhere.value = !(await hold(id, taken ? { steal: true } : { ifAvailable: true }));
}
const TAKEN = 'tramme.taken';

/** « Work here »: the other tab saves, the project is taken from it, then read again here */
export async function workHere(): Promise<void> {
  if (!project || takingOver.peek()) return;
  takingOver.value = true;
  const saved = new Promise<void>((done) => {
    const wait = setTimeout(done, 4000);
    const listen = (e: MessageEvent<{ kind?: string }>) => { if (e.data?.kind === 'yielded') { clearTimeout(wait); channel?.removeEventListener('message', listen); done(); } };
    channel?.addEventListener('message', listen);
  });
  channel?.postMessage({ kind: 'yield' });
  await saved;
  // the other tab lets go of it; read again, what it saved comes with the page
  await hold(project, { steal: true });
  try { sessionStorage.setItem(TAKEN, project); } catch { /* the next page asks again */ }
  location.reload();
}
