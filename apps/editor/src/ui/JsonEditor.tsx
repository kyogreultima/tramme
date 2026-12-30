// The editor of a JSON setting (plan C8): rows under columns for data (paste from a spreadsheet,
// import a CSV), a list for messages or points, swatches for colours, a field per key for an object,
// a few numbers side by side for a size; any of them nested in another. The raw JSON stays in an
// Advanced fold, its error shown at the line instead of refused without a word.

import { useEffect, useState } from 'preact/hooks';
import type { PropDef, Token } from '@tramme/core';
import { cellType, coerce, jsonError, parseGrid, rowsFromGrid, shapeOf, type CellType, type Column } from '../json-shape.ts';
import { t } from '../i18n/index.ts';
import { ColorField, NumberField } from './controls.tsx';
import { Icon } from './icons.tsx';
import { openGrid } from './TableGrid.tsx';
import type { GridTable } from '../table-grid.ts';

type Commit = (v: unknown) => void;
interface Props { def: Partial<Pick<PropDef, 'shape' | 'items' | 'default'>>; value: unknown; tokens: Record<string, Token>; onCommit: Commit; depth?: number }

/** past this depth an element is edited as JSON in place: a rig inside a list inside a table is rare */
const DEEPEST = 4;

const move = <T,>(list: T[], i: number, by: number): T[] => {
  const j = i + by;
  if (j < 0 || j >= list.length) return list;
  const out = list.slice();
  [out[i], out[j]] = [out[j], out[i]];
  return out;
};

export function JsonEditor({ def, value, tokens, onCommit, depth = 0 }: Props) {
  return (
    <div class="json-edit">
      <Shaped def={def} value={value} tokens={tokens} onCommit={onCommit} depth={depth} />
      {depth === 0 && <RawJson value={value} onCommit={onCommit} />}
    </div>
  );
}

function Shaped({ def, value, tokens, onCommit, depth = 0 }: Props) {
  const shape = shapeOf(def, value);
  const item = def.items && 'type' in def.items ? def.items as PropDef : undefined;
  switch (shape.kind) {
    case 'tuple': {
      const v = Array.isArray(value) ? value as number[] : Array.isArray(def.default) ? def.default as number[] : shape.labels.map(() => 0);
      return <div class="json-tuple">{shape.labels.map((axis, i) => <NumberField key={axis} axis={axis} value={Number(v[i] ?? 0)} onCommit={(n) => onCommit(shape.labels.map((_, j) => (j === i ? n : Number(v[j] ?? 0))))} />)}</div>;
    }
    case 'numbers': case 'strings':
      return <Plain list={Array.isArray(value) ? value : []} type={shape.kind === 'numbers' ? 'number' : 'string'} onCommit={onCommit} />;
    case 'colors':
      return <Colors list={Array.isArray(value) ? value as string[] : []} tokens={tokens} onCommit={onCommit} />;
    case 'table':
      return <Table rows={Array.isArray(value) ? value : []} columns={shape.columns} pairs={shape.pairs} tokens={tokens} onCommit={onCommit} />;
    case 'keyvalue':
      return <Fields obj={value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}} item={item} tokens={tokens} onCommit={onCommit} depth={depth} />;
    case 'list':
      return <List list={Array.isArray(value) ? value : []} def={def} tokens={tokens} onCommit={onCommit} depth={depth} />;
    default:
      return <Value value={value} tokens={tokens} onCommit={onCommit} depth={depth} />;
  }
}

/** one value of any kind: a number, a text, a colour, yes or no, or a list or an object edited in place */
function Value({ value, tokens, onCommit, depth, type }: { value: unknown; tokens: Record<string, Token>; onCommit: Commit; depth: number; type?: CellType }) {
  const kind = type ?? cellType([value]);
  if (value !== null && typeof value === 'object') {
    if (depth >= DEEPEST) return <RawJson value={value} onCommit={onCommit} open />;
    return <Shaped def={{}} value={value} tokens={tokens} onCommit={onCommit} depth={depth + 1} />;
  }
  if (kind === 'number') return <NumberField value={Number(value ?? 0)} onCommit={onCommit} />;
  if (kind === 'bool') return <input type="checkbox" class="json-check" checked={value === true} onChange={(e) => onCommit((e.currentTarget as HTMLInputElement).checked)} />;
  if (kind === 'color') return <ColorField value={String(value ?? '#FFFFFF')} tokens={tokens} onCommit={onCommit} />;
  return <Cell value={value} type="string" onCommit={onCommit} />;
}

