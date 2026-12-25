// The Save as preset dialog (plan F3.2): a name, a folder (the ones already used offered), what the
// preset keeps of the layer (only what it has), and where it goes (every project, or this one). It
// runs the preset-save tool, as the assistant would.

import { signal } from '@preact/signals';
import { useState } from 'preact/hooks';
import { presetKindsOf, type PresetKind } from '@tramme/core';
import { api } from '../api.ts';
import { m, t } from '../i18n/index.ts';
import { foldersOf, savePreset } from '../my-presets.ts';
import { projectAssetUrl } from '../project-asset-url.ts';
import { comp, commit, S, toast } from '../state.ts';
import { layerName } from '../model.ts';
import { Modal, Seg } from './controls.tsx';

/** the layer being kept as a preset, while the dialog is open */
export const savingPreset = signal<string | null>(null);

const KIND_NAMES: Record<PresetKind, string> = {
  layer: m('myPresets.kind.layer'), group: m('myPresets.kind.group'), effects: m('myPresets.kind.effects'),
  motion: m('myPresets.kind.motion'), text: m('myPresets.kind.text'), color: m('myPresets.kind.color'),
};

export function SavePresetDialog() {
  const id = savingPreset.value;
  const layer = id ? comp.value.layers[id] : undefined;
  if (!id || !layer) return null;
  return <SaveForm key={id} id={id} />;
}

function SaveForm({ id }: { id: string }) {
  const layer = comp.value.layers[id], reg = S.registry.value;
  const kinds = presetKindsOf(layer, reg);
  const [name, setName] = useState(layerName(id, layer));
  const [folder, setFolder] = useState('');
  const [kind, setKind] = useState<PresetKind>(kinds[0]);
  const [where, setWhere] = useState<'library' | 'project'>('library');
  const [licence, setLicence] = useState('');
  const folders = foldersOf(reg.listPresets().map((x) => x.preset));
  const close = () => { savingPreset.value = null; };
  // the person's own action: written at once, the project's file added as one undo
  const save = async () => {
    if (!name.trim()) return;
    close();
    const project = S.project.peek().id;
    try {
      const r = await savePreset({ layer: id, kind, name: name.trim(), folder, where, licence }, {
        doc: S.doc.peek(), compId: S.compId.peek(), selection: S.selection.peek(), registry: reg,
        writeFile: async (path, data) => { await api.write(project, path, new Blob([data], { type: 'text/javascript' })); return path; },
        readFile: async (src) => { const res = await fetch(projectAssetUrl(src, S.docUrl.peek())); return res.ok ? res.blob() : null; },
      });
      if (r.ops.length) commit(r.label, r.ops);
      toast(r.notice, 'info', 6000);
    } catch (e) { toast((e as Error).message, 'error', 8000); }
  };
  return (
    <Modal title={t('panel.saveAsPreset')} onClose={close}>
      <form class="modal-body save-preset" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <label class="field-row"><span>{t('myPresets.name')}</span><input class="field" value={name} autoFocus onInput={(e) => setName((e.target as HTMLInputElement).value)} /></label>
        <label class="field-row"><span>{t('myPresets.folder')}</span>
          <input class="field" value={folder} list="preset-folders" placeholder={t('myPresets.noFolder')} onInput={(e) => setFolder((e.target as HTMLInputElement).value)} />
          <datalist id="preset-folders">{folders.map((f) => <option key={f} value={f} />)}</datalist>
        </label>
        <fieldset class="field-row"><legend>{t('myPresets.keeps')}</legend>
          <div class="save-preset-kinds" role="radiogroup">
            {kinds.map((k) => (
              <label key={k} class={`chip${kind === k ? ' on' : ''}`}><input type="radio" name="preset-kind" value={k} checked={kind === k} onChange={() => setKind(k)} />{t(KIND_NAMES[k])}</label>
            ))}
          </div>
        </fieldset>
        <div class="field-row"><span>{t('myPresets.where')}</span>
          <Seg value={where} ariaLabel={t('myPresets.where')} options={[['library', t('myPresets.library')], ['project', t('myPresets.project')]]} onChange={(v) => setWhere(v as 'library' | 'project')} />
        </div>
        <label class="field-row"><span>{t('myPresets.licence')}</span><input class="field" value={licence} placeholder={t('myPresets.licenceHint')} onInput={(e) => setLicence((e.target as HTMLInputElement).value)} /></label>
        <div class="modal-foot">
          <button type="button" class="btn ghost" onClick={close}>{t('common.cancel')}</button>
          <button type="submit" class="btn primary" disabled={!name.trim()}>{t('myPresets.save')}</button>
        </div>
      </form>
    </Modal>
  );
}
