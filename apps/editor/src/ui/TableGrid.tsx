// A table edited in a grid (plan P2): a cursor moved with the arrows, Tab and Enter, a cell typed over or edited
// (Enter or F2), cells pasted from a spreadsheet at the cursor, rows inserted and removed, the rows sorted by a
// column, each column typed, its numbers summed and averaged under it, every step undone (Ctrl+Z) and redone. Opened
// on a setting that holds a table and on a table of the project's data; the JSON one step away.

import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { TableColumnType } from '@tramme/project';
import { parseGrid } from '../json-shape.ts';
import { addColumn, cellText, columnStats, GridHistory, insertRow, moveCursor, pasteAt, removeColumn, removeRows, renameColumn, retype, setCell, sortRows, columnsFromRows, type Cursor, type GridTable } from '../table-grid.ts';
import { locale, t } from '../i18n/index.ts';
import { Modal, Select } from './controls.tsx';
import { Icon } from './icons.tsx';
import { RawJson } from './JsonEditor.tsx';

/** the grid open: what it edits, and where each change goes */
export interface OpenGrid { title: string; table: GridTable; save: (t: GridTable) => void }
export const openGrid = signal<OpenGrid | null>(null);

const TYPES: TableColumnType[] = ['string', 'number', 'date', 'bool'];
const TYPE_NAME = { string: () => t('tables.typeText'), number: () => t('tables.typeNumber'), date: () => t('tables.typeDate'), bool: () => t('tables.typeBool') };

export function TableGridPanel() {
  const g = openGrid.value;
  if (!g) return null;
  return (
    <Modal title={g.title} onClose={() => { openGrid.value = null; }} wide>
      <div class="modal-body"><TableGrid initial={g.table} onChange={g.save} /></div>
    </Modal>
  );
}

