// A video per row in the composition's inspector (plan P8): the table whose rows are the versions, the row the
// preview shows, and what each column does (a variable a text reads, or the file that takes a stand-in's place).

import { rowStandIns, versionsSetting, type Op, type TrammeDoc } from '@tramme/core';
import { t } from '../i18n/index.ts';
import { checkAllRows, checkingRows, rowIssues, versionLabels, versionRow, versionsOps, versionTable } from '../row-versions.ts';
import { Select } from './controls.tsx';
import { Icon } from './icons.tsx';

export function VersionsRows({ doc, commit }: { doc: TrammeDoc; commit: (label: string, ops: Op[]) => void }) {
  const setting = versionsSetting(doc), rows = versionTable.value, labels = versionLabels.value, at = versionRow.value, issues = rowIssues.value;
  const tables = Object.entries(doc.assets).filter(([, a]) => a.type === 'json');
  const columns = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const standIns = rowStandIns(doc, columns);
  const step = (d: number) => { const n = rows.length; if (!n) return; versionRow.value = at === null ? (d > 0 ? 0 : n - 1) : (at + d + n) % n; };
  return (
    <div class="versions" data-versions>
      <div class="prop"><span /><span class="plabel static" title={t('versions.tableHint')}>{t('versions.table')}</span><div class="pvalue">
        <Select value={setting?.data ?? ''} title={t('versions.tableHint')} options={[['', t('versions.none')], ...tables.map(([id, a]) => [id, a.name ?? id] as [string, string])]} onChange={(v) => { versionRow.value = null; const ops = versionsOps(doc, v || null); if (ops.length) commit(t('versions.choose'), ops); }} />
      </div><span /></div>
      {setting && (
        <>
          <div class="versions-step" data-versions-step>
            <button class="icon-btn xs" title={t('versions.previous')} disabled={!rows.length} onClick={() => step(-1)}><Icon name="chevronLeft" /></button>
            <button class="btn sm ghost" data-versions-film disabled={at === null} onClick={() => { versionRow.value = null; }} title={t('versions.filmHint')}>
              {at === null ? t('versions.film') : t('versions.row', { n: at + 1, of: rows.length, name: labels[at] ?? '' })}
            </button>
            <button class="icon-btn xs" title={t('versions.next')} disabled={!rows.length} onClick={() => step(1)}><Icon name="chevron" /></button>
          </div>
          {rows.length > 0 && (
            <div class="versions-check">
              <button class="btn sm" data-versions-check disabled={checkingRows.value} onClick={() => void checkAllRows()}>{checkingRows.value ? t('versions.checking') : t('versions.check', { n: rows.length })}</button>
              {issues && (issues.length === 0
                ? <span class="hint" data-versions-ok>{t('versions.allGood', { n: rows.length })}</span>
                : <ul class="versions-issues" data-versions-issues>{issues.map((r) => (
                  <li key={r.row}><button class="link" onClick={() => { versionRow.value = r.row; }}>{t('versions.row', { n: r.row + 1, of: rows.length, name: r.label })}</button>
                    {' '}{r.failed ? t('versions.notChecked', { error: r.failed }) : r.issues.slice(0, 2).map((x) => (x.say ? t(x.say.text, x.say.params) : x.message)).join(' · ')}{r.issues.length > 2 ? ` ${t('versions.more', { n: r.issues.length - 2 })}` : ''}</li>
                ))}</ul>)}
            </div>
          )}
          <div class="hint">{rows.length ? t('versions.columns', { n: rows.length, columns: columns.map((c) => (standIns[c] ? t('versions.standIn', { column: c, asset: doc.assets[standIns[c]]?.name ?? standIns[c] }) : `{{${c}}}`)).join(', ') }) : t('versions.empty')}</div>
        </>
      )}
    </div>
  );
}
