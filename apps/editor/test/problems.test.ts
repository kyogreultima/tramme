// The problems panel's reading (plan R2.1): the checks' warnings in words, the same key from one reading to the next,
// and "Ignore here" kept with the project.
import { describe, expect, it } from 'vitest';
import { applyOps, type QualityIssue, type TrammeDoc } from '@tramme/core';
import { exportList, ignoredOf, ignoreOps, problemKey, problemsOf, showAllOps } from '../src/problems.ts';

const doc = (): TrammeDoc => ({ schema: 1, meta: { title: 'x' }, tokens: {}, assets: {}, compositions: { main: { width: 1280, height: 720, fps: 30, duration: 4, layers: {}, order: [] } }, root: 'main' } as unknown as TrammeDoc);
const issue = (x: Partial<QualityIssue>): QualityIssue => ({ check: 'text-size', severity: 'warning', message: 'm', ...x });

describe('the problems of the film', () => {
  it('keeps the warnings, in words, by their moment', () => {
    const list = problemsOf([
      issue({ check: 'safe-zone', t: 2, layers: ['b'], say: { text: '"{name}" goes past the safe zone at {t} s', params: { name: 'Titre', t: '2.00' } } }),
      issue({ check: 'text-size', t: 0.5, layers: ['a'], say: { text: '"{name}" is about {px} px high: too small to read on a phone (at least {min} px)', params: { name: 'Sous-titre', px: 12, min: 30 } } }),
      issue({ check: 'stillness', severity: 'info', t: 1 }),
    ]);
    expect(list.map((p) => p.check)).toEqual(['text-size', 'safe-zone']);
    expect(list[0].text).toBe('"Sous-titre" is about 12 px high: too small to read on a phone (at least 30 px)');
    expect(list[1].layers).toEqual(['b']);
  });

  it('gives a problem the same key wherever and whenever it shows', () => {
    const a = issue({ check: 'safe-zone', t: 2, layers: ['b', 'a'], say: { text: 'x {t}', params: { t: '2.00' } } });
    const b = issue({ check: 'safe-zone', t: 3.5, layers: ['a', 'b'], say: { text: 'x {t}', params: { t: '3.50' } } });
    expect(problemKey(a)).toBe(problemKey(b));
    expect(problemsOf([a, b])).toHaveLength(1);
  });

  it('keeps an ignored problem quiet with the project, and shows it again', () => {
    const p = issue({ check: 'text-contrast', layers: ['t'], say: { text: 'low' } }), key = problemKey(p);
    let d = doc();
    const ops = ignoreOps(d, key);
    expect(ops).toEqual([{ op: 'add', path: '/meta/ignoredProblems', value: [key] }]);
    d = applyOps(d, ops).doc;
    expect(ignoredOf(d)).toEqual([key]);
    expect(ignoreOps(d, key)).toEqual([]);
    expect(problemsOf([p], ignoredOf(d))).toEqual([]);
    d = applyOps(d, ignoreOps(d, 'other')).doc;
    expect(ignoredOf(d)).toEqual([key, 'other']);
    d = applyOps(d, showAllOps(d)).doc;
    expect(ignoredOf(d)).toEqual([]);
    expect(showAllOps(d)).toEqual([]);
  });

  it('gives the export one list: the problems, then its own points each once (plan R2.3)', () => {
    const found = problemsOf([issue({ check: 'safe-zone', t: 1, layers: ['a'], say: { text: 'past {t}', params: { t: '1.00' } } })]);
    const list = exportList(found, [{ text: 'past 1.00', t: 1, layers: ['a'] }, { text: 'The file x.mp4 is missing from the project' }, { text: 'The film ends on a frozen picture from 4.00 s', t: 4 }], []);
    expect(list.map((p) => p.check)).toEqual(['safe-zone', 'export', 'export']);
    // an export point ignored here stays quiet
    expect(exportList(found, [{ text: 'The file x.mp4 is missing from the project' }], [list[1].key])).toHaveLength(1);
  });
});
