// Tables brought into a project (plan P1): 21 files as spreadsheets write them, read to the values they hold. The
// lo-* files were written by LibreOffice itself (typed cells in French and American formats, saved as xlsx, ods
// and CSV in each encoding), distro-info-ubuntu.csv is a data file of this machine, the others reproduce byte for
// byte what Excel, Google Sheets, a bank and French open data write.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodeTable, guessDecimal, readDate, readNumber, readTableFile, sniffSeparator, splitDelimited, tableFile, tableOf } from '../src/tables.ts';
import { tableRows } from '@tramme/core';

const dir = new URL('./fixtures/tables/', import.meta.url);
const read = (name: string) => readTableFile(name, new Uint8Array(readFileSync(new URL(name, dir))));
const types = (t: ReturnType<typeof read>) => t.columns.map((c) => c.type + (c.unit ? ` ${c.unit}` : ''));

// the four rows LibreOffice wrote, as they read in every format
const FR = ['Région', 'Ventes', 'Part', 'Date', 'Objectif atteint', 'Prix', 'Note'];
const US = ['Region', 'Sales', 'Share', 'Date', 'Target met', 'Price', 'Note'];
const DATES = ['2024-03-01', '2024-03-15', '2024-12-31', '2025-01-07'];
const SHARES = [21.5, 8.7, 0, 69.8];
const NOTES = ['Siège, « historique »', 'Hausse "nette"', 'Ligne\nsur deux', null];
const col = (t: ReturnType<typeof read>, i: number) => t.rows.map((r) => r[t.columns[i].key]);

