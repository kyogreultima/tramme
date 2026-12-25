// The plugins' marketplace from the editor (the Worker's market.ts): its
// catalogue, a package downloaded and checked against the hash the catalogue
// gives before the install question of an import, the installed plugins
// checked for newer versions and for revoked ones (turned off, and said so).
// Where the app has no marketplace (no accounts), all of it stays silent.

import { signal } from '@preact/signals';
import type { PluginManifest } from '@tramme/project';
import { t } from './i18n/index.ts';
import { installed, setEnabled, urlOf, type Installed } from './installed.ts';
import { S, toast } from './state.ts';
import { queryWords } from './words.ts';

export interface MarketPlugin {
  id: string;
  name: string;
  description?: string;
  licence?: string;
  homepage?: string;
  author: { name: string; handle: string };
  version: { version: string; permissions: PluginManifest['permissions']; kinds: string[]; size: number; sha256: string; changelog?: string };
  versions: string[];
}

/** the catalogue, once read; null while unknown or where there is none */
export const catalogue = signal<MarketPlugin[] | null>(null);

export async function readCatalogue(): Promise<MarketPlugin[] | null> {
  try {
    const r = await fetch('/api/market');
    catalogue.value = r.ok ? ((await r.json()) as MarketPlugin[]) : null;
  } catch { catalogue.value = null; }
  return catalogue.value;
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

/** a plugin's package of the catalogue, as a file to install, its bytes checked against the catalogue's hash */
export async function download(p: MarketPlugin): Promise<File> {
  const [handle, name] = p.id.split('/');
  const r = await fetch(`/api/market/${encodeURIComponent(handle)}/${encodeURIComponent(name)}/${encodeURIComponent(p.version.version)}`);
  if (!r.ok) throw new Error(t('market.unavailable'));
  const bytes = await r.arrayBuffer();
  if (hex(await crypto.subtle.digest('SHA-256', bytes)) !== p.version.sha256) throw new Error(t('market.altered', { name: p.name }));
  return new File([bytes], `${name}.trammeplugin`, { type: 'application/zip' });
}

/** the newer version the catalogue has of an installed plugin; none when it is up to date or not from the catalogue */
export function updateOf(p: Installed, list: MarketPlugin[] | null): MarketPlugin | null {
  const found = list?.find((m) => m.id === p.manifest.id);
  return found && newer(found.version.version, p.manifest.version) ? found : null;
}

export function newer(a: string, b: string): boolean {
  const pa = a.split(/[.+-]/).map((n) => Number(n) || 0), pb = b.split(/[.+-]/).map((n) => Number(n) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  return false;
}

/** an installed plugin published in the marketplace, as its author: its package made from what is installed */
export async function publishPlugin(p: Installed): Promise<{ state: 'listed' | 'pending' }> {
  // loaded once in a sandbox of its own first: a plugin the engine refuses (a setting of an unknown type…) is not sent
  const { browserHost } = await import('./plugins/index.ts');
  const host = browserHost('');
  let broken: string[] = [];
  try {
    const id = `publish:${p.file}`;
    const decl = (await host.ensure([{ id, url: urlOf(p) }])).get(id);
    // a broken preset is not delivered (plan F16): each problem named, nothing sent
    if (decl?.presets?.length) {
      const { pluginPresetProblems } = await import('./preset-check.ts');
      broken = (await pluginPresetProblems(decl, S.registry.peek())).map((x) => `${x.preset}: ${x.problem}`);
    }
  }
  catch (e) { throw new Error(t('market.publishFailed', { error: (e as Error).message })); }
  finally { host.dispose(); }
  if (broken.length) throw new Error(t('market.publishFailed', { error: t('market.brokenPresets', { problems: broken.slice(0, 5).join('; ') + (broken.length > 5 ? ` (+${broken.length - 5})` : '') }) }));
  const { writePluginPackage } = await import('@tramme/project');
  const r = await fetch('/api/market/publish', { method: 'POST', body: writePluginPackage({ module: p.code, files: p.files }) as BodyInit });
  if (!r.ok) {
    let said = '';
    try { said = ((await r.json()) as { error?: string }).error ?? ''; } catch { /* not JSON */ }
    throw new Error(t('market.publishFailed', { error: said || String(r.status) }));
  }
  return (await r.json()) as { state: 'listed' | 'pending' };
}

/** a plugin of the catalogue reported, with the reason */
export async function report(p: MarketPlugin, reason: string): Promise<boolean> {
  const [handle, name] = p.id.split('/');
  const r = await fetch(`/api/market/${encodeURIComponent(handle)}/${encodeURIComponent(name)}/report`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ reason }) });
  return r.ok;
}

/** the installed plugins whose version was revoked: turned off, and the person told which */
export async function checkRevoked(): Promise<string[]> {
  let revoked: { id: string; version: string }[];
  try {
    const r = await fetch('/api/market/revoked');
    if (!r.ok) return [];
    revoked = await r.json();
  } catch { return []; }
  const hit = installed.peek().filter((p) => p.enabled && revoked.some((v) => v.id === p.manifest.id && v.version === p.manifest.version));
  for (const p of hit) setEnabled(p, false);
  if (hit.length) toast(t('market.revoked', { names: hit.map((p) => p.manifest.name).join(', ') }), 'error', 12000);
  return hit.map((p) => p.manifest.id);
}

/** the plugins of the catalogue that answer a request, best first: each word of the request (read as every
 * search of the editor reads one) found in the plugin's name or id, else in its description or the kinds it
 * brings; a word's start is enough */
export function searchCatalogue(list: MarketPlugin[], query: string, limit = 5): MarketPlugin[] {
  const asked = [...new Set(queryWords(query))];
  if (!asked.length) return [];
  const scored = list.map((p) => {
    const name = queryWords(`${p.name} ${p.id}`), rest = queryWords(`${p.description ?? ''} ${p.version.kinds.join(' ')}`);
    let score = 0;
    for (const w of asked) {
      if (name.some((x) => x.startsWith(w) || w.startsWith(x) && x.length > 3)) score += 2;
      else if (rest.some((x) => x.startsWith(w) || w.startsWith(x) && x.length > 3)) score += 1;
    }
    return { p, score };
  });
  return scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score || a.p.name.localeCompare(b.p.name)).slice(0, limit).map((s) => s.p);
}