/** a cell as a spreadsheet's: typed, kept on Enter or when left, Escape to undo */
function Cell({ value, type, onCommit, label }: { value: unknown; type: CellType; onCommit: Commit; label?: string }) {
  const shown = value === null || value === undefined ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
  const [text, setText] = useState<string | null>(null);
  const done = () => { if (text !== null && text !== shown) onCommit(coerce(text, type)); setText(null); };
  return (
    <input class={`json-cell${type === 'number' ? ' num' : ''}`} value={text ?? shown} aria-label={label} spellcheck={false}
      onInput={(e) => setText((e.currentTarget as HTMLInputElement).value)} onBlur={done}
      onKeyDown={(e) => { if (e.key === 'Enter') { done(); (e.currentTarget as HTMLInputElement).blur(); } else if (e.key === 'Escape') { setText(null); (e.currentTarget as HTMLInputElement).blur(); } }} />
  );
}

/** the buttons of a row: up, down, out */
function RowTools({ i, n, onMove, onRemove }: { i: number; n: number; onMove: (by: number) => void; onRemove: () => void }) {
  return (
    <span class="json-row-tools">
      <button class="icon-btn xs" disabled={i === 0} title={t('inspector.jsonMoveUp')} onClick={() => onMove(-1)}><Icon name="chevronUp" /></button>
      <button class="icon-btn xs" disabled={i === n - 1} title={t('inspector.jsonMoveDown')} onClick={() => onMove(1)}><Icon name="chevronDown" /></button>
      <button class="icon-btn xs" title={t('inspector.jsonRemove')} onClick={onRemove}><Icon name="x" /></button>
    </span>
  );
}

/** plain values one per line; lines pasted become as many entries */
function Plain({ list, type, onCommit }: { list: unknown[]; type: 'number' | 'string'; onCommit: Commit }) {
  const set = (i: number, v: unknown) => onCommit(list.map((x, j) => (j === i ? v : x)));
  const paste = (e: ClipboardEvent, i: number) => {
    const text = e.clipboardData?.getData('text/plain') ?? '';
    if (!/[\n\t]/.test(text)) return;
    e.preventDefault();
    const added = parseGrid(text).flat().filter((c) => c.trim()).map((c) => coerce(c, type));
    onCommit([...list.slice(0, i), ...added, ...list.slice(i + 1)]);
  };
  return (
    <div class="json-list">
      {list.map((v, i) => (
        <div key={i} class="json-row" onPaste={(e) => paste(e as unknown as ClipboardEvent, i)}>
          <Cell value={v} type={type} onCommit={(x) => set(i, x)} label={t('inspector.jsonItem', { n: i + 1 })} />
          <RowTools i={i} n={list.length} onMove={(by) => onCommit(move(list, i, by))} onRemove={() => onCommit(list.filter((_, j) => j !== i))} />
        </div>
      ))}
      <button class="btn sm ghost json-add" onClick={() => onCommit([...list, type === 'number' ? (typeof list.at(-1) === 'number' ? list.at(-1) : 0) : ''])}><Icon name="plus" />{t('inspector.jsonAdd')}</button>
    </div>
  );
}