describe('tables written by a spreadsheet (plan P1)', () => {
  for (const [name, head, sales] of [
    ['lo-fr.xlsx', FR, [1234567.891, 98765.4, -4500.5, 0]], ['lo-fr.ods', FR, [1234567.891, 98765.4, -4500.5, 0]],
    ['lo-us.xlsx', US, [1234567.891, 98765.4, -4500.5, 0]], ['lo-us.ods', US, [1234567.891, 98765.4, -4500.5, 0]],
    ['lo-fr-1252.csv', FR, [1234567.89, 98765.4, -4500.5, 0]], ['lo-fr-utf8.csv', FR, [1234567.89, 98765.4, -4500.5, 0]],
    ['lo-fr-raw.csv', FR, [1234567.891, 98765.4, -4500.5, 0]], ['lo-fr-utf16.txt', FR, [1234567.89, 98765.4, -4500.5, 0]],
    ['lo-us.csv', US, [1234567.89, 98765.4, -4500.5, 0]], ['lo-us.tsv', US, [1234567.89, 98765.4, -4500.5, 0]],
  ] as [string, string[], number[]][]) {
    it(`${name}: every column at its type, every value as written`, () => {
      const t = read(name);
      expect(t.header).toBe(true);
      expect(t.columns.map((c) => c.key)).toEqual(head);
      expect(types(t)).toEqual(['string', 'number', 'number %', 'date', 'bool', expect.stringMatching(/^number( €| \$)?$/), 'string']);
      expect(col(t, 0)[1]).toBe('Provence-Alpes-Côte d’Azur');
      expect(col(t, 1)).toEqual(sales);
      expect(col(t, 2)).toEqual(SHARES);
      expect(col(t, 3)).toEqual(DATES);
      expect(col(t, 4)).toEqual([true, false, false, true]);
      expect(col(t, 5)).toEqual([19.9, 7.5, 1250, 0.99]);
      expect(col(t, 6)).toEqual(NOTES);
    });
  }

  it('reads the encodings and separators each file is written in', () => {
    expect(read('lo-fr-1252.csv')).toMatchObject({ encoding: 'windows-1252', sep: ';', decimal: ',' });
    expect(read('lo-fr-utf16.txt')).toMatchObject({ encoding: 'utf-16le', sep: '\t' });
    expect(read('lo-us.csv')).toMatchObject({ encoding: 'utf-8', sep: ',', decimal: '.' });
    expect(read('excel-utf8-bom.csv')).toMatchObject({ encoding: 'utf-8', sep: ';' });
  });

  it('reads dates from the 1904 system, and a sheet with gaps', () => {
    expect(col(read('lo-1904.xlsx'), 3)).toEqual(DATES);
    for (const name of ['lo-sparse.ods', 'lo-sparse.xlsx']) {
      const t = read(name);
      // the empty columns between are named by their place and stay empty; the empty row is left out
      expect(t.columns.filter((c) => !/^Column \d+$/.test(c.key)).map((c) => c.key)).toEqual(FR);
      expect(t.rows).toHaveLength(4);
      expect(t.rows.map((r) => r['Date'])).toEqual(DATES);
    }
  });

  it('an Excel CSV in French, with a quoted separator and an empty cell', () => {
    const t = read('excel-fr.csv');
    expect(t).toMatchObject({ encoding: 'windows-1252', sep: ';', decimal: ',' });
    expect(types(t)).toEqual(['string', 'number', 'number', 'number %', 'date', 'bool']);
    expect(t.rows.map((r) => r['Produit'])).toEqual(['Café moulu', 'Thé vert « bio »', 'Sucre; morceaux', 'Épices']);
    expect(t.rows.map((r) => r['Prix unitaire'])).toEqual([4.5, 12.9, 1.05, 23]);
    expect(t.rows.map((r) => r['Remise'])).toEqual([10, 0, 5.5, null]);
    expect(t.rows.map((r) => r['Livré le'])).toEqual(['2024-02-05', '2024-02-29', '2024-03-13', null]);
  });

  it('Google Sheets, a sep= line, a bank statement, French open data, numbers pasted with no header, a real data file', () => {
    const g = read('google-sheets.csv');
    expect(types(g)).toEqual(['string', 'number', 'number $', 'number %']);
    expect(g.rows.map((r) => r['Visitors'])).toEqual([12480, 9310, 15002]);
    expect(g.rows.map((r) => r['Revenue'])).toEqual([3542.1, 2210, 4105.75]);
    const s = read('excel-sep-line.csv');
    expect(s.columns.map((c) => c.key)).toEqual(['Pays', 'Population', 'Superficie (km²)']);
    expect(s.rows[0]).toEqual({ Pays: 'Bénin', Population: 13352864, 'Superficie (km²)': 114763 });
    const b = read('bank-statement.csv');
    expect(b.rows.map((r) => r['Débit'])).toEqual([null, -42.3, -65]);
    expect(b.rows.map((r) => r['Solde'])).toEqual([2340.15, 2297.85, 2232.85]);
    expect(b.rows.map((r) => r['Date opération'])).toEqual(['2024-01-02', '2024-01-03', '2024-01-05']);
    const o = read('open-data-fr.csv');
    expect(o.columns.map((c) => c.key)).toEqual(['Code', 'Commune', 'Population municipale', 'Densité (hab/km²)', 'Évolution annuelle (%)']);
    expect(o.rows.map((r) => r['Population municipale'])).toEqual([2133111, 873076, 522250]);
    expect(o.rows.map((r) => r['Densité (hab/km²)'])).toEqual([20238.6, 3625.1, 10849]);
    expect(o.rows.map((r) => r['Évolution annuelle (%)'])).toEqual([-0.8, 0.4, null]);
    const p = read('pasted-numbers.tsv');
    expect(p.header).toBe(false);
    expect(p.rows).toEqual([{ 'Column 1': 1, 'Column 2': 2.5, 'Column 3': -3 }, { 'Column 1': 4, 'Column 2': 5.25, 'Column 3': 6000 }]);
    const u = read('distro-info-ubuntu.csv');
    expect(u.columns.map((c) => c.key).slice(0, 4)).toEqual(['version', 'codename', 'series', 'created']);
    expect(u.columns.find((c) => c.key === 'release')?.type).toBe('date');
    expect(u.rows[0]).toMatchObject({ codename: 'Warty Warthog', series: 'warty', release: '2004-10-20' });
  });
});

