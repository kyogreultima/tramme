import { describe, expect, it } from 'vitest';
import { fromLaterVersion } from '../src/doc-version.ts';
import { newProject, parseDocument } from '@tramme/project';

const doc = () => JSON.parse(JSON.stringify(newProject({ name: 'Later', width: 640, height: 360, fps: 30, duration: 4 }).doc));

describe('a document from a later version (plan E11)', () => {
  it('this version\'s documents and the former names are read in full', () => {
    expect(fromLaterVersion(doc())).toEqual([]);
    expect(fromLaterVersion({ ...doc(), schema: 'trame/1' })).toEqual([]);
  });
  it('a later schema says so', () => {
    expect(fromLaterVersion({ ...doc(), schema: 'tramme/2' })).toEqual(['/schema']);
    expect(fromLaterVersion({ ...doc(), schema: 'tramme/12' })).toEqual(['/schema']);
  });
  it('settings this version does not know are found where they are', () => {
    const d = doc();
    d.later = true;
    const comp = d.compositions[d.root];
    comp.depthOfField = 2;
    expect(fromLaterVersion(d).sort()).toEqual([`/compositions/${d.root}/depthOfField`, '/later']);
  });
  it('the server refuses to write one, saying why', () => {
    expect(() => parseDocument(JSON.stringify({ ...doc(), schema: 'tramme/2' }))).toThrow(/newer version of Tramme/);
  });
  it('a mistake is not a later version', () => {
    const d = doc();
    d.compositions[d.root].width = 'wide';
    expect(fromLaterVersion(d)).toEqual([]);
    expect(fromLaterVersion(null)).toEqual([]);
  });
});
