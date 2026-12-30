// A video per row (plan P8): the document as one row of the versions' table makes it.
import { describe, expect, it } from 'vitest';
import { docForRow, fillFields, projectVariables, rowLabel, rowStandIns, versionRows, versionsSetting } from '../src/index.ts';

const doc: any = {
  version: 1, root: 'main', meta: { title: 'Film', variables: { prénom: { sample: 'Ada' }, ville: 'Paris' }, versions: { data: 'clients' } },
  tokens: {},
  assets: {
    clients: { type: 'json', src: 'assets/data/clients.json', name: 'Clients' },
    photo: { type: 'image', src: 'assets/placeholder.png', name: 'Photo', hash: 'abc' },
    voix: { type: 'audio', src: 'assets/voice.wav' },
    anna: { type: 'image', src: 'assets/people/anna-2024.jpg', name: 'Anna' },
  },
  compositions: { main: { name: 'Main', width: 640, height: 360, fps: 30, duration: 2, layers: {}, order: [] } },
};
const rows = [{ prénom: 'Ben', ville: 'Lyon', photo: 'Anna', voix: 'ben.wav', prix: 12.5 }, { prénom: 'Chloé', photo: 'people/chloe.jpg' }];

describe('a video per row', () => {
  it('reads the versions table and its rows', () => {
    expect(versionsSetting(doc)).toEqual({ data: 'clients' });
    expect(versionsSetting({ ...doc, meta: { title: 'x', versions: { data: 'nothing' } } })).toBeNull();
    expect(versionRows(doc, (id) => (id === 'clients' ? { format: 'tramme/table', columns: [], rows } : undefined))).toEqual(rows);
    expect(versionRows(doc, () => null)).toEqual([]);
  });

  it('makes each column a variable, its sample kept, and leaves the document as it was', () => {
    const v = docForRow(doc, rows[0]);
    expect(projectVariables(v)).toMatchObject({ prénom: { sample: 'Ada', value: 'Ben' }, ville: 'Lyon', prix: 12.5 });
    expect(fillFields('Bonjour {{prénom}} de {{ville}}, {{prix|0.00}} €', { variables: projectVariables(v) }).text).toBe('Bonjour Ben de Lyon, 12.50 €');
    expect(doc.meta.variables.prénom).toEqual({ sample: 'Ada' });
  });

  it('puts the row\'s file in the place of the stand-in named like its column', () => {
    expect(rowStandIns(doc, ['prénom', 'photo', 'voix'])).toEqual({ photo: 'photo', voix: 'voix' });
    const ben = docForRow(doc, rows[0]);
    // an asset named in the row: its file; a file name: a path in the project; the stand-in's hash dropped
    expect(ben.assets.photo).toEqual({ type: 'image', src: 'assets/people/anna-2024.jpg', name: 'Photo' });
    expect(ben.assets.voix.src).toBe('assets/ben.wav');
    expect(docForRow(doc, rows[1]).assets.photo.src).toBe('assets/people/chloe.jpg');
    expect(doc.assets.photo.src).toBe('assets/placeholder.png');
  });

  it('names a row by its first text', () => {
    expect(rowLabel(rows[1], 1)).toBe('Chloé');
    expect(rowLabel({ n: 3 }, 4)).toBe('5');
  });
});
