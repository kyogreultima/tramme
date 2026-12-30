// A table brought in from a paste or a link (plan P1): cells copied from a spreadsheet are told from words, and a
// sheet published from Google Sheets is read as its CSV.

import { describe, expect, it } from 'vitest';
import { looksLikeCells, sheetLink } from '../src/table-import.ts';

describe('a table pasted or linked', () => {
  it('tells cells copied from a spreadsheet from words', () => {
    expect(looksLikeCells('Ville\tHabitants\nCotonou\t679012\nParakou\t255478\n')).toBe(true);
    expect(looksLikeCells('a\tb')).toBe(false);
    expect(looksLikeCells('Bonjour,\nà demain')).toBe(false);
    expect(looksLikeCells('one line\twith a tab\nand a line without\nand another')).toBe(false);
  });

  it('reads a sheet published on the web as CSV, and any other link as it is', () => {
    expect(sheetLink('https://docs.google.com/spreadsheets/d/e/2PACX-abc/pubhtml')).toBe('https://docs.google.com/spreadsheets/d/e/2PACX-abc/pub?output=csv');
    expect(sheetLink('https://docs.google.com/spreadsheets/d/e/2PACX-abc/pub?gid=3&single=true&output=xlsx')).toBe('https://docs.google.com/spreadsheets/d/e/2PACX-abc/pub?gid=3&single=true&output=xlsx');
    expect(sheetLink('https://docs.google.com/spreadsheets/d/e/2PACX-abc/pub?output=html')).toBe('https://docs.google.com/spreadsheets/d/e/2PACX-abc/pub?output=csv');
    expect(sheetLink(' https://example.org/data/ventes.csv ')).toBe('https://example.org/data/ventes.csv');
    expect(() => sheetLink('ventes.csv')).toThrow();
  });
});
