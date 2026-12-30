// The preview of a table before it comes in (plan P1): what was read of it (separator, encoding, the first row as
// names, the decimal mark, the order of dates), each choice changeable, and its first rows under typed columns.

import { useEffect, useMemo, useState } from 'preact/hooks';
import type { DecimalMark, Separator, TableEncoding } from '@tramme/project';
import { askTableLink, importTable, pendingTables, previewTable, skipTable, tableLinkAsked, type TableChoice } from '../table-import.ts';
import { pasteTextLayer } from './clipboard-events.ts';
import { t } from '../i18n/index.ts';
import { Modal, Select } from './controls.tsx';

const SHOWN_ROWS = 8;
const SEPARATORS: [Separator, () => string][] = [[',', () => t('tables.sepComma')], [';', () => t('tables.sepSemicolon')], ['\t', () => t('tables.sepTab')], ['|', () => t('tables.sepBar')]];
const ENCODINGS: TableEncoding[] = ['utf-8', 'windows-1252', 'utf-16le', 'utf-16be'];
const TYPE_LABEL = { number: () => t('tables.typeNumber'), date: () => t('tables.typeDate'), bool: () => t('tables.typeBool'), string: () => t('tables.typeText') };

const shown = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'boolean' ? (v ? t('tables.yes') : t('tables.no')) : String(v));

export function TableImportDialog() {
  const pending = pendingTables.value[0];
  const [choice, setChoice] = useState<TableChoice>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { setChoice({}); }, [pending]);
  const read = useMemo(() => {
    if (!pending) return null;
    try { return { table: previewTable(pending, choice) }; } catch (e) { return { error: (e as Error).message }; }
  }, [pending, choice]);
  if (!pending || !read) return null;
  const table = 'table' in read ? read.table : null;
  const set = (patch: TableChoice) => setChoice({ ...choice, ...patch });
  const text = !!table?.sep;
  return (
    <Modal title={t('tables.title', { name: pending.name })} onClose={skipTable} wide>
      <div class="modal-body table-import" data-table-import>
        {table ? <>
          <div class="table-import-choices">
            {text && <label>{t('tables.separator')}<Select value={table.sep!} title={t('tables.separator')} options={SEPARATORS.map(([v, label]) => [v, label()] as [string, string])} onChange={(v) => set({ sep: v as Separator })} /></label>}
            {text && table.encoding && <label>{t('tables.encoding')}<Select value={table.encoding} title={t('tables.encoding')} options={ENCODINGS.map((e) => [e, e.toUpperCase()] as [string, string])} onChange={(v) => set({ encoding: v as TableEncoding })} /></label>}
            <label>{t('tables.decimal')}<Select value={table.decimal} title={t('tables.decimal')} options={[[',', t('tables.decimalComma')], ['.', t('tables.decimalPoint')]]} onChange={(v) => set({ decimal: v as DecimalMark })} /></label>
            <label>{t('tables.dates')}<Select value={table.dayFirst ? 'day' : 'month'} title={t('tables.dates')} options={[['day', t('tables.dayFirst')], ['month', t('tables.monthFirst')]]} onChange={(v) => set({ dayFirst: v === 'day' })} /></label>
            <label class="table-import-check"><input type="checkbox" data-table-header checked={table.header} onChange={(e) => set({ header: (e.currentTarget as HTMLInputElement).checked })} />{t('tables.firstRowNames')}</label>
          </div>
          <div class="table-import-count">{t('tables.count', { rows: table.rows.length, columns: table.columns.length })}</div>
          <div class="json-table-wrap">
            <table class="json-table" data-table-preview>
              <thead><tr>{table.columns.map((c) => <th key={c.key}><span>{c.key}</span><small class="faint" data-type={c.type}>{TYPE_LABEL[c.type]()}{c.unit ? ` (${c.unit})` : ''}</small></th>)}</tr></thead>
              <tbody>{table.rows.slice(0, SHOWN_ROWS).map((r, i) => <tr key={i}>{table.columns.map((c) => <td key={c.key} class={c.type === 'number' ? 'num' : undefined}>{shown(r[c.key])}</td>)}</tr>)}</tbody>
            </table>
          </div>
          {table.rows.length > SHOWN_ROWS && <div class="faint">{t('tables.more', { n: table.rows.length - SHOWN_ROWS })}</div>}
        </> : <div class="prop-note err" role="alert">{t('tables.unreadable', { error: 'error' in read ? read.error ?? '' : '' })}</div>}
        <div class="modal-foot">
          {pending.pasted !== undefined && <button class="btn ghost" onClick={() => { const s = pending.pasted!; skipTable(); pasteTextLayer(s); }}>{t('tables.asText')}</button>}
          <button class="btn ghost" onClick={skipTable}>{t('common.cancel')}</button>
          <button class="btn primary" data-table-import-go disabled={!table?.rows.length || busy} onClick={() => { setBusy(true); void importTable(choice).finally(() => setBusy(false)); }}>{t('tables.import')}</button>
        </div>
      </div>
    </Modal>
  );
}

/** the link of a sheet published on the web, or of a CSV or spreadsheet file, read into the preview */
export function TableLinkDialog() {
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  if (!tableLinkAsked.value) return null;
  const close = () => { tableLinkAsked.value = false; setLink(''); };
  const go = () => { if (!link.trim() || busy) return; setBusy(true); void askTableLink(link).then(close).finally(() => setBusy(false)); };
  return (
    <Modal title={t('tables.fromLink')} onClose={close}>
      <div class="modal-body">
        <p class="faint">{t('tables.linkHint')}</p>
        <input class="input" type="url" data-table-link value={link} placeholder="https://" autoFocus onInput={(e) => setLink((e.currentTarget as HTMLInputElement).value)} onKeyDown={(e) => { if (e.key === 'Enter') go(); }} />
        <div class="modal-foot">
          <button class="btn ghost" onClick={close}>{t('common.cancel')}</button>
          <button class="btn primary" data-table-link-go disabled={!link.trim() || busy} onClick={go}>{t('tables.read')}</button>
        </div>
      </div>
    </Modal>
  );
}
