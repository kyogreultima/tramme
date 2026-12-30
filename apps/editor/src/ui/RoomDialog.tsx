// Little room left (plan S13.4): before a file that will not fit, or when a project opens with little room, what this
// project can let go of, each with its size and one press to let it go; the file goes once there is room for it.

import { useEffect, useState } from 'preact/hooks';
import { api } from '../api.ts';
import { fileProject } from '../files.ts';
import { m, t } from '../i18n/index.ts';
import { freeable, fits, roomAsk, roomLeft, type Freeable } from '../space.ts';
import { commit, S, toast } from '../state.ts';
import { listVersions, removeVersion } from '../versions.ts';
import { Modal } from './controls.tsx';

const mb = (bytes: number) => t('topbar.nMb', { n: bytes >= 1e7 ? Math.round(bytes / 1e6) : (bytes / 1e6).toFixed(1) });
const KIND = { versions: m('room.versions'), proxies: m('room.proxies'), renders: m('room.renders'), trash: m('room.trash') };
const HINT = { versions: m('room.versionsHint'), proxies: m('room.proxiesHint'), renders: m('room.rendersHint'), trash: m('room.trashHint') };

/** what can go, read from the project open now */
async function readFreeable(): Promise<Freeable[]> {
  const project = fileProject();
  const [info, versions] = await Promise.all([api.info(project.id), listVersions(project).catch(() => [])]);
  return freeable(info.files, S.doc.peek(), versions);
}

/** one thing let go of: its files deleted, and what in the document or the versions pointed at them */
async function letGo(f: Freeable) {
  const project = fileProject();
  if (f.kind === 'trash') { await api.emptyTrash(); return; }
  if (f.kind === 'versions') { for (const v of f.versions ?? []) await removeVersion(project, v); return; }
  if (f.kind === 'proxies') {
    const doc = S.doc.peek(), ids = f.proxies ?? [];
    // the originals no longer point at their light copies: the preview plays them again
    const ops = [
      ...Object.entries(doc.assets).filter(([, a]) => ids.includes((a as { proxy?: string }).proxy ?? '')).map(([id]) => ({ op: 'remove' as const, path: `/assets/${id}/proxy` })),
      ...ids.map((id) => ({ op: 'remove' as const, path: `/assets/${id}` })),
    ];
    if (ops.length && !commit(t('room.proxies'), ops)) return;
  }
  await Promise.all(f.files.map((path) => api.removeFile(project.id, path).catch(() => {})));
}

export function RoomDialog() {
  const ask = roomAsk.value;
  const [items, setItems] = useState<Freeable[] | null>(null);
  const [left, setLeft] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const read = async () => { setItems(await readFreeable().catch(() => [])); setLeft(await roomLeft()); };
  useEffect(() => { if (ask) { setLeft(ask.left); void read(); } else setItems(null); }, [ask]);
  if (!ask) return null;
  const enough = ask.need > 0 && fits(ask.need, left);
  const go = async (f: Freeable) => {
    setBusy(f.kind);
    try { await letGo(f); } catch (e) { toast((e as Error).message, 'error'); }
    setBusy(null);
    await read();
  };
  return (
    <Modal title={ask.need ? t('room.title') : t('room.lowTitle')} onClose={() => ask.answer(false)}>
      <div class="modal-body room" data-room>
        <p>{ask.need ? t('room.lead', { need: mb(ask.need), left: mb(left ?? ask.left) }) : t('room.lowLead', { left: mb(left ?? ask.left) })}</p>
        {items === null ? <p class="faint">{t('room.reading')}</p> : (
          <div class="room-items">
            {items.map((f) => (
              <div key={f.kind} class="room-item" data-free={f.kind}>
                <div class="grow"><b>{t(KIND[f.kind])}</b>{f.bytes !== null && <span class="mono faint"> · {mb(f.bytes)}</span>}<div class="faint">{t(HINT[f.kind])}</div></div>
                <button class="btn sm" disabled={!!busy} onClick={() => void go(f)}>{busy === f.kind ? t('room.freeing') : t('room.free')}</button>
              </div>
            ))}
          </div>
        )}
        <div class="modal-foot">
          <button class="btn ghost" onClick={() => ask.answer(false)}>{ask.need ? t('room.giveUp') : t('common.close')}</button>
          {ask.need > 0 && <button class="btn solid" disabled={!enough} data-room-go onClick={() => ask.answer(true)}>{t('room.goOn')}</button>}
        </div>
      </div>
    </Modal>
  );
}