describe('the pieces of the reader', () => {
  it('reads numbers as people write them, and leaves alone what is no number', () => {
    expect(readNumber('1 234,56', ',')).toEqual({ value: 1234.56 });
    expect(readNumber('1.234,56', ',')).toEqual({ value: 1234.56 });
    expect(readNumber('1,234.56', '.')).toEqual({ value: 1234.56 });
    expect(readNumber('(300)', '.')).toEqual({ value: -300 });
    expect(readNumber('−3,2 %', ',')).toEqual({ value: -3.2, unit: '%' });
    expect(readNumber('$1,250.00', '.')).toEqual({ value: 1250, unit: '$' });
    expect(readNumber('1500 FCFA', '.')).toEqual({ value: 1500, unit: 'FCFA' });
    for (const s of ['1,2 M€', 'Q1', '12-03', '1.2.3', '', '€']) expect(readNumber(s, ',')).toBeNull();
    // « 1,234 » is a thousand two hundred and thirty-four in a point table, one and a quarter in a comma one
    expect(readNumber('1,234', '.')).toEqual({ value: 1234 });
    expect(readNumber('1,234', ',')).toEqual({ value: 1.234 });
  });

  it('reads dates day first unless a cell could only be month first, and refuses dates that do not exist', () => {
    expect(readDate('29/02/2024')).toBe('2024-02-29');
    expect(readDate('29/02/2023')).toBeNull();
    expect(readDate('03/15/2024', false)).toBe('2024-03-15');
    expect(readDate('2024-03-01 14:30')).toBe('2024-03-01T14:30');
    expect(readDate('07.01.25')).toBe('2025-01-07');
    expect(tableOf([['d'], ['03/01/2024'], ['03/15/2024']]).rows).toEqual([{ d: '2024-03-01' }, { d: '2024-03-15' }]);
    expect(tableOf([['d'], ['03/01/2024'], ['15/03/2024']]).rows).toEqual([{ d: '2024-01-03' }, { d: '2024-03-15' }]);
  });

  it('decodes, splits and guesses as a spreadsheet would', () => {
    expect(decodeTable(new Uint8Array([0x43, 0x61, 0x66, 0xe9])).text).toBe('Café');
    expect(splitDelimited('a,"b\n""c"""\r\nd,e', ',')).toEqual([['a', 'b\n"c"'], ['d', 'e']]);
    expect(sniffSeparator('a;b;c\n1,5;2;3\n')).toBe(';');
    expect(sniffSeparator('sep=|\na|b')).toBe('|');
    expect(guessDecimal(['1,5', '2'], ',')).toBe(',');
    expect(guessDecimal(['1', '2'], ';')).toBe(',');
    expect(guessDecimal(['1', '2'], ',')).toBe('.');
  });

  it('a choice forced in the preview wins over what was guessed', () => {
    const grid = [['a', 'b'], ['1,5', 'x']];
    expect(tableOf(grid, { header: false }).rows[0]).toEqual({ 'Column 1': 'a', 'Column 2': 'b' });
    expect(tableOf(grid, { decimal: '.' }).columns[0].type).toBe('string');
    expect(tableOf(grid).rows[0]).toEqual({ a: 1.5, b: 'x' });
  });

  it('becomes one JSON file that the project reads as rows', () => {
    const t = read('excel-sep-line.csv');
    const file = tableFile(t, 'assets/data/excel-sep-line.csv');
    expect(file).toMatchObject({ format: 'tramme/table', source: 'assets/data/excel-sep-line.csv' });
    expect(tableRows(file)).toBe(file.rows);
    expect(tableRows([{ a: 1 }])).toEqual([{ a: 1 }]);
    expect(tableRows({ nothing: 1 })).toBeNull();
  });
});
