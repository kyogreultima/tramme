// "How do I…" (plan S9.2): sixty questions or more, each answered in both languages, each leading to a command of the
// table, a button, a section of the settings or the sheet; an answer naming a key only where its command has one; a
// question found by words of either language, without accents or capitals.

import { describe, expect, it } from 'vitest';
import { flatten } from '../src/i18n/index.ts';
import EN from '../src/i18n/en.json' with { type: 'json' };
import FR from '../src/i18n/fr.json' with { type: 'json' };
import { COMMANDS, commandById } from '../src/commands.ts';
import { findHowTo, HOW_TO, OTHER_KEYS, PROBLEMS } from '../src/howto.ts';

const en = flatten(EN), fr = flatten(FR);
const both = (key: string) => [en[key] ?? key, fr[key] ?? key];
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort();

describe('how do I', () => {
  it('has sixty questions or more, each answered in both languages', () => {
    expect(HOW_TO.length).toBeGreaterThanOrEqual(60);
    expect(new Set(HOW_TO.map((h) => h.id)).size).toBe(HOW_TO.length);
    // the dialog's own words share the block: no question takes one of their keys
    for (const own of ['ask', 'title', 'showMe', 'cannotNow', 'noKey']) expect(HOW_TO.flatMap((h) => [h.q, h.a])).not.toContain(`howto.${own}`);
    for (const h of HOW_TO) for (const key of [h.q, h.a]) {
      expect(en[key], key).toBeTruthy();
      expect(fr[key], key).toBeTruthy();
      expect(fr[key], key).not.toBe(en[key]);
    }
  });

  it('leads each answer to a command that exists, naming a key only where the command has one', () => {
    for (const h of HOW_TO) {
      const words = placeholders(en[h.a]);
      for (const w of words) expect(['name', 'key', ...Object.keys(OTHER_KEYS)], `${h.id}: {${w}}`).toContain(w);
      const cmd = h.go && 'command' in h.go ? commandById(h.go.command) : undefined;
      if (h.go && 'command' in h.go) expect(cmd, h.id).toBeTruthy();
      if (words.includes('name')) expect(cmd, `${h.id} names a command`).toBeTruthy();
      if (words.includes('key')) expect(cmd?.keys, `${h.id} names a key its command lacks`).toBeTruthy();
    }
    for (const cmd of Object.values(OTHER_KEYS)) expect(COMMANDS.find((c) => c.id === cmd)?.keys, cmd).toBeTruthy();
  });

  it('finds a question by words of either language, the question before the answer', () => {
    expect(findHowTo('UNDO', both)[0].id).toBe('undo');
    expect(findHowTo('annuler modification', both)[0].id).toBe('undo');
    expect(findHowTo('gif', both)[0].id).toBe('gif');
    expect(findHowTo('corbeille', both).map((h) => h.id)).toContain('trash');
    expect(findHowTo('vidéo son ensemble', both)[0].id).toBe('link');
    expect(findHowTo('video son ensemble', both)[0].id).toBe('link');
    const keys = findHowTo('raccourci', both).map((h) => h.id);
    expect(keys[0]).toBe('shortcuts');
    expect(keys.slice(0, 4)).toContain('sheet');
    expect(findHowTo('nothing of the sort xyz', both)).toEqual([]);
    expect(findHowTo('', both).length).toBe(HOW_TO.length);
  });

  it('lists the common problems, each with its cause and what to do in both languages, found by their words', () => {
    expect(PROBLEMS.length).toBeGreaterThanOrEqual(10);
    for (const h of PROBLEMS) for (const key of [h.q, h.cause!, h.a]) {
      expect(en[key], key).toBeTruthy();
      expect(fr[key], key).toBeTruthy();
    }
    for (const h of PROBLEMS) if (h.go && 'command' in h.go) expect(commandById(h.go.command), h.id).toBeTruthy();
    expect(findHowTo('webm', both, PROBLEMS)[0].id).toBe('webm');
    expect(findHowTo('police', both, PROBLEMS)[0].id).toBe('font');
    expect(findHowTo('saccade', both, PROBLEMS)[0].id).toBe('stutter');
    // a word of the cause finds it too
    expect(findHowTo('ProRes', both, PROBLEMS)[0].id).toBe('videoBlack');
  });
});