export function TableGrid({ initial, onChange }: { initial: GridTable; onChange: (t: GridTable) => void }) {
  const history = useRef(new GridHistory(initial));
  const [table, setTable] = useState(initial);
  const [at, setAt] = useState<Cursor>({ row: 0, col: 0 });
  const [editing, setEditing] = useState<string | null>(null);
  const [sorted, setSorted] = useState<{ col: number; down: boolean } | null>(null);
  const [json, setJson] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // a blank line under the last row: typed in, it becomes a row
  const rows = table.rows.length + 1, cols = table.columns.length;

  const apply = (next: GridTable) => {
    if (next === table) return;
    setTable(history.current.push(next));
    onChange(next);
  };
  const back = (redo = false) => { const next = redo ? history.current.redo() : history.current.undo(); setTable(next); onChange(next); };
  const focus = () => box.current?.focus();
  useEffect(() => { box.current?.querySelector<HTMLElement>(`[data-cell="${at.row}:${at.col}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [at]);

  const commitEdit = (move?: string, shift = false) => {
    if (editing !== null) apply(setCell(table, at, editing));
    setEditing(null);
    if (move) setAt(moveCursor(at, move, shift, Math.max(rows, at.row + 2), cols));
    focus();
  };
  const onKey = (e: KeyboardEvent) => {
    const mod = e.ctrlKey || e.metaKey;
    if (editing !== null) {
      // keys typed before the cell's field has taken the focus still go into it
      if (e.key.length === 1 && !mod && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); setEditing((v) => (v ?? '') + e.key); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); commitEdit(e.key, e.shiftKey); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setEditing(null); focus(); }
      return;
    }
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); back(e.shiftKey); return; }
    if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); back(true); return; }
    if (mod && e.key.toLowerCase() === 'c') {
      const c = table.columns[at.col];
      if (c && navigator.clipboard) void navigator.clipboard.writeText(cellText(table.rows[at.row]?.[c.key], c.type, locale));
      return;
    }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Home', 'End'].includes(e.key)) { e.preventDefault(); setAt(moveCursor(at, e.key, e.shiftKey, rows, cols)); return; }
    if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); const c = table.columns[at.col]; if (c) setEditing(cellText(table.rows[at.row]?.[c.key], c.type, locale)); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); apply(setCell(table, at, null)); return; }
    if (e.key.length === 1 && !mod && !e.altKey && cols) { e.preventDefault(); setEditing((v) => (v ?? '') + e.key); }
  };
  const onPaste = (e: ClipboardEvent) => {
    if (editing !== null) return;
    const text = e.clipboardData?.getData('text/plain') ?? '';
    if (!text) return;
    e.preventDefault();
    apply(pasteAt(table, at, parseGrid(text), (n) => `${t('inspector.jsonColumn')} ${n}`));
  };
  const sortBy = (col: number) => {
    const down = sorted?.col === col ? !sorted.down : false;
    setSorted({ col, down });
    apply(sortRows(table, col, down, locale));
  };

  return (
    <div class="table-grid">
      <div class="table-grid-tools">
        <button class="btn sm ghost" data-grid-row-above onClick={() => { apply(insertRow(table, at.row)); focus(); }}><Icon name="plus" />{t('grid.rowAbove')}</button>
        <button class="btn sm ghost" data-grid-row-below onClick={() => { const i = Math.min(table.rows.length, at.row + 1); apply(insertRow(table, i)); setAt({ ...at, row: i }); focus(); }}><Icon name="plus" />{t('grid.rowBelow')}</button>
        <button class="btn sm ghost" data-grid-row-remove disabled={at.row >= table.rows.length} onClick={() => { apply(removeRows(table, at.row)); setAt({ ...at, row: Math.max(0, Math.min(at.row, table.rows.length - 1)) }); focus(); }}><Icon name="trash" />{t('grid.rowRemove')}</button>
        <button class="btn sm ghost" data-grid-column-add onClick={() => { apply(addColumn(table, `${t('inspector.jsonColumn')} ${cols + 1}`)); focus(); }}><Icon name="plus" />{t('grid.column')}</button>
        <span class="table-grid-gap" />
        <button class="icon-btn sm" data-grid-undo title={t('grid.undo')} disabled={!history.current.canUndo} onClick={() => back()}><Icon name="undo" /></button>
        <button class="icon-btn sm" data-grid-redo title={t('grid.redo')} disabled={!history.current.canRedo} onClick={() => back(true)}><Icon name="redo" /></button>
        <button class={`btn sm ghost${json ? ' on' : ''}`} data-grid-json onClick={() => setJson(!json)}><Icon name="code" />{t('grid.showJson')}</button>
      </div>
      {json ? <RawJson value={table.rows} open onCommit={(v) => { if (Array.isArray(v) && v.every((r) => r && typeof r === 'object' && !Array.isArray(r))) apply({ rows: v as GridTable['rows'], columns: columnsFromRows(v as GridTable['rows'], table.columns) }); }} />
        : <div class="table-grid-wrap" ref={box} tabIndex={0} role="grid" aria-label={t('grid.label')} aria-rowcount={table.rows.length} data-table-grid
          onKeyDown={(e) => onKey(e as unknown as KeyboardEvent)} onPaste={(e) => onPaste(e as unknown as ClipboardEvent)}>
          <table class="json-table">
            <thead><tr>
              <th class="table-grid-n" />
              {table.columns.map((c, j) => (
                <th key={c.key} aria-sort={sorted?.col === j ? (sorted.down ? 'descending' : 'ascending') : undefined}>
                  <div class="table-grid-head">
                    <input class="table-grid-name" value={c.key} aria-label={t('inspector.jsonColumn')} onChange={(e) => apply(renameColumn(table, j, (e.currentTarget as HTMLInputElement).value))} onKeyDown={(e) => e.stopPropagation()} />
                    <button class="icon-btn xs" data-grid-sort={j} title={t('grid.sort')} onClick={() => sortBy(j)}><Icon name={sorted?.col === j && sorted.down ? 'chevronDown' : 'chevronUp'} /></button>
                    <button class="icon-btn xs" title={t('inspector.jsonRemove')} onClick={() => apply(removeColumn(table, j))}><Icon name="x" /></button>
                  </div>
                  <Select value={c.type} title={t('grid.type')} options={TYPES.map((x) => [x, TYPE_NAME[x]()] as [string, string])} onChange={(v) => apply(retype(table, j, v as TableColumnType))} />
                </th>
              ))}
            </tr></thead>
            <tbody>
              {[...table.rows, {} as GridTable['rows'][number]].map((r, i) => (
                <tr key={i} aria-rowindex={i + 1} class={i === table.rows.length ? 'table-grid-new' : undefined}>
                  <th class="table-grid-n">{i < table.rows.length ? i + 1 : '+'}</th>
                  {table.columns.map((c, j) => {
                    const on = at.row === i && at.col === j;
                    return (
                      <td key={c.key} data-cell={`${i}:${j}`} role="gridcell" aria-selected={on} class={`${on ? 'on' : ''}${c.type === 'number' ? ' num' : ''}`}
                        onPointerDown={() => { if (editing !== null && !on) commitEdit(); setAt({ row: i, col: j }); }} onDblClick={() => setEditing(cellText(r[c.key], c.type, locale))}>
                        {on && editing !== null
                          ? <input class="table-grid-edit" data-grid-edit autoFocus value={editing} onInput={(e) => setEditing((e.currentTarget as HTMLInputElement).value)} onBlur={() => commitEdit()} />
                          : cellText(r[c.key], c.type, locale)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
            <tfoot><tr>
              <th class="table-grid-n" />
              {table.columns.map((c, j) => { const s = columnStats(table, j); return <td key={c.key} class="num" data-grid-stats={j}>{s ? t('grid.stats', { sum: cellText(s.sum, 'number', locale), mean: cellText(Number(s.mean.toFixed(4)), 'number', locale) }) : ''}</td>; })}
            </tr></tfoot>
          </table>
        </div>}
      <div class="faint table-grid-hint">{t('grid.hint')}</div>
    </div>
  );
}