/** colours as swatches, the project's palette a click away */
function Colors({ list, tokens, onCommit }: { list: string[]; tokens: Record<string, Token>; onCommit: Commit }) {
  const palette = Object.entries(tokens).filter(([, k]) => k.type === 'color').map(([name]) => `@${name}`);
  return (
    <div class="json-list">
      {list.map((c, i) => (
        <div key={i} class="json-row">
          <ColorField value={c} tokens={tokens} onCommit={(v) => onCommit(list.map((x, j) => (j === i ? v : x)))} />
          <RowTools i={i} n={list.length} onMove={(by) => onCommit(move(list, i, by))} onRemove={() => onCommit(list.filter((_, j) => j !== i))} />
        </div>
      ))}
      <div class="json-tools">
        <button class="btn sm ghost" onClick={() => onCommit([...list, list.at(-1) ?? palette[0] ?? '#FFFFFF'])}><Icon name="plus" />{t('inspector.jsonAdd')}</button>
        {palette.length > 0 && <button class="btn sm ghost" onClick={() => onCommit(palette)}><Icon name="palette" />{t('inspector.jsonProjectPalette')}</button>}
      </div>
    </div>
  );
}

/** rows under columns: cells typed, columns named and added, rows moved, a grid pasted or a CSV read in */
function Table({ rows, columns: given, pairs, tokens, onCommit }: { rows: unknown[]; columns: Column[]; pairs: boolean; tokens: Record<string, Token>; onCommit: Commit }) {
  const [extra, setExtra] = useState<string[]>([]);
  const columns = [...given, ...extra.filter((k) => !given.some((c) => c.key === k)).map((key) => ({ key, type: 'string' as CellType }))];
  useEffect(() => { setExtra([]); }, [rows]);
  const cell = (r: unknown, c: Column, j: number) => (pairs ? (r as unknown[])[j] : (r as Record<string, unknown>)?.[c.key]);
  const setCell = (i: number, c: Column, j: number, v: unknown) => onCommit(rows.map((r, k) => {
    if (k !== i) return r;
    if (pairs) { const a = (r as unknown[]).slice(); a[j] = v; return a; }
    const o = { ...(r as Record<string, unknown>) };
    if (v === null || v === '') delete o[c.key]; else o[c.key] = v;
    return o;
  }));
  const rename = (from: string, to: string) => {
    const name = to.trim();
    if (!name || name === from || columns.some((c) => c.key === name)) return;
    if (extra.includes(from)) { setExtra(extra.map((k) => (k === from ? name : k))); return; }
    onCommit(rows.map((r) => Object.fromEntries(Object.entries(r as Record<string, unknown>).map(([k, v]) => [k === from ? name : k, v]))));
  };
  const dropColumn = (key: string) => {
    if (extra.includes(key)) { setExtra(extra.filter((k) => k !== key)); return; }
    onCommit(rows.map((r) => { const o = { ...(r as Record<string, unknown>) }; delete o[key]; return o; }));
  };
  const blank = () => (pairs ? columns.map(() => 0) : Object.fromEntries(columns.filter((c) => c.type !== 'nested').map((c) => [c.key, c.type === 'number' ? 0 : c.type === 'bool' ? false : c.type === 'color' ? '#FFFFFF' : ''])));
  const append = (text: string, replace = false) => {
    const added = rowsFromGrid(parseGrid(text), columns, pairs);
    if (added.length) onCommit(replace ? added : [...rows, ...added]);
  };
  const paste = (e: ClipboardEvent) => {
    const text = e.clipboardData?.getData('text/plain') ?? '';
    if (!/[\n\t]/.test(text)) return;
    e.preventDefault();
    append(text);
  };
  return (
    <div class="json-table-box" onPaste={(e) => paste(e as unknown as ClipboardEvent)}>
      <div class="json-table-wrap">
        <table class="json-table">
          <thead><tr>
            {columns.map((c) => (
              <th key={c.key}>
                {pairs ? c.key : <span class="json-col"><Cell value={c.key} type="string" onCommit={(v) => rename(c.key, String(v ?? ''))} label={t('inspector.jsonColumn')} />
                  <button class="icon-btn xs" title={t('inspector.jsonRemove')} onClick={() => dropColumn(c.key)}><Icon name="x" /></button></span>}
              </th>
            ))}
            <th />
          </tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                {columns.map((c, j) => (
                  <td key={c.key}>{c.type === 'color' ? <ColorField value={String(cell(r, c, j) ?? '#FFFFFF')} tokens={tokens} onCommit={(v) => setCell(i, c, j, v)} />
                    : c.type === 'bool' ? <input type="checkbox" class="json-check" checked={cell(r, c, j) === true} onChange={(e) => setCell(i, c, j, (e.currentTarget as HTMLInputElement).checked)} />
                      : <Cell value={cell(r, c, j)} type={c.type} onCommit={(v) => setCell(i, c, j, v)} label={c.key} />}</td>
                ))}
                <td><RowTools i={i} n={rows.length} onMove={(by) => onCommit(move(rows, i, by))} onRemove={() => onCommit(rows.filter((_, k) => k !== i))} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div class="json-tools">
        <button class="btn sm ghost" onClick={() => onCommit([...rows, blank()])}><Icon name="plus" />{t('inspector.jsonAddRow')}</button>
        {!pairs && <button class="btn sm ghost" onClick={() => { let n = columns.length + 1; while (columns.some((c) => c.key === `${t('inspector.jsonColumn')} ${n}`)) n++; setExtra([...extra, `${t('inspector.jsonColumn')} ${n}`]); }}><Icon name="plus" />{t('inspector.jsonAddColumn')}</button>}
        {typeof navigator !== 'undefined' && navigator.clipboard?.readText && <button class="btn sm ghost" title={t('inspector.jsonPasteHint')} onClick={() => { void navigator.clipboard.readText().then((s) => append(s)).catch(() => {}); }}>{t('inspector.jsonPaste')}</button>}
        {!pairs && !columns.some((c) => c.type === 'nested') && <button class="btn sm ghost" data-open-grid title={t('grid.openHint')} onClick={() => openTableGrid(rows, columns, onCommit)}><Icon name="grid" />{t('grid.open')}</button>}
        <label class="btn sm ghost json-file"><Icon name="upload" />{t('inspector.jsonImportCsv')}
          <input type="file" accept=".csv,.tsv,text/csv,text/tab-separated-values,text/plain" onChange={(e) => {
            const f = (e.currentTarget as HTMLInputElement).files?.[0];
            if (f) void f.text().then((s) => append(s, true));
            (e.currentTarget as HTMLInputElement).value = '';
          }} />
        </label>
      </div>
    </div>
  );
}

