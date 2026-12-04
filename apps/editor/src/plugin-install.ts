// The install question of a plugin, one for every way a plugin comes in: an
// import from the settings (a file picked or dropped), the marketplace's
// Discover section, and the assistant offering a plugin of the catalogue.
// Nothing of the plugin runs before the person says yes.

import { PLUGIN_API } from '@tramme/core';
import { asksMore } from '@tramme/project';
import { confirmWith } from './confirm.ts';
import { t } from './i18n/index.ts';
import { KIND_LABEL } from './importer.ts';
import { candidateOf, install, restoreBackup, type Candidate } from './installed.ts';
import { toast } from './state.ts';

export const kindsLabel = (k: string[]) => k.map((x) => KIND_LABEL[x]?.() ?? x).join(', ');
export const reachLabel = (p: Candidate['added']) => [...p.network, ...p.providers.map((x) => t('plugins.provider', { name: x })), ...p.files.map((x) => t('plugins.writes', { path: x }))].join(', ');

/** the install question: what it brings and may reach, its API; nothing of it has run */
export async function installQuestion(c: Candidate, why?: string): Promise<boolean> {
  const m = c.manifest;
  if (m.api > PLUGIN_API) { toast(t('plugins.newerApi', { name: m.name, api: m.api, ours: PLUGIN_API }), 'error'); return false; }
  const who = [m.author && t('plugins.by', { author: m.author }), m.licence].filter(Boolean).join(' · ');
  if (c.replaces) {
    // an update: asked again only when it asks more
    if (!asksMore(c.added)) return true;
    return confirmWith(t('plugins.updateTitle', { name: m.name, from: c.replaces.manifest.version, to: m.version }), `${t('plugins.updateMore', { reach: reachLabel(c.added) })} ${t('grants.askedFirst')}`, t('plugins.update'));
  }
  const text = [
    why ?? '',
    `${m.name} ${m.version}${who ? ` (${who})` : ''}`,
    m.description ?? '',
    m.kinds.length ? t('plugins.brings', { kinds: kindsLabel(m.kinds) }) : t('plugins.bringsNothing'),
    asksMore(m.permissions) ? `${t('plugins.mayReach', { reach: reachLabel(m.permissions) })}. ${t('grants.askedFirst')}` : t('plugins.reachesNothing'),
    t('plugins.sandboxed'),
  ].filter(Boolean).join('\n');
  return confirmWith(t('plugins.installTitle', { name: m.name }), text, t('plugins.install'));
}

/** one file installed after its question; false when the person said no */
export async function installAsked(f: File, why?: string): Promise<boolean> {
  const c = await candidateOf(f);
  if (!(await installQuestion(c, why))) return false;
  await install(c);
  toast(c.replaces ? t('plugins.updated', { name: c.manifest.name, version: c.manifest.version }) : t('plugins.installed', { name: c.manifest.name }), 'info');
  return true;
}

/** files picked or dropped in the settings: plugins, each after its question, or a backup brought back */
export async function importPluginFiles(list: FileList | File[]): Promise<void> {
  for (const f of [...list]) {
    try {
      if (/\.zip$/i.test(f.name)) { const n = await restoreBackup(f); toast(t('plugins.restored', { n }), 'info'); continue; }
      await installAsked(f);
    } catch (e) { toast((e as Error).message, 'error'); }
  }
}
