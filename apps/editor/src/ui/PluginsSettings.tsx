// The Plugins section of the settings: the plugins installed on this device, where they are kept, each
// with what it brings, turned on or off, updated or removed; an import by
// the file picker or a drop, with the install question before any of its
// code runs; and every plugin backed up in one file and brought back.

import { useEffect, useRef, useState } from 'preact/hooks';
import { asksMore, compareVersions } from '@tramme/project';
import { catalogue, checkRevoked, download, publishPlugin, readCatalogue, report, updateOf, type MarketPlugin } from '../market.ts';
import { account } from '../accounts.ts';
import { backup, canPickFolder, copiesIn, stopped, copyId, copyOps, offIn, folderAccess, folderName, forgetFolder, installed, persistence, pickFolder, refreshInstalled, setEnabled, storageKind, uninstall, type Installed } from '../installed.ts';
import { platform, tauri } from '../tauri.ts';
import { api } from '../api.ts';
import { preview } from '../preview.ts';
import { importPluginFiles, kindsLabel, reachLabel } from '../plugin-install.ts';
import { saveBlob } from '../download.ts';
import { granted, setGrant, type GrantKind } from '../grants.ts';
import { prefs } from '../settings.ts';
import { commit, S, toast } from '../state.ts';
import { t } from '../i18n/index.ts';
import { fileProject, requireFileProject } from '../files.ts';
import { Toggle } from './controls.tsx';
import { Icon } from './icons.tsx';
import { Row, Section } from './SettingsRows.tsx';

/** the marketplace (market.ts): its plugins, installed through the same question as an import, updates offered */
function Discover() {
  useEffect(() => { void readCatalogue(); void checkRevoked(); }, []);
  const list = catalogue.value;
  const [busy, setBusy] = useState<string | null>(null);
  const [reporting, setReporting] = useState<{ id: string; reason: string } | null>(null);
  if (!list) return null;
  const take = async (p: MarketPlugin) => {
    setBusy(p.id);
    try { await importPluginFiles([await download(p)]); } catch (e) { toast((e as Error).message, 'error'); }
    setBusy(null);
  };
  const mine = installed.value;
  return (
    <Section title={t('market.title')} hint={t('market.hint')}>
      {!list.length && <Row label={t('market.empty')} hint={t('market.emptyHint')}><span /></Row>}
      {list.map((p) => {
        const have = mine.find((x) => x.manifest.id === p.id);
        const update = have ? updateOf(have, list) : null;
        const reach = [...p.version.permissions.network, ...p.version.permissions.providers];
        return (
          <Row key={p.id} label={`${p.name} ${p.version.version}`} badge={`@${p.author.handle}`}
            hint={[p.description, reach.length ? t('market.reaches', { reach: reach.join(', ') }) : '', p.licence].filter(Boolean).join(' · ')}>
            <div style={{ display: 'flex', gap: 6 }}>
              {!have && <button class="btn sm" disabled={busy === p.id} onClick={() => take(p)}><Icon name="download" />{t('market.install')}</button>}
              {update && <button class="btn sm primary" disabled={busy === p.id} onClick={() => take(p)}>{t('market.update', { version: p.version.version })}</button>}
              {have && !update && <span class="faint" style={{ fontSize: 11 }}>{t('market.installed')}</span>}
              <button class="icon-btn" title={t('market.report')} onClick={() => setReporting(reporting?.id === p.id ? null : { id: p.id, reason: '' })}><Icon name="alert" /></button>
            </div>
            {reporting?.id === p.id && (
              <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                <span class="field" style={{ flex: 1 }}><input value={reporting.reason} placeholder={t('market.reportWhy')} onInput={(e) => setReporting({ id: p.id, reason: (e.target as HTMLInputElement).value })} /></span>
                <button class="btn sm" onClick={async () => { toast((await report(p, reporting.reason)) ? t('market.reported') : t('market.unavailable'), 'info'); setReporting(null); }}>{t('market.send')}</button>
              </div>
            )}
          </Row>
        );
      })}
    </Section>
  );
}

/** an installed plugin turned off or on in the open project (its document keeps the list) */
function setInProject(id: string, on: boolean) {
  const doc = S.doc.peek(), off = offIn(doc).filter((x) => x !== id);
  const value = on ? off : [...off, id];
  commit(on ? t('plugins.onHere') : t('plugins.offHere'), [{ op: doc.meta.pluginsOff === undefined ? 'add' : 'replace', path: '/meta/pluginsOff', value }]);
}

