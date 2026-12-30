// Several files from one export (plan D14): cut by markers, scenes, compositions or languages, named
// from a pattern in English or French words, every name one Windows takes, no two the same.
import { describe, expect, it } from 'vitest';
import { newProject } from '@tramme/project';
import { batchItems, fileNames, safeFileName } from '../src/export-batch.ts';

const film = () => {
  const { doc } = newProject({ name: 'Promo', width: 1920, height: 1080, fps: 30, duration: 12 });
  const c = doc.compositions[doc.root];
  c.name = 'Promo';
  c.markers = [{ id: 'm1', t: 4, label: 'Offer' }, { id: 'm2', t: 8 }, { id: 'in', t: 1, kind: 'in' }];
  return doc;
};

describe('an export in several files', () => {
  it('cuts by markers, the export marks aside', () => {
    const doc = film();
    expect(batchItems(doc, doc.root, 'markers').map((x) => [x.label, x.range])).toEqual([['start', [0, 4]], ['Offer', [4, 8]], ['8.00s', [8, 12]]]);
  });

  it('cuts by scenes, by compositions, and by languages (the versions localize made)', () => {
    const doc = film(), c = doc.compositions[doc.root];
    c.markers = [{ id: 's1', t: 0, kind: 'scene', label: '01 · Hook' }, { id: 's2', t: 5, kind: 'scene', label: 'Product' }];
    expect(batchItems(doc, doc.root, 'scenes').map((x) => [x.label, x.range])).toEqual([['Hook', [0, 5]], ['Product', [5, 12]]]);
    doc.compositions[`${doc.root}-es`] = { ...structuredClone(c), name: 'Promo · Español' };
    doc.compositions[`${doc.root}-fr`] = { ...structuredClone(c), name: 'Promo · fr' };
    expect(batchItems(doc, doc.root, 'languages').map((x) => [x.compId, x.language])).toEqual([[doc.root, undefined], [`${doc.root}-es`, 'Español'], [`${doc.root}-fr`, 'fr']]);
    expect(batchItems(doc, doc.root, 'comps')).toHaveLength(3);
    expect(batchItems(film(), film().root, 'languages')).toEqual([]);
  });

  it('names the files from a pattern, English or French words, an empty word taking its dash', () => {
    const vars = (language?: string) => ({ vars: { project: 'Promo', composition: 'Main', format: 'mp4', size: '1920x1080', language, date: '2026-12-24' } });
    expect(fileNames('{projet}-{composition}-{format}-{taille}-{langue}-{date}-{n}', [vars('es'), vars()])).toEqual(['Promo-Main-mp4-1920x1080-es-2026-12-24-01', 'Promo-Main-mp4-1920x1080-2026-12-24-02']);
    expect(fileNames('{project}', [vars(), vars(), vars()])).toEqual(['Promo', 'Promo-2', 'Promo-3']);
  });

  it('makes every name one Windows takes', () => {
    expect(safeFileName('Q4: "best" <offer>/now?*')).toBe('Q4- best offer-now');
    expect(safeFileName('CON')).toBe('_CON');
    expect(safeFileName('aux.mp4')).toBe('_aux.mp4');
    expect(safeFileName('  name.  ')).toBe('name');
    expect(safeFileName('???')).toBe('export');
    expect(safeFileName('x'.repeat(300))).toHaveLength(150);
  });

  it('makes a file per row of the versions table, named with its columns (plan P8.3)', () => {
    const doc = film();
    const rows = [{ Prénom: 'Ben', produit: 'Vélo' }, { Prénom: 'Chloé', produit: 'Vélo' }];
    // without a versions table, no file per row
    expect(batchItems(doc, doc.root, 'rows', rows)).toEqual([]);
    doc.assets.clients = { type: 'json', src: 'assets/data/clients.json' };
    (doc.meta as any).versions = { data: 'clients' };
    const items = batchItems(doc, doc.root, 'rows', rows);
    expect(items.map((x) => [x.label, x.row, x.compId])).toEqual([['Ben', 0, doc.root], ['Chloé', 1, doc.root]]);
    // the row's columns as words of the pattern, whatever their case
    expect(fileNames('{project}-{prénom}-{PRODUIT}', items.map((x) => ({ vars: { ...x.values, project: 'Promo' } })))).toEqual(['Promo-Ben-Vélo', 'Promo-Chloé-Vélo']);
  });
});
