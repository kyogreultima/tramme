import { describe, expect, it } from 'vitest';
import type { Manifest } from '@tramme/project';
import { ALL, filterProjects, foldersOf, NONE, sizeText, sortProjects, tagsOf } from '../src/project-order.ts';

const p = (id: string, over: Partial<Manifest> = {}): Manifest => ({
  format: 'tramme-project', formatVersion: 1, id, name: id, created: '2026-01-01T00:00:00Z', modified: '2026-01-01T00:00:00Z',
  width: 1920, height: 1080, fps: 30, duration: 10, ...over,
} as Manifest);

const list = [
  p('Banane', { modified: '2026-03-01T00:00:00Z', duration: 30, width: 1080, height: 1920, folder: 'Clients', tags: ['promo'] }),
  p('avion', { modified: '2026-05-01T00:00:00Z', duration: 6, width: 1080, height: 1080, tags: ['Promo', '2027'] }),
  p('Cerise', { modified: '2026-04-01T00:00:00Z', duration: 12, favorite: true, folder: 'Clients' }),
  p('dossier 10', { modified: '2026-02-01T00:00:00Z', duration: 12, folder: 'Perso' }),
  p('dossier 9', { modified: '2026-01-01T00:00:00Z', duration: 12, width: 3840, height: 2160 }),
];
const names = (l: Manifest[]) => l.map((m) => m.name);

describe('the order of the home screen (plan S3.2)', () => {
  it('puts the favourites first, then the latest change', () => {
    expect(names(sortProjects(list, 'date'))).toEqual(['Cerise', 'avion', 'Banane', 'dossier 10', 'dossier 9']);
  });
  it('orders by name whatever the case, numbers as numbers', () => {
    expect(names(sortProjects(list, 'name'))).toEqual(['Cerise', 'avion', 'Banane', 'dossier 9', 'dossier 10']);
  });
  it('orders by length, the longest first, then by name', () => {
    expect(names(sortProjects(list, 'length'))).toEqual(['Cerise', 'Banane', 'dossier 9', 'dossier 10', 'avion']);
  });
  it('orders by format: upright, square, then wide, the bigger first', () => {
    expect(names(sortProjects(list, 'format'))).toEqual(['Cerise', 'Banane', 'avion', 'dossier 9', 'dossier 10']);
  });
  it('leaves the list it was given as it was', () => {
    const before = names(list);
    sortProjects(list, 'name');
    expect(names(list)).toEqual(before);
  });
});

describe('the filters of the home screen', () => {
  it('keeps one folder, those in none, or all', () => {
    expect(names(filterProjects(list, { folder: 'Clients' }))).toEqual(['Banane', 'Cerise']);
    expect(names(filterProjects(list, { folder: NONE }))).toEqual(['avion', 'dossier 9']);
    expect(filterProjects(list, { folder: ALL })).toHaveLength(5);
  });
  it('keeps one tag whatever its case, and finds words in names and tags', () => {
    expect(names(filterProjects(list, { tag: 'PROMO' }))).toEqual(['Banane', 'avion']);
    expect(names(filterProjects(list, { query: '2027' }))).toEqual(['avion']);
    expect(names(filterProjects(list, { query: 'doss', folder: 'Perso' }))).toEqual(['dossier 10']);
  });
  it('lists the folders by name and the tags the most used first, once each', () => {
    expect(foldersOf(list)).toEqual(['Clients', 'Perso']);
    expect(tagsOf(list)).toEqual(['promo', '2027']);
  });
});

describe('the size of a project', () => {
  it('reads as people read it', () => {
    expect(sizeText(512)).toBe('512 B');
    expect(sizeText(2_400_000)).toBe('2.4 MB');
    expect(sizeText(45_000_000)).toBe('45 MB');
    expect(sizeText(2_400_000, 'fr')).toBe('2,4 MB');
  });
});
