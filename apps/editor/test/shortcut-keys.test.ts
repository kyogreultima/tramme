// The keys set by the user (plan L18): written one way, met as a keyboard types them, a profile and the user's
// changes over the table's, the conflicts, a moved key run as its command and the key it left held back.

import { describe, expect, it } from 'vitest';
import { COMMANDS } from '../src/commands.ts';
import { effectiveKeys, keyConflicts, keysOfEvent, normalKeys, PROFILE_KEYS, readShortcutsFile, remapped, SHORTCUT_PROFILES, shortcutsFile } from '../src/shortcut-keys.ts';

const ev = (key: string, code: string, mods: { ctrl?: boolean; shift?: boolean; alt?: boolean; meta?: boolean } = {}) =>
  ({ key, code, ctrlKey: !!mods.ctrl, metaKey: !!mods.meta, altKey: !!mods.alt, shiftKey: !!mods.shift });

describe('the keys set by the user (plan L18)', () => {
  it('writes a key one way', () => {
    expect(normalKeys('shift+ctrl+k')).toBe('Ctrl+Shift+K');
    expect(normalKeys('Cmd+Option+V')).toBe('Ctrl+Alt+V');
    expect(normalKeys('Ctrl++')).toBe('Ctrl++');
    expect(normalKeys('Maj+i')).toBe('Shift+I');
    expect(normalKeys('Backspace')).toBe('Delete');
  });
  it('meets a key as the keyboard types it, by its place too', () => {
    expect(keysOfEvent(ev('k', 'KeyK', { ctrl: true, shift: true }))).toContain('Ctrl+Shift+K');
    // AZERTY: the key in Q's place types « a »; both are met
    expect(keysOfEvent(ev('a', 'KeyQ'))).toEqual(expect.arrayContaining(['Q', 'A']));
    expect(keysOfEvent(ev('}', 'BracketRight', { ctrl: true, shift: true }))).toContain('Ctrl+Shift+]');
    expect(keysOfEvent(ev(' ', 'Space'))).toContain('Space');
    expect(keysOfEvent(ev('Backspace', 'Backspace'))).toContain('Delete');
    expect(keysOfEvent(ev('+', 'Equal', { ctrl: true, shift: true }))).toContain('Ctrl++');
    expect(keysOfEvent(ev('k', 'KeyK', { meta: true }))).toContain('Ctrl+K');
  });
  it('reads the table, then the profile, then the user', () => {
    const base = effectiveKeys({ profile: 'tramme', keys: {} });
    expect(base.split).toBe('Ctrl+B');
    const pr = effectiveKeys({ profile: 'premiere', keys: {} });
    expect([pr.split, pr.search]).toEqual(['Ctrl+K', 'Ctrl+Shift+F']);
    const mine = effectiveKeys({ profile: 'premiere', keys: { split: 'X', marker: '' } });
    expect([mine.split, mine.marker]).toEqual(['X', undefined]);
  });
  it('no profile gives a key twice in one place', () => {
    for (const p of SHORTCUT_PROFILES) expect([...keyConflicts(effectiveKeys({ profile: p, keys: {} }))], p).toEqual([]);
    for (const p of SHORTCUT_PROFILES) for (const id of Object.keys(PROFILE_KEYS[p])) expect(COMMANDS.some((c) => c.id === id), `${p}.${id}`).toBe(true);
  });
  it('tells the keys given twice', () => {
    const k = effectiveKeys({ profile: 'tramme', keys: { marker: 'Ctrl+B' } });
    expect([...keyConflicts(k).values()]).toEqual([['split', 'marker']]);
    // the blade's C over the timeline is not the camera's C
    expect(keyConflicts(effectiveKeys({ profile: 'tramme', keys: {} })).size).toBe(0);
  });
  it('runs a moved key as its command, holds back the key it left, lets the others go', () => {
    const s = { profile: 'tramme' as const, keys: { split: 'Ctrl+E' } };
    expect(remapped(ev('e', 'KeyE', { ctrl: true }), s, false)).toEqual({ run: 'split' });
    expect(remapped(ev('b', 'KeyB', { ctrl: true }), s, false)).toBe('hold');
    expect(remapped(ev('m', 'KeyM'), s, false)).toBeNull();
    // the table's keys: nothing to do here
    expect(remapped(ev('b', 'KeyB', { ctrl: true }), { profile: 'tramme', keys: {} }, false)).toBeNull();
    // a key moved onto another command's: it is the moved one's now
    expect(remapped(ev('m', 'KeyM'), { profile: 'tramme', keys: { split: 'M' } }, false)).toEqual({ run: 'split' });
    // the blade moved: only over the timeline
    const b = { profile: 'tramme' as const, keys: { blade: 'B' } };
    expect(remapped(ev('b', 'KeyB'), b, true)).toEqual({ run: 'blade' });
    expect(remapped(ev('b', 'KeyB'), b, false)).toBeNull();
  });
  it('keeps the keys in a file and reads them back', () => {
    const s = { profile: 'aftereffects' as const, keys: { split: 'ctrl+e', marker: '' } };
    expect(readShortcutsFile(shortcutsFile(s))).toEqual({ profile: 'aftereffects', keys: { split: 'Ctrl+E', marker: '' } });
    expect(readShortcutsFile('{"kind":"other"}')).toBeNull();
    expect(readShortcutsFile('not json')).toBeNull();
    expect(readShortcutsFile(JSON.stringify({ kind: 'tramme-shortcuts', keys: { nope: 'X', split: 5 } }))).toEqual({ profile: 'tramme', keys: {} });
  });
});
