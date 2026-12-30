// Filing projects (plan S3.2): one or several moved to a folder (one of those in use, a new one, or none), given tags
// (one project's own list, edited; several projects, tags added to each), or deleted together.

import { useState } from 'preact/hooks';
import { folderName, tagList, type Manifest } from '@tramme/project';
import { api } from '../api.ts';
import { t } from '../i18n/index.ts';
import { toast } from '../state.ts';
import { Modal } from './controls.tsx';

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

export function RemoveMany({ projects, onClose, onDone }: { projects: Manifest[]; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const remove = async () => {
    setBusy(true);
    for (const m of projects) {
      try { await api.remove(m.id); } catch (x) { toast(`${m.name}: ${(x as Error).message}`, 'error'); }
    }
    onDone(); onClose();
  };
  return (
    <Modal title={t('home.deleteN', { n: projects.length })} onClose={onClose}>
      <div class="modal-body" data-remove-many>
        <p>{t('home.deleteNConfirm', { n: projects.length })}</p>
        <div class="modal-foot">
          <button type="button" class="btn ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button type="button" class="btn danger solid" disabled={busy} onClick={() => void remove()}>{t('common.delete')}</button>
        </div>
      </div>
    </Modal>
  );
}
