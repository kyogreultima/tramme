// The table of commands (plan K18.1): each named in both languages, no key given twice, listed for the help and the assistant.

import { describe, expect, it } from 'vitest';
import EN from '../src/i18n/en.json' with { type: 'json' };
import FR from '../src/i18n/fr.json' with { type: 'json' };
import { COMMANDS, commandList } from '../src/commands.ts';

const at = (tree: unknown, key: string) => key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], tree);

describe('the table of commands (plan K18.1)', () => {
  it('names each command in English and in French', () => {
    for (const c of COMMANDS) {
      expect(typeof at(EN, c.label), `${c.id} en`).toBe('string');
      expect(typeof at(FR, c.label), `${c.id} fr`).toBe('string');
    }
  });
  it('gives no key twice in one place, and no id twice', () => {
    // a key may be the picture's and, over the timeline, the timeline's (the blade's C, plan L17)
    const keys = COMMANDS.filter((c) => c.keys).map((c) => `${c.where ?? 'everywhere'}|${c.keys!.toLowerCase()}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(COMMANDS.map((c) => c.id)).size).toBe(COMMANDS.length);
  });
  it('lists the commands for the help and the assistant, with their keys', () => {
    const list = commandList((k) => k);
    expect(list).toHaveLength(COMMANDS.length);
    expect(list.find((x) => x.id === 'pasteInPlace')).toEqual({ id: 'pasteInPlace', name: 'timeline.pasteInPlace', keys: 'Ctrl+Shift+V', group: 'layer' });
  });
});
