// What an installed plugin may do beyond its project, given one capability at
// a time (docs/safe-projects-roadmap.md, step 5): a plugin declares what it
// may reach (network addresses, provider routes, files of the project beyond
// its assets), and each of them is asked the first time it is used, saying
// what will happen ("Send to this address?"), never as a question about
// running code. A yes is remembered for that plugin and that one capability;
// the settings show each one and take it back. A new address or a broader
// permission asks again. Approving the install never grants anything.

import { askUser } from './confirm.ts';
import { t } from './i18n/index.ts';
import { prefs, setPrefs, type Grant, type GrantKind } from './settings.ts';

export type { Grant, GrantKind };

const same = (g: Grant, plugin: string, kind: GrantKind, target: string) => g.plugin === plugin && g.kind === kind && g.target === target;

/** whether this plugin was given this capability */
export const granted = (plugin: string, kind: GrantKind, target: string) => prefs.peek().grants.some((g) => same(g, plugin, kind, target));

/** the capabilities given to a plugin */
export const grantsOf = (plugin: string) => prefs.peek().grants.filter((g) => g.plugin === plugin);

/** a capability given (the settings: allowed in advance) or taken back */
export function setGrant(plugin: string, kind: GrantKind, target: string, on: boolean): void {
  const rest = prefs.peek().grants.filter((g) => !same(g, plugin, kind, target));
  setPrefs({ grants: on ? [...rest, { plugin, kind, target, at: Date.now() }] : rest });
}

/** every capability of a plugin taken back (it was removed) */
export const forgetPlugin = (plugin: string) => setPrefs({ grants: prefs.peek().grants.filter((g) => g.plugin !== plugin) });

/** the question of one capability, saying what will happen */
export function grantQuestion(name: string, kind: GrantKind, target: string): { title: string; text: string; yes: string } {
  if (kind === 'network') {
    const host = (() => { try { return new URL(target).host; } catch { return target; } })();
    return { title: t('grants.networkTitle', { host }), text: t('grants.networkText', { name, host }), yes: t('grants.allow') };
  }
  if (kind === 'provider') return { title: t('grants.providerTitle', { provider: target }), text: t('grants.providerText', { name, provider: target }), yes: t('grants.allow') };
  return { title: t('grants.filesTitle', { path: target }), text: t('grants.filesText', { name, path: target }), yes: t('grants.allow') };
}

/** the questions open now, one per capability: requests made together wait for the same answer */
const asking = new Map<string, Promise<boolean>>();

/**
 * Whether a plugin may use a capability now: given already, or the person
 * says yes now (remembered). In a turn of the assistant left alone nobody can
 * answer: it stays refused, and the settings can give it in advance.
 */
export function ask(plugin: string, name: string, kind: GrantKind, target: string): Promise<boolean> {
  if (granted(plugin, kind, target)) return Promise.resolve(true);
  const key = `${plugin}\n${kind}\n${target}`;
  let open = asking.get(key);
  if (!open) {
    const q = grantQuestion(name, kind, target);
    open = askUser(q.title, q.text, q.yes).then((yes) => {
      if (yes) setGrant(plugin, kind, target, true);
      return yes;
    }).finally(() => asking.delete(key));
    asking.set(key, open);
  }
  return open;
}
