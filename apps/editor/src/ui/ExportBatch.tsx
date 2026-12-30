// Several files in one go (plan D14): a file per section between markers, per
// scene, per composition or per language, named from a pattern whose first names
// are shown before anything is made. Each file is an export of the queue.

import { batchItems, BATCH_BY, DEFAULT_NAME_PATTERN, fileDate, fileNames, type BatchBy, type BatchItem } from '../export-batch.ts';
import { exportSettings, saveExportSettings } from '../export-settings.ts';
import { versionTable } from '../row-versions.ts';
import { m, t } from '../i18n/index.ts';
import { S } from '../state.ts';
import { Select } from './controls.tsx';
import { Icon } from './icons.tsx';

const BY_TEXT: Record<BatchBy, string> = { markers: m('export.batch.markers'), scenes: m('export.batch.scenes'), comps: m('export.batch.comps'), formats: m('export.batch.formats'), languages: m('export.batch.languages'), rows: m('export.batch.rows') };

export interface BatchFile { item: BatchItem; name: string }

/** the files and their names for a cut; `size` says each composition's export size */
export function batchFiles(by: BatchBy, pattern: string, format: string, size: (compId: string) => string): BatchFile[] {
  const doc = S.doc.peek(), items = batchItems(doc, S.compId.peek(), by, versionTable.peek()), project = S.project.peek().name, date = fileDate();
  // a row's own columns in its file's name too ({firstName}), after the export's words
  const names = fileNames(pattern, items.map((item) => ({ vars: { ...(item.values ?? {}), project, composition: doc.compositions[item.compId]?.name ?? item.compId, format, size: size(item.compId), language: item.language, section: item.label, date } })));
  return items.map((item, i) => ({ item, name: names[i] }));
}

export function ExportBatch({ projectId, format, size, disabled, onQueue }: { projectId: string; format: string; size: (compId: string) => string; disabled: boolean; onQueue: (files: BatchFile[]) => void }) {
  void S.version.value;
  const s = exportSettings.value, doc = S.doc.value, compId = S.compId.value;
  // only the cuts that make two files or more here
  const offered = BATCH_BY.filter((by) => batchItems(doc, compId, by, versionTable.value).length > 1);
  if (!offered.length) return null;
  const by = s.batchBy && offered.includes(s.batchBy) ? s.batchBy : null;
  const pattern = s.namePattern ?? DEFAULT_NAME_PATTERN;
  const set = (p: Partial<typeof s>) => saveExportSettings(projectId, { ...exportSettings.peek(), ...p });
  const files = by ? batchFiles(by, pattern, format, size) : [];
  return (
    <div class="export-batch">
      <div class="row"><span class="muted">{t('export.batch.by')}</span>
        <Select value={by ?? 'none'} options={[['none', t('export.batch.none')], ...offered.map((x) => [x, t(BY_TEXT[x], { n: batchItems(doc, compId, x, versionTable.value).length })] as [string, string])]} onChange={(v) => set({ batchBy: v === 'none' ? undefined : v as BatchBy })} title={t('export.batch.by')} />
      </div>
      {by && <>
        <label class="row"><span class="muted">{t('export.batch.pattern')}</span>
          <input class="input mono" value={pattern} spellcheck={false} disabled={disabled} onChange={(e) => set({ namePattern: (e.currentTarget as HTMLInputElement).value || undefined })} />
        </label>
        <div class="faint export-estimate">{t('export.batch.words', { words: t('export.batch.wordList').split(' ').map((w) => `{${w}}`).join(' ') })}{by === 'rows' && ` ${t('export.batch.rowWords', { words: [...new Set(versionTable.value.flatMap((r) => Object.keys(r)))].map((w) => `{${w}}`).join(' ') })}`}</div>
        <ul class="export-batch-names mono">{files.slice(0, 4).map((f) => <li key={f.name}>{f.name}.{format}</li>)}{files.length > 4 && <li class="faint">{t('export.batch.more', { n: files.length - 4 })}</li>}</ul>
        <button class="btn" disabled={disabled} onClick={() => onQueue(files)}><Icon name="film" />{t('export.batch.queue', { n: files.length })}</button>
      </>}
    </div>
  );
}
