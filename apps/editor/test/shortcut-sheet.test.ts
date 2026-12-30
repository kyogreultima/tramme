// @vitest-environment happy-dom
// The shortcut sheet (plan S9.1): built on the command table with the person's keys, grouped in the table's order,
// searched by a command's name or its key, without accents or capitals; a command with no key left out.

import { describe, expect, it } from 'vitest';
import { COMMANDS } from '../src/commands.ts';
import { effectiveKeys } from '../src/shortcut-keys.ts';

const { sheetGroups } = await import('../src/ui/ShortcutSheet.tsx');
const name = (k: string) => ({ 'commands.undo': 'Annuler', 'panel.group': 'Grouper' } as Record<string, string>)[k] ?? k;

describe('the shortcut sheet', () => {
  it('lists every command with a key, once, in the groups of the table', () => {
    const keys = effectiveKeys({ profile: 'tramme', keys: {} });
    const listed = sheetGroups('', keys, name).flatMap(([, rows]) => rows.map((r) => r.id));
    expect(listed.sort()).toEqual(COMMANDS.filter((c) => c.keys).map((c) => c.id).sort());
    expect(sheetGroups('', keys, name).map(([g]) => g)).toEqual(['layer', 'arrange', 'edit', 'view', 'tool', 'timeline']);
  });

  it("shows the person's own keys and finds by name or key", () => {
    const keys = effectiveKeys({ profile: 'premiere', keys: { undo: 'Alt+U', precompose: 'Ctrl+P' } });
    const all = sheetGroups('', keys, name).flatMap(([, r]) => r);
    expect(all.find((r) => r.id === 'split')?.keys).toBe('Ctrl+K');
    expect(all.find((r) => r.id === 'precompose')?.keys).toBe('Ctrl+P');
    expect(sheetGroups('ANNULER', keys, name).flatMap(([, r]) => r.map((x) => x.id))).toEqual(['undo']);
    expect(sheetGroups('alt+u', keys, name).flatMap(([, r]) => r.map((x) => x.id))).toEqual(['undo']);
    expect(sheetGroups('nothing like it', keys, name)).toEqual([]);
  });
});
