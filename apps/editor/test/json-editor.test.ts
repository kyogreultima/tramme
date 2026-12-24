// @vitest-environment happy-dom
// JSON settings are edited without typing JSON (plan C8): every one of them, in every node, effect and
// pack, gets a table, a list, swatches, fields or numbers side by side, down to what is nested in it;
// a grid pasted from a spreadsheet becomes rows; the raw JSON says at which line it fails.

import { afterEach, describe, expect, it } from 'vitest';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import type { PropDef } from '@tramme/core';
import { coerce, jsonError, parseGrid, rowsFromGrid, shapeOf } from '../src/json-shape.ts';

const { units } = await import('../../../scripts/audit/units.ts');
const { JsonEditor } = await import('../src/ui/JsonEditor.tsx');

/** what the inspector edits as JSON: json settings and outlines that are not curves (every other type has a field of its own) */
const asJson = (d: PropDef) => d.type === 'json' || (d.type === 'path' && d.format !== 'curve' && d.format !== 'hue-curve');

/** every value inside a setting gets a structured editor, not a bare JSON text, down to four levels */
function structured(def: Partial<PropDef>, value: unknown, depth = 0, where = ''): string[] {
  const shape = shapeOf(def, value);
  const bad: string[] = [];
  if (shape.kind === 'value' && value !== null && typeof value === 'object') bad.push(where);
  if (depth >= 4) return bad;
  const v = value === null || value === undefined || (Array.isArray(value) && !value.length) ? def.default : value;
  if (shape.kind === 'list' && Array.isArray(v)) v.forEach((x, i) => { if (x && typeof x === 'object') bad.push(...structured({}, x, depth + 1, `${where}[${i}]`)); });
  if (shape.kind === 'keyvalue' && v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (x && typeof x === 'object') bad.push(...structured({}, x, depth + 1, `${where}.${k}`));
  return bad;
}

describe('JSON settings', () => {
  it('each get an editor that is not raw JSON, in every node, effect and pack', () => {
    const raw: string[] = [];
    let n = 0;
    for (const u of units) {
      const schemas = u.kind === 'preset' ? [] : [u.def.props ?? {}, u.def.params ?? {}];
      for (const schema of schemas) for (const [k, d] of Object.entries(schema as Record<string, PropDef>)) {
        if (!asJson(d)) continue;
        n++;
        raw.push(...structured(d, d.default, 0, `${u.name}.${k}`));
        // empty, as a user may leave it: the declared shape or a list to add to, never a bare text
        if (shapeOf(d, null).kind === 'value') raw.push(`${u.name}.${k} (empty)`);
      }
    }
    expect(n).toBeGreaterThan(25);
    expect(raw).toEqual([]);
  });

  it('read as the right editor', () => {
    expect(shapeOf({ default: [{ label: 'A', value: 1 }] }, null)).toMatchObject({ kind: 'table', columns: [{ key: 'label', type: 'string' }, { key: 'value', type: 'number' }] });
    expect(shapeOf({ default: [3, 5, 8, 13, 21] }, null)).toEqual({ kind: 'numbers' });
    expect(shapeOf({ default: [100, 100, 100] }, null)).toEqual({ kind: 'tuple', labels: ['W', 'H', 'D'] });
    expect(shapeOf({ default: ['#ff0000', '@accent'] }, null)).toEqual({ kind: 'colors' });
    expect(shapeOf({ default: [[0, 0], [1, 2]] }, null)).toMatchObject({ kind: 'table', pairs: true });
    expect(shapeOf({ default: {} }, { a: 1 })).toEqual({ kind: 'keyvalue' });
    expect(shapeOf({ shape: 'box', default: null }, null)).toEqual({ kind: 'tuple', labels: ['X0', 'Y0', 'X1', 'Y1'] });
    expect(shapeOf({ shape: 'table', items: { name: { type: 'string', default: '' }, lon: { type: 'number', default: 0 } } as never, default: [] }, [])).toMatchObject({ kind: 'table', columns: [{ key: 'name', type: 'string' }, { key: 'lon', type: 'number' }] });
  });
});

describe('a grid pasted', () => {
  it('becomes rows, its header naming the columns, numbers read the French way too', () => {
    const cols = [{ key: 'label', type: 'string' as const }, { key: 'value', type: 'number' as const }];
    expect(rowsFromGrid(parseGrid('label\tvalue\nCafé\t1,5\nThé\t2\n'), cols, false)).toEqual([{ label: 'Café', value: 1.5 }, { label: 'Thé', value: 2 }]);
    expect(rowsFromGrid(parseGrid('A;3\nB;4'), cols, false)).toEqual([{ label: 'A', value: 3 }, { label: 'B', value: 4 }]);
    expect(rowsFromGrid(parseGrid('"Hello, world",7'), cols, false)).toEqual([{ label: 'Hello, world', value: 7 }]);
    expect(rowsFromGrid(parseGrid('0\t1\n2\t3'), [{ key: 'x', type: 'number' }, { key: 'y', type: 'number' }], true)).toEqual([[0, 1], [2, 3]]);
    expect(coerce(' oui ', 'bool')).toBe(true);
  });

  it('JSON that does not parse says at which line', () => {
    expect(jsonError('{\n  "a": 1,\n  "b": }')).toMatchObject({ line: 3 });
    expect(jsonError('[1, 2]')).toBeNull();
  });
});

describe('the editor', () => {
  let host: HTMLElement;
  afterEach(() => { render(null, host); host.remove(); });
  const mount = (def: Partial<PropDef>, value: unknown) => {
    const got: unknown[] = [];
    host = document.createElement('div');
    document.body.append(host);
    act(() => { render(h(JsonEditor, { def, value, tokens: { accent: { type: 'color', value: '#2EC4B6' } } as never, onCommit: (v: unknown) => got.push(v) }), host); });
    return got;
  };

  it('edits a table: a cell typed, a row added, rows pasted', () => {
    const got = mount({ default: [] }, [{ label: 'A', value: 1 }]);
    const cell = host.querySelectorAll<HTMLInputElement>('tbody .json-cell')[1];
    act(() => { cell.value = '2,5'; cell.dispatchEvent(new Event('input', { bubbles: true })); });
    act(() => { cell.dispatchEvent(new Event('focusout', { bubbles: true })); });
    expect(got.at(-1)).toEqual([{ label: 'A', value: 2.5 }]);
    const add = [...host.querySelectorAll('button')].find((b) => /row|ligne/i.test(b.textContent ?? ''))!;
    act(() => { add.click(); });
    expect(got.at(-1)).toEqual([{ label: 'A', value: 1 }, { label: '', value: 0 }]);
    const paste = new Event('paste', { bubbles: true }) as Event & { clipboardData: unknown };
    paste.clipboardData = { getData: () => 'B\t2\nC\t3' };
    act(() => { host.querySelector('.json-table-box')!.dispatchEvent(paste); });
    expect(got.at(-1)).toEqual([{ label: 'A', value: 1 }, { label: 'B', value: 2 }, { label: 'C', value: 3 }]);
  });

  it('edits the fields of an object and the swatches of a list of colours', () => {
    const fields = mount({ default: {} }, { a: 'x', n: 2 });
    expect(host.querySelectorAll('.json-field')).toHaveLength(2);
    act(() => { (host.querySelector('.json-field button') as HTMLButtonElement).click(); });
    expect(fields.at(-1)).toEqual({ n: 2 });
    render(null, host); host.remove();
    const colors = mount({ default: [] }, ['#ff0000']);
    const palette = [...host.querySelectorAll('button')].find((b) => /palette/i.test(b.textContent ?? ''))!;
    act(() => { palette.click(); });
    expect(colors.at(-1)).toEqual(['@accent']);
  });

  it('keeps raw JSON one fold away, refusing at the line what does not parse', () => {
    const got = mount({ default: [] }, [1, 2]);
    const area = host.querySelector<HTMLTextAreaElement>('.json-raw textarea')!;
    act(() => { area.value = '[1,\n 2,'; area.dispatchEvent(new Event('input', { bubbles: true })); });
    expect(host.querySelector('.json-raw .err')?.textContent).toMatch(/2/);
    act(() => { area.dispatchEvent(new Event('focusout', { bubbles: true })); });
    expect(got).toEqual([]);
    act(() => { area.value = '[1, 2, 3]'; area.dispatchEvent(new Event('input', { bubbles: true })); });
    act(() => { area.dispatchEvent(new Event('focusout', { bubbles: true })); });
    expect(got.at(-1)).toEqual([1, 2, 3]);
  });
});
