// The command search's order (plan K18.2): found in either language, the last choices first when nothing is typed.

import { describe, expect, it } from 'vitest';
import { rankFound, type Found } from '../src/command-search.ts';
import { words } from '../src/shelf.ts';

const entry = (id: string, kind: Found['kind'], title: string, extra: string[] = []): Found => ({ id, kind, title, words: [...words(title), ...extra], run: () => {} });

const ALL: Found[] = [
  entry('preset:pop', 'preset', 'Pop'),
  entry('command:copy', 'command', 'common.copy'),
  entry('command:pasteInPlace', 'command', 'timeline.pasteInPlace'),
  entry('effect:fx.blur', 'effect', 'Blur', ['flou']),
  entry('layer:a', 'layer', 'Title'),
];

describe('the command search (plan K18.2)', () => {
  it('finds a command by its words in English and in French', () => {
    expect(rankFound(ALL, 'paste place', [])[0].id).toBe('command:pasteInPlace');
    expect(rankFound(ALL, 'coller', [])[0].id).toBe('command:pasteInPlace');
    expect(rankFound(ALL, 'copier', [])[0].id).toBe('command:copy');
  });
  it('finds the effects, presets and layers too', () => {
    expect(rankFound(ALL, 'flou', []).map((f) => f.id)).toEqual(['effect:fx.blur']);
    expect(rankFound(ALL, 'title', []).map((f) => f.id)).toContain('layer:a');
  });
  it('puts the last choices first when nothing is typed, then the commands', () => {
    const ids = rankFound(ALL, '', ['effect:fx.blur', 'gone:x']).map((f) => f.id);
    expect(ids[0]).toBe('effect:fx.blur');
    expect(ids.slice(1, 3)).toEqual(['command:copy', 'command:pasteInPlace']);
    expect(ids).not.toContain('gone:x');
  });
});
