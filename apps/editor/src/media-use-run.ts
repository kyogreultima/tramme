// The media of a project kept in step (plan N14): a file changed elsewhere read again, the media nothing uses gathered
// out with the space they took, a medium's uses shown.

import { api } from './api.ts';
import { askUser } from './confirm.ts';
import { forgetFilm } from './filmstrip.ts';
import { fileProject, requireFileProject } from './files.ts';
import { t } from './i18n/index.ts';
import { changedMedia, gatherPlan, unusedMedia } from './media-use.ts';
import { pointer } from '@tramme/core';
import { preview } from './preview.ts';
import { commit, S, toast } from './state.ts';
import { forgetWaves } from './waveforms.ts';

/** media read again from their files: the preview, the thumbs, the waveforms */
export async function reloadMedia(ids: string[]) {
  if (!ids.length) return;
  for (const id of ids) {
    forgetFilm(id);
    try { const url = preview.renderer?.assets.url(id); if (url) forgetWaves(url); } catch { /* not loaded */ }
  }
  await preview.reload(ids);
}

/** the files' versions last seen, by project */
const seen = new Map<string, Map<string, string>>();

/** the media whose file changed since the project was last looked at (another program saved over it) read again, said once */
export async function catchMediaChanges() {
  const project = fileProject();
  if (!project.id) return;
  const files = (await api.info(project.id).catch(() => null))?.files;
  if (!files || !S.project.peek() || S.project.peek().id !== project.id) return;
  const mine = seen.get(project.id) ?? new Map<string, string>();
  seen.set(project.id, mine);
  const changed = changedMedia(S.doc.peek(), mine, files);
  if (!changed.length) return;
  await reloadMedia(changed);
  const doc = S.doc.peek();
  toast(t('mediaUse.reloaded', { list: changed.map((id) => doc.assets[id]?.name ?? id).join(', ') }), 'info', 8000);
}

const mb = (bytes: number) => (bytes / 1e6).toLocaleString(undefined, { maximumFractionDigits: bytes < 1e7 ? 1 : 0 });

/** the media nothing uses taken out of the project and their files deleted, once the user has seen what and how much */
export async function gatherProject() {
  const project = fileProject(), doc = S.doc.peek();
  const ids = unusedMedia(doc);
  if (!ids.length) { toast(t('mediaUse.nothingUnused'), 'info'); return; }
  const files = (await api.info(project.id).catch(() => null))?.files ?? [];
  requireFileProject(project);
  const plan = gatherPlan(doc, ids, files);
  const names = ids.map((id) => doc.assets[id]?.name ?? id);
  const yes = await askUser(t('mediaUse.gatherTitle'), t('mediaUse.gatherText', { n: ids.length, list: names.slice(0, 8).join(', ') + (names.length > 8 ? '…' : ''), mb: mb(plan.bytes) }), t('mediaUse.gatherYes'));
  if (!yes) return;
  requireFileProject(project);
  if (!commit(t('mediaUse.gatherTitle'), ids.map((id) => ({ op: 'remove' as const, path: pointer('assets', id) })))) return;
  let freed = 0;
  const size = new Map(files.map((f) => [f.path, f.size]));
  for (const p of plan.paths) {
    try { await api.removeFile(project.id, p); freed += size.get(p) ?? 0; } catch { /* already gone */ }
  }
  toast(t('mediaUse.gathered', { n: ids.length, mb: mb(freed) }), 'info', 9000);
}