/** the installed version put in the open project in place of its copy (asked per project, never done alone) */
async function useInProject(p: Installed) {
  const project = fileProject();
  const doc = S.doc.peek(), { ops, files } = copyOps(doc, p);
  for (const [path, blob] of files) {
    requireFileProject(project);
    await api.write(project.id, path, blob, blob.type ? { type: blob.type } : {});
  }
  requireFileProject(project);
  if (commit(t('plugins.usedHere', { name: p.manifest.name, version: p.manifest.version }), ops)) await preview.reload([copyId(p)]);
}

/** what a plugin declared it may reach, each given or not: given in advance here, taken back here; a use asks for the others */
function PluginGrants({ p }: { p: Installed }) {
  const { network, providers, files } = p.manifest.permissions, id = p.manifest.id;
  void prefs.value.grants;
  const host = (o: string) => { try { return new URL(o).host; } catch { return o; } };
  const origin = (o: string) => { try { return new URL(o).origin; } catch { return o; } };
  const all: { kind: GrantKind; target: string; label: string }[] = [
    ...network.map((o) => ({ kind: 'network' as const, target: origin(o), label: t('grants.network', { host: host(o) }) })),
    ...providers.map((x) => ({ kind: 'provider' as const, target: x, label: t('grants.provider', { provider: x }) })),
    ...files.map((x) => ({ kind: 'files' as const, target: x, label: t('grants.files', { path: x }) })),
  ];
  if (!all.length) return null;
  return (
    <ul class="set-list">
      {all.map((g) => {
        const on = granted(id, g.kind, g.target);
        return (
          <li key={`${g.kind}:${g.target}`}>
            <span class="set-list-name">{g.label}</span>
            <span class="faint">{on ? t('grants.given') : t('grants.askedAtUse')}</span>
            <Toggle on={on} onChange={(v) => setGrant(id, g.kind, g.target, v)} />
          </li>
        );
      })}
    </ul>
  );
}

function PluginRow({ p }: { p: Installed }) {
  const [sure, setSure] = useState(false);
  const m = p.manifest;
  // this project's copy, older than the one installed: offered, never applied alone
  const copy = S.project.value ? copiesIn(S.doc.value)[m.id] : undefined;
  const older = copy !== undefined && compareVersions(copy, m.version) < 0;
  return (
    <Row below={<PluginGrants p={p} />} label={`${m.name} ${m.version}`} badge={stopped.value.has(m.id) ? t('plugins.stoppedBadge') : m.id.startsWith('local/') ? undefined : m.id} hint={[m.description, m.kinds.length ? t('plugins.brings', { kinds: kindsLabel(m.kinds) }) : '', asksMore(m.permissions) ? t('plugins.mayReach', { reach: reachLabel(m.permissions) }) : '', `${(p.size / 1024).toFixed(1)} KB${p.files.size ? ` · ${t('plugins.nFiles', { n: p.files.size })}` : ''}`].filter(Boolean).join(' · ')}>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        {older && <button class="btn sm" title={t('plugins.olderHere', { name: m.name, copy, version: m.version })} onClick={() => useInProject(p).catch((e) => toast((e as Error).message, 'error'))}>{t('plugins.useHere', { version: m.version })}</button>}
        {S.project.value && p.enabled && <span class="hint" style={{ fontSize: 11 }}>{t('plugins.inProject')}</span>}
        {S.project.value && p.enabled && <Toggle on={!offIn(S.doc.value).includes(m.id)} onChange={(v) => setInProject(m.id, v)} />}
        <Toggle on={p.enabled} onChange={(v) => setEnabled(p, v)} />
        {/* its author publishes it, where there is a marketplace and an account */}
        {catalogue.value && account.value.status === 'in' && !m.id.startsWith('local/') && (
          <button class="icon-btn" title={t('market.publish')} onClick={() => publishPlugin(p).then((r) => toast(r.state === 'listed' ? t('market.published') : t('market.inReview'), 'info')).catch((e) => toast((e as Error).message, 'error'))}><Icon name="upload" /></button>
        )}
        {sure
          ? <button class="btn sm danger" onClick={() => uninstall(p).catch((e) => toast((e as Error).message, 'error'))}>{t('plugins.removeSure')}</button>
          : <button class="icon-btn" title={t('common.remove')} onClick={() => setSure(true)}><Icon name="trash" /></button>}
      </div>
    </Row>
  );
}

