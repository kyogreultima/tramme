// Filing projects (plan S3.2): one or several moved to a folder (one of those in use, a new one, or none), given tags
// (one project's own list, edited; several projects, tags added to each). Deleted, they go to the trash (plan S4):
// 10 s to take them back, then the trash keeps them 30 days, restored, erased one by one or all at once.

import { useEffect, useState } from 'preact/hooks';
import { folderName, tagList, TRASH_DAYS, type Manifest } from '@tramme/project';
import { api } from '../api.ts';
import { t } from '../i18n/index.ts';
import { toast } from '../state.ts';
import { ago } from '../model.ts';
import { sizeText } from '../project-order.ts';
import { Modal } from './controls.tsx';
import { Icon } from './icons.tsx';

/** every project changed, one after the other; the ones refused said */
async function each(projects: Manifest[], patch: (m: Manifest) => Parameters<typeof api.update>[1]) {
  for (const m of projects) {
    try { await api.update(m.id, patch(m)); } catch (x) { toast(`${m.name}: ${(x as Error).message}`, 'error'); }
  }
}

export function FolderDialog({ projects, folders, onClose, onDone }: { projects: Manifest[]; folders: string[]; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(projects.length === 1 ? projects[0].folder ?? '' : '');
  const move = async (folder: string) => { await each(projects, () => ({ folder })); onDone(); onClose(); };
  const valid = !name.trim() || !!folderName(name);
  return (
    <Modal title={projects.length === 1 ? t('home.moveToFolder') : t('home.moveNToFolder', { n: projects.length })} onClose={onClose}>
      <form class="modal-body" data-folder-dialog onSubmit={(e) => { e.preventDefault(); if (valid) void move(folderName(name) ?? ''); }}>
        <div class="field"><input value={name} list="home-folders" autoFocus placeholder={t('home.folderPlaceholder')} maxLength={80} onInput={(e) => setName((e.target as HTMLInputElement).value)} /></div>
        <datalist id="home-folders">{folders.map((f) => <option key={f} value={f} />)}</datalist>
        {folders.length > 0 && <div class="chips file-folders">{folders.map((f) => <button key={f} type="button" class="chip" onClick={() => void move(f)}>{f}</button>)}</div>}
        <div class="modal-foot">
          <button type="button" class="btn ghost" onClick={() => void move('')}>{t('home.noFolder')}</button>
          <span class="grow" />
          <button type="button" class="btn ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" class="btn primary" disabled={!valid}>{t('home.move')}</button>
        </div>
      </form>
    </Modal>
  );
}

export function TagsDialog({ projects, tags, onClose, onDone }: { projects: Manifest[]; tags: string[]; onClose: () => void; onDone: () => void }) {
  const one = projects.length === 1;
  const [words, setWords] = useState(one ? (projects[0].tags ?? []).join(', ') : '');
  const typed = tagList(words.split(',').filter((x) => x.trim()));
  const save = async () => {
    if (!typed) return;
    // one project: its list as written; several: the words added to what each has
    await each(projects, (m) => ({ tags: one ? typed : tagList([...(m.tags ?? []), ...typed]) ?? m.tags ?? [] }));
    onDone(); onClose();
  };
  const add = (tag: string) => { if (!words.split(',').some((x) => x.trim().toLowerCase() === tag.toLowerCase())) setWords((w) => (w.trim() ? `${w.replace(/,\s*$/, '')}, ${tag}` : tag)); };
  return (
    <Modal title={one ? t('home.tagsOf', { name: projects[0].name }) : t('home.tagsOfN', { n: projects.length })} onClose={onClose}>
      <form class="modal-body" data-tags-dialog onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div class="field"><input value={words} autoFocus placeholder={t('home.tagsPlaceholder')} onInput={(e) => setWords((e.target as HTMLInputElement).value)} /></div>
        <div class="faint" style={{ fontSize: 'var(--fs-sm)' }}>{one ? t('home.tagsHint') : t('home.tagsAddHint')}</div>
        {tags.length > 0 && <div class="chips file-folders">{tags.map((x) => <button key={x} type="button" class="chip" onClick={() => add(x)}>{x}</button>)}</div>}
        <div class="modal-foot">
          <button type="button" class="btn ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" class="btn primary" disabled={!typed || (!one && !typed.length)}>{t('home.saveTags')}</button>
        </div>
      </form>
    </Modal>
  );
}

/** projects put in the trash (plan S4), then 10 s to take them back */
export async function trashProjects(projects: Manifest[], onDone: () => void) {
  const put: Manifest[] = [];
  for (const m of projects) {
    try { await api.remove(m.id); put.push(m); } catch (x) { toast(`${m.name}: ${(x as Error).message}`, 'error'); }
  }
  onDone();
  if (!put.length) return;
  toast(put.length === 1 ? t('home.trashedOne', { name: put[0].name }) : t('home.trashedN', { n: put.length }), 'info', 10_000, {
    label: t('home.undo'),
    run: async () => {
      for (const m of put) { try { await api.restore(m.id); } catch (x) { toast(`${m.name}: ${(x as Error).message}`, 'error'); } }
      onDone();
    },
  });
}

/** how many whole days are left before a project of the trash is erased */
const daysLeft = (m: Manifest, now = Date.now()) => Math.max(0, Math.ceil((Date.parse(m.trashed ?? '') + TRASH_DAYS * 86_400_000 - now) / 86_400_000));

/** the trash: each project with when it went there, restored or erased; the whole emptied, the room freed said */
export function TrashDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [list, setList] = useState<Manifest[] | null>(null);
  const [ask, setAsk] = useState<null | { kind: 'one'; m: Manifest } | { kind: 'all' }>(null);
  const [busy, setBusy] = useState(false);
  const load = () => api.trash().then(setList, (x) => { toast((x as Error).message, 'error'); setList([]); });
  useEffect(() => { void load(); }, []);
  const changed = () => { void load(); onDone(); };
  const restore = async (m: Manifest) => {
    try { await api.restore(m.id); toast(t('home.restored', { name: m.name })); } catch (x) { toast(`${m.name}: ${(x as Error).message}`, 'error'); }
    changed();
  };
  const erase = async () => {
    if (!ask) return;
    setBusy(true);
    try {
      if (ask.kind === 'one') {
        const r = await api.remove(ask.m.id, true);
        toast(t('home.erased', { name: ask.m.name, size: sizeText('bytes' in r ? r.bytes : 0, document.documentElement.lang || 'en') }));
      } else {
        const r = await api.emptyTrash();
        toast(t('home.trashEmptied', { n: r.deleted, size: sizeText(r.bytes, document.documentElement.lang || 'en') }));
      }
    } catch (x) { toast((x as Error).message, 'error'); }
    setBusy(false); setAsk(null); changed();
  };
  if (ask) {
    return (
      <Modal title={ask.kind === 'one' ? t('home.eraseProject') : t('home.emptyTrash')} onClose={() => setAsk(null)}>
        <div class="modal-body" data-trash-confirm>
          <p>{ask.kind === 'one' ? t('home.eraseConfirm', { name: ask.m.name }) : t('home.emptyConfirm', { n: list?.length ?? 0 })}</p>
          <div class="modal-foot">
            <button type="button" class="btn ghost" onClick={() => setAsk(null)}>{t('common.cancel')}</button>
            <button type="button" class="btn danger solid" disabled={busy} onClick={() => void erase()}>{ask.kind === 'one' ? t('home.eraseForGood') : t('home.emptyTrash')}</button>
          </div>
        </div>
      </Modal>
    );
  }
  return (
    <Modal title={t('home.trash')} onClose={onClose}>
      <div class="modal-body" data-trash>
        <p class="faint" style={{ marginTop: 0 }}>{t('home.trashHint', { n: TRASH_DAYS })}</p>
        {list === null && <p class="faint">{t('home.trashLoading')}</p>}
        {list && !list.length && <p class="faint" data-trash-empty>{t('home.trashIsEmpty')}</p>}
        {list && list.length > 0 && (
          <ul class="trash-list">
            {list.map((m) => (
              <li key={m.id} data-trashed={m.id}>
                <div class="trash-name"><b title={m.name}>{m.name}</b><span class="faint">{t('home.trashedAgo', { when: ago(m.trashed ?? m.modified) })} · {t('home.erasedIn', { n: daysLeft(m) })}</span></div>
                <button type="button" class="btn sm" data-restore onClick={() => void restore(m)}>{t('home.restore')}</button>
                <button type="button" class="icon-btn sm" data-erase title={t('home.eraseForGood')} aria-label={t('home.eraseForGood')} onClick={() => setAsk({ kind: 'one', m })}><Icon name="trash" /></button>
              </li>
            ))}
          </ul>
        )}
        <div class="modal-foot">
          <button type="button" class="btn danger" data-empty-trash disabled={!list?.length} onClick={() => setAsk({ kind: 'all' })}>{t('home.emptyTrash')}</button>
          <span class="grow" />
          <button type="button" class="btn ghost" onClick={onClose}>{t('common.close')}</button>
        </div>
      </div>
    </Modal>
  );
}