/** a setting's rows opened in the grid (plan P2): each change committed, its cells kept as the setting types them */
function openTableGrid(rows: unknown[], columns: Column[], onCommit: Commit) {
  const objects = rows.filter((r): r is Record<string, unknown> => !!r && typeof r === 'object' && !Array.isArray(r));
  const table: GridTable = { rows: objects, columns: columns.map((c) => ({ key: c.key, type: c.type === 'number' ? 'number' : c.type === 'bool' ? 'bool' : 'string' })) };
  openGrid.value = {
    title: t('grid.titleSetting'), table,
    save: (next) => onCommit(next.rows.map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null && v !== undefined && v !== '')))),
  };
}

/** an object: a field per key, a field added by name and kind */
function Fields({ obj, item, tokens, onCommit, depth }: { obj: Record<string, unknown>; item?: PropDef; tokens: Record<string, Token>; onCommit: Commit; depth: number }) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<string>(item?.type === 'number' ? 'number' : item?.type === 'color' ? 'color' : 'string');
  const entries = Object.entries(obj);
  const add = () => {
    const key = name.trim();
    if (!key || key in obj) return;
    const v = kind === 'number' ? 0 : kind === 'color' ? '#FFFFFF' : kind === 'bool' ? false : kind === 'list' ? [] : kind === 'fields' ? {} : '';
    onCommit({ ...obj, [key]: v });
    setName('');
  };
  return (
    <div class="json-fields">
      {entries.map(([k, v]) => (
        <div key={k} class={`json-field${v !== null && typeof v === 'object' ? ' nested' : ''}`}>
          <span class="json-key" title={k}>{k}</span>
          <div class="json-value"><Value value={v} tokens={tokens} depth={depth} type={item?.type === 'color' ? 'color' : undefined} onCommit={(x) => onCommit({ ...obj, [k]: x })} /></div>
          <button class="icon-btn xs" title={t('inspector.jsonRemove')} onClick={() => { const o = { ...obj }; delete o[k]; onCommit(o); }}><Icon name="x" /></button>
        </div>
      ))}
      <div class="json-row json-new">
        <input class="json-cell" value={name} placeholder={t('inspector.jsonKey')} aria-label={t('inspector.jsonKey')} onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} />
        <select value={kind} aria-label={t('inspector.jsonKind')} onChange={(e) => setKind((e.currentTarget as HTMLSelectElement).value)}>
          <option value="string">{t('inspector.jsonKindText')}</option>
          <option value="number">{t('inspector.jsonKindNumber')}</option>
          <option value="color">{t('inspector.jsonKindColor')}</option>
          <option value="bool">{t('inspector.jsonKindBool')}</option>
          <option value="list">{t('inspector.jsonKindList')}</option>
          <option value="fields">{t('inspector.jsonKindFields')}</option>
        </select>
        <button class="icon-btn xs" disabled={!name.trim() || name.trim() in obj} title={t('inspector.jsonAddKey')} onClick={add}><Icon name="plus" /></button>
      </div>
    </div>
  );
}

