// @vitest-environment happy-dom
// The person's taste (plan R9): learnt from proposals kept and refused, given in a few lines, forgotten on demand.
import { beforeEach, describe, expect, it } from 'vitest';
import type { Op, TrammeDoc } from '@tramme/core';
import { eraseTaste, forbidWord, forget, learn, taste, tasteNotes, tasteOf } from '../src/taste.ts';

const doc = { assets: { inter: { type: 'font', family: 'Inter', src: 'inter.woff2' } } } as unknown as TrammeDoc;
const title = (font: string, color: string, kind: string, duration = 0.5): Op[] => [{ op: 'add', path: '/compositions/main/layers/t', value: {
  type: 'text', props: { text: 'Bonjour', font, color }, transform: { position: { $v: [0, 0], $mod: [{ type: 'motion', role: 'in', kind, duration }] } },
} }];

beforeEach(() => { localStorage.clear(); eraseTaste(); });

describe('the person\'s taste', () => {
  it('reads what a proposal brings', () => {
    expect(tasteOf(title('inter', '#FF3366', 'rise', 0.2), doc)).toEqual([
      { kind: 'font', value: 'Inter' }, { kind: 'colour', value: '#ff3366' }, { kind: 'motion', value: 'in:rise' }, { kind: 'pace', value: 'quick' },
    ]);
  });
  it('gives what leans one way in a few lines, for the person and the project', () => {
    learn('p1', title('inter', '#111111', 'rise'), doc, true);
    learn('p1', title('inter', '#111111', 'rise'), doc, true);
    learn('p1', title('inter', '#ff00ff', 'bounce'), doc, false);
    forbidWord('incroyable');
    forbidWord('révolutionnaire', 'p1');
    const notes = tasteNotes('p1');
    expect(notes[0]).toMatch(/^Taste/);
    expect(notes).toContain('The user usually keeps: typefaces Inter; colours #111111; motions in:rise; pace measured.');
    expect(notes.find((l) => l.startsWith('The user has refused'))).toBe('The user has refused: colours #ff00ff; motions in:bounce: avoid them unless asked.');
    expect(notes).toContain('Never write: "incroyable".');
    expect(notes).toContain('In this project, never write: "révolutionnaire".');
    // Inter was kept twice and refused once: kept
    expect(notes.join('\n')).not.toMatch(/refused: typefaces/);
    expect(tasteNotes('other').join('\n')).not.toMatch(/révolutionnaire/);
  });
  it('forgets one entry, one project, everything', () => {
    learn('p1', title('inter', '#111111', 'rise'), doc, false);
    forget('colour', '#111111');
    expect(taste.value.person.some((e) => e.value === '#111111')).toBe(false);
    expect(taste.value.projects.p1.some((e) => e.value === '#111111')).toBe(true);
    eraseTaste('p1');
    expect(taste.value.projects.p1).toBeUndefined();
    eraseTaste();
    expect(taste.value).toEqual({ person: [], projects: {} });
    expect(tasteNotes('p1')).toEqual([]);
  });
});