export function Plugins() {
  const input = useRef<HTMLInputElement>(null), restore = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [locked, setLocked] = useState(false);
  // the list follows the folder: read again when the window comes back
  useEffect(() => {
    folderAccess().then((ok) => setLocked(!ok));
    const again = () => { refreshInstalled().catch(() => {}); };
    window.addEventListener('focus', again);
    return () => window.removeEventListener('focus', again);
  }, []);
  const kind = storageKind.value;
  const where = kind === 'desktop' ? t('plugins.whereDesktop') : kind === 'folder' ? t('plugins.whereFolder', { name: folderName.value ?? '' }) : kind === 'browser' ? t('plugins.whereBrowser') : t('plugins.whereServer');
  const list = installed.value;
  const newer = (p: Installed) => list.some((q) => q !== p && q.manifest.id === p.manifest.id && compareVersions(q.manifest.version, p.manifest.version) > 0);
  return (
    <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); if (e.dataTransfer?.files.length) void importPluginFiles(e.dataTransfer.files); }} class={over ? 'drop-over' : ''}>
      <Section title={t('plugins.title')} hint={t('plugins.hint')}>
        <Row label={t('plugins.where')} hint={where}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {kind === 'desktop' && platform === 'desktop' && <button class="btn sm" onClick={() => tauri!.core.invoke('desktop_open_plugins').catch((e) => toast(String(e), 'error'))}><Icon name="folder" />{t('plugins.openFolder')}</button>}
            {canPickFolder() && kind !== 'folder' && <button class="btn sm" onClick={() => pickFolder().catch((e) => { if ((e as Error).name !== 'AbortError') toast((e as Error).message, 'error'); })}><Icon name="folder" />{t('plugins.pickFolder')}</button>}
            {kind === 'folder' && locked && <button class="btn sm" onClick={async () => { if (await folderAccess(true)) { setLocked(false); await refreshInstalled(); } }}><Icon name="unlock" />{t('plugins.allowAgain')}</button>}
            {kind === 'folder' && <button class="btn sm" onClick={() => forgetFolder()}>{t('plugins.forgetFolder')}</button>}
            <button class="icon-btn" title={t('plugins.readAgain')} onClick={() => refreshInstalled()}><Icon name="loop" /></button>
          </div>
        </Row>
        {kind === 'browser' && persistence.value === 'refused' && <Row label={t('plugins.notPersistent')} hint={t('plugins.notPersistentHint')}><span /></Row>}
        <Row label={t('plugins.import')} hint={t('plugins.importHint')}>
          <div style={{ display: 'flex', gap: 6 }}>
            <button class="btn sm" onClick={() => input.current?.click()}><Icon name="upload" />{t('plugins.choose')}</button>
            <input ref={input} type="file" multiple accept=".js,.mjs,.trammeplugin,.tramme-preset,.zip" style={{ display: 'none' }} onChange={(e) => { const f = (e.target as HTMLInputElement).files; if (f) void importPluginFiles(f); (e.target as HTMLInputElement).value = ''; }} />
          </div>
        </Row>
        <Row label={t('plugins.backup')} hint={t('plugins.backupHint')}>
          <div style={{ display: 'flex', gap: 6 }}>
            <button class="btn sm" disabled={!list.length} onClick={() => saveBlob(backup(), 'tramme-plugins.zip')}><Icon name="download" />{t('plugins.exportAll')}</button>
            <button class="btn sm" onClick={() => restore.current?.click()}>{t('plugins.importBackup')}</button>
            <input ref={restore} type="file" accept=".zip" style={{ display: 'none' }} onChange={(e) => { const f = (e.target as HTMLInputElement).files; if (f) void importPluginFiles(f); (e.target as HTMLInputElement).value = ''; }} />
          </div>
        </Row>
      </Section>
      <Discover />
      <Section title={t('plugins.installedTitle', { n: list.length })}>
        {list.length ? list.map((p) => <PluginRow key={p.file} p={p} />) : <Row label={t('plugins.none')} hint={t('plugins.noneHint')}><span /></Row>}
        {list.some(newer) && <Row label="" hint={t('plugins.duplicates')}><span /></Row>}
      </Section>
    </div>
  );
}