/** elements each edited on its own, folded past the first few */
function List({ list, def, tokens, onCommit, depth }: { list: unknown[]; def: Props['def']; tokens: Record<string, Token>; onCommit: Commit; depth: number }) {
  const item = def.items;
  const fresh = (): unknown => {
    if (item && !('type' in item)) return Object.fromEntries(Object.entries(item as Record<string, PropDef>).map(([k, d]) => [k, structuredClone(d.default ?? null)]));
    if (item && 'type' in item) return structuredClone((item as PropDef).default ?? null);
    const last = list.at(-1);
    return last === undefined ? '' : structuredClone(last);
  };
  const preview = (v: unknown) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const s = Object.values(v).find((x) => typeof x === 'string' && x);
      if (s) return String(s);
    }
    return '';
  };
  return (
    <div class="json-list">
      {list.map((v, i) => (
        <details key={i} class="json-item" open={list.length <= 3}>
          <summary>
            <span class="json-item-name">{t('inspector.jsonItem', { n: i + 1 })}{preview(v) ? ` · ${preview(v)}` : ''}</span>
            <RowTools i={i} n={list.length} onMove={(by) => onCommit(move(list, i, by))} onRemove={() => onCommit(list.filter((_, j) => j !== i))} />
          </summary>
          <Value value={v} tokens={tokens} depth={depth} onCommit={(x) => onCommit(list.map((y, j) => (j === i ? x : y)))} />
        </details>
      ))}
      <button class="btn sm ghost json-add" onClick={() => onCommit([...list, fresh()])}><Icon name="plus" />{t('inspector.jsonAdd')}</button>
    </div>
  );
}

/** the JSON itself, folded away; what does not parse says where, and is not kept */
export function RawJson({ value, onCommit, open }: { value: unknown; onCommit: Commit; open?: boolean }) {
  const pretty = JSON.stringify(value ?? null, null, 2);
  const [text, setText] = useState<string | null>(null);
  const err = text === null ? null : jsonError(text);
  const done = () => { if (text !== null && !err) { const v = JSON.parse(text); if (JSON.stringify(v) !== JSON.stringify(value ?? null)) onCommit(v); setText(null); } };
  const body = (
    <>
      <textarea class="json-raw-text" aria-label="JSON" spellcheck={false} value={text ?? pretty} rows={Math.min(14, Math.max(3, (text ?? pretty).split('\n').length))}
        onInput={(e) => setText((e.currentTarget as HTMLTextAreaElement).value)} onBlur={done}
        onKeyDown={(e) => { if (e.key === 'Escape') setText(null); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) done(); }} />
      {err && <div class="prop-note err" role="alert">{t('inspector.jsonErrorAt', { line: err.line, column: err.column })}</div>}
    </>
  );
  if (open) return <div class="json-raw">{body}</div>;
  return <details class="json-raw"><summary>{t('inspector.jsonAdvanced')}</summary>{body}</details>;
}
