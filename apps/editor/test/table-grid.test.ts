// A table edited in the grid (plan P2): cells typed by their column, cells pasted at the cursor, rows inserted,
// removed and sorted, a column retyped without losing a value, numbers summed and averaged, every step undone.

import { describe, expect, it } from 'vitest';
import { addColumn, columnStats, columnsFromRows, GridHistory, insertRow, moveCursor, pasteAt, removeColumn, removeRows, renameColumn, retype, setCell, sortRows, typedCell, type GridTable } from '../src/table-grid.ts';

const base = (): GridTable => ({
  columns: [{ key: 'Ville', type: 'string' }, { key: 'Habitants', type: 'number' }, { key: 'Date', type: 'date' }],
  rows: [{ Ville: 'Parakou', Habitants: 255478, Date: '2024-03-01' }, { Ville: 'Cotonou', Habitants: 679012, Date: null }, { Ville: 'Abomey', Habitants: null, Date: '2023-12-31' }],
});

describe('the grid of a table (plan P2)', () => {
  it('types what is typed by its column, as people write it', () => {
    expect(typedCell('1 234,5', 'number')).toBe(1234.5);
    expect(typedCell('1,234.5', 'number')).toBe(1234.5);
    expect(typedCell('31/12/2024', 'date')).toBe('2024-12-31');
    expect(typedCell('oui', 'bool')).toBe(true);
    expect(typedCell('', 'number')).toBeNull();
    expect(typedCell('douze', 'number')).toBeNull();
    expect(setCell(base(), { row: 0, col: 1 }, '300 000').rows[0].Habitants).toBe(300000);
    // words in a number column: kept, the column turned to text, nothing lost
    const words = setCell(base(), { row: 0, col: 1 }, 'beaucoup');
    expect(words.columns[1]).toEqual({ key: 'Habitants', type: 'string' });
    expect(words.rows.map((r) => r.Habitants)).toEqual(['beaucoup', '679012', null]);
    // past the last row: a row added
    expect(setCell(base(), { row: 3, col: 0 }, 'Natitingou').rows[3]).toEqual({ Ville: 'Natitingou', Habitants: null, Date: null });
  });

  it('pastes cells at the cursor, adding the rows and columns they run past', () => {
    const t = pasteAt(base(), { row: 2, col: 1 }, [['104 937', '01/01/2025', 'nord'], ['80 000', '', 'sud']], (n) => `Column ${n}`);
    expect(t.columns.map((c) => c.key)).toEqual(['Ville', 'Habitants', 'Date', 'Column 4']);
    expect(t.rows[2]).toEqual({ Ville: 'Abomey', Habitants: 104937, Date: '2025-01-01', 'Column 4': 'nord' });
    expect(t.rows[3]).toMatchObject({ Habitants: 80000, Date: null, 'Column 4': 'sud' });
  });

  it('inserts, removes, renames and adds rows and columns', () => {
    expect(insertRow(base(), 1).rows[1]).toEqual({ Ville: null, Habitants: null, Date: null });
    expect(removeRows(base(), 0, 1).rows.map((r) => r.Ville)).toEqual(['Abomey']);
    const renamed = renameColumn(base(), 1, 'Population');
    expect(renamed.rows[0]).toEqual({ Ville: 'Parakou', Population: 255478, Date: '2024-03-01' });
    expect(renameColumn(base(), 1, 'Ville')).toEqual(base());
    expect(addColumn(base(), 'Ville').columns.at(-1)).toEqual({ key: 'Ville 2', type: 'string' });
    expect(removeColumn(base(), 2).rows[0]).toEqual({ Ville: 'Parakou', Habitants: 255478 });
  });

  it('sorts numbers by value, text as the language orders it, empty cells last', () => {
    expect(sortRows(base(), 1).rows.map((r) => r.Ville)).toEqual(['Parakou', 'Cotonou', 'Abomey']);
    expect(sortRows(base(), 1, true).rows.map((r) => r.Ville)).toEqual(['Cotonou', 'Parakou', 'Abomey']);
    expect(sortRows(base(), 0, false, 'fr').rows.map((r) => r.Ville)).toEqual(['Abomey', 'Cotonou', 'Parakou']);
    expect(sortRows(base(), 2).rows.map((r) => r.Ville)).toEqual(['Abomey', 'Parakou', 'Cotonou']);
    const accents: GridTable = { columns: [{ key: 'n', type: 'string' }], rows: [{ n: 'Zou' }, { n: 'Élan' }, { n: 'alpha' }] };
    expect(sortRows(accents, 0, false, 'fr').rows.map((r) => r.n)).toEqual(['alpha', 'Élan', 'Zou']);
  });

  it('retypes a column only when no value would be lost', () => {
    const asText = retype(base(), 1, 'string');
    expect(asText.rows[0].Habitants).toBe('255478');
    expect(retype(asText, 1, 'number').rows[0].Habitants).toBe(255478);
    const mixed = { ...asText, rows: asText.rows.map((r, i) => (i === 1 ? { ...r, Habitants: 'beaucoup' } : r)) };
    expect(retype(mixed, 1, 'number')).toBe(mixed);
  });

  it('sums and averages the numbers of a column, empty cells counted out', () => {
    expect(columnStats(base(), 1)).toEqual({ count: 2, sum: 934490, mean: 467245 });
    expect(columnStats(base(), 0)).toBeNull();
    expect(columnStats({ columns: [{ key: 'x', type: 'number' }], rows: [{ x: 0.1 }, { x: 0.2 }] }, 0)?.sum).toBe(0.3);
  });

  it('moves the cursor with the arrows, Tab across rows and Enter down', () => {
    expect(moveCursor({ row: 0, col: 2 }, 'Tab', false, 3, 3)).toEqual({ row: 1, col: 0 });
    expect(moveCursor({ row: 1, col: 0 }, 'Tab', true, 3, 3)).toEqual({ row: 0, col: 2 });
    expect(moveCursor({ row: 2, col: 1 }, 'ArrowDown', false, 3, 3)).toEqual({ row: 2, col: 1 });
    expect(moveCursor({ row: 1, col: 1 }, 'Enter', true, 3, 3)).toEqual({ row: 0, col: 1 });
    expect(moveCursor({ row: 1, col: 1 }, 'End', false, 3, 3)).toEqual({ row: 1, col: 2 });
  });

  it('undoes and redoes each step', () => {
    const h = new GridHistory(base());
    const a = h.push(setCell(h.now, { row: 0, col: 0 }, 'Ouidah'));
    h.push(removeRows(a, 2));
    expect(h.undo()).toBe(a);
    expect(h.undo().rows[0].Ville).toBe('Parakou');
    expect(h.canUndo).toBe(false);
    expect(h.redo()).toBe(a);
    expect(h.canRedo).toBe(true);
  });

  it('types the columns of a list of rows given without them', () => {
    expect(columnsFromRows([{ a: 1, b: 'x', c: '2024-01-01', d: true }, { a: 2 }])).toEqual([
      { key: 'a', type: 'number' }, { key: 'b', type: 'string' }, { key: 'c', type: 'date' }, { key: 'd', type: 'bool' },
    ]);
    expect(columnsFromRows([{ a: 1 }], [{ key: 'a', type: 'string' }])).toEqual([{ key: 'a', type: 'string' }]);
  });
});
