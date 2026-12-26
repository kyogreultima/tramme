// The project's variables in the composition's inspector (plan I13): a name, its value, its sample; a text reads
// one as {{name}}, and shows its sample while it has no value.

import type { Op, TrammeDoc } from '@tramme/core';
import { t } from '../i18n/index.ts';
import { freeVariableName, variableRows, variablesOps, type VariableRow } from '../variables.ts';
import { TextInput } from './controls.tsx';
import { Icon } from './icons.tsx';

export function VariablesRows({ doc, commit }: { doc: TrammeDoc; commit: (label: string, ops: Op[]) => void }) {
  const rows = variableRows(doc);
  const write = (next: VariableRow[], label: string) => { const ops = variablesOps(doc, next); if (ops.length) commit(label, ops); };
  const change = (i: number, patch: Partial<VariableRow>) => write(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)), t('variables.change'));
  return (
    <div class="variables">
      {rows.length > 0 && (
        <div class="variable-row head"><span>{t('variables.name')}</span><span>{t('variables.value')}</span><span title={t('variables.sampleHint')}>{t('variables.sample')}</span><span /></div>
      )}
      {rows.map((r, i) => (
        <div class="variable-row" key={r.name}>
          <TextInput mono label={t('variables.name')} value={r.name} onCommit={(v) => change(i, { name: v })} />
          <TextInput label={t('variables.value')} value={r.value} placeholder={r.sample} onCommit={(v) => change(i, { value: v })} />
          <TextInput label={t('variables.sample')} value={r.sample} onCommit={(v) => change(i, { sample: v })} />
          <button class="icon-btn xs" title={t('variables.remove')} onClick={() => write(rows.filter((_, j) => j !== i), t('variables.remove'))}><Icon name="x" /></button>
        </div>
      ))}
      <div class="variables-foot">
        <button class="btn sm" onClick={() => write([...rows, { name: freeVariableName(doc), value: '', sample: '' }], t('variables.add'))}>{t('variables.add')}</button>
        <span class="hint">{t('variables.hint', { field: `{{${rows[0]?.name ?? 'price'}}}` })}</span>
      </div>
    </div>
  );
}
