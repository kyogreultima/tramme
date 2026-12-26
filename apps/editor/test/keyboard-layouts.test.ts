// Every key replayed with the events of a QWERTY, AZERTY, QWERTZ and BÉPO keyboard (plan K20): a key typed as the
// person's keyboard types it reaches the same command everywhere.

import { describe, expect, it } from 'vitest';
import { commandFor, markerJump } from '../src/ui/timeline/shortcuts.ts';
import { viewKey } from '../src/view-zoom.ts';
import { DRAW_TOOLS, toolForKey } from '../src/draw-tools.ts';
import { digitOf, keyLabel } from '../src/keyboard.ts';

type Layout = Record<string, [string, string]>;

/** a keyboard from its rows: each row's codes, what they type, and what they type with Shift */
function layout(rows: [string[], string, string][]): Layout {
  const out: Layout = {};
  for (const [codes, plain, shifted] of rows) codes.forEach((code, i) => { out[code] = [[...plain][i], [...shifted][i]]; });
  return out;
}
const DIGITS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0'];
const ROW1 = ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP', 'BracketLeft', 'BracketRight'];
const ROW2 = ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon'];
const ROW3 = ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', 'Comma', 'Period', 'Slash'];

const LAYOUTS: Record<string, Layout> = {
  QWERTY: layout([[DIGITS, '1234567890', '!@#$%^&*()'], [ROW1, 'qwertyuiop[]', 'QWERTYUIOP{}'], [ROW2, 'asdfghjkl;', 'ASDFGHJKL:'], [ROW3, 'zxcvbnm,./', 'ZXCVBNM<>?']]),
  AZERTY: layout([[DIGITS, '&é"\'(-è_çà', '1234567890'], [ROW1, 'azertyuiop^$', 'AZERTYUIOP¨£'], [ROW2, 'qsdfghjklm', 'QSDFGHJKLM'], [ROW3, 'wxcvbn,;:!', 'WXCVBN?./§']]),
  QWERTZ: layout([[DIGITS, '1234567890', '!"§$%&/()='], [ROW1, 'qwertzuiopü+', 'QWERTZUIOPÜ*'], [ROW2, 'asdfghjklö', 'ASDFGHJKLÖ'], [ROW3, 'yxcvbnm,.-', 'YXCVBNM;:_']]),
  BÉPO: layout([[DIGITS, '"«»()@+-/*', '1234567890'], [ROW1, 'bépoèˆvdljzw', 'BÉPOÈ!VDLJZW'], [ROW2, 'auie,ctsrn', 'AUIE;CTSRN'], [ROW3, 'àyx.kqghf\'', 'ÀYX:KQGHF?']]),
};

interface Ev { key: string; code: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }
const at = (code: string, shift: boolean, kb: Layout, mods: Partial<Ev> = {}): Ev => ({ key: kb[code]?.[shift ? 1 : 0] ?? code, code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: shift, ...mods });
/** the event of a character typed as this keyboard types it (with Shift where it needs it) */
function typed(ch: string, kb: Layout, mods: Partial<Ev> = {}): Ev {
  for (const [code, [plain, shifted]] of Object.entries(kb)) {
    if (plain === ch) return at(code, !!mods.shiftKey, kb, mods);
    if (shifted === ch) return at(code, true, kb, mods);
  }
  throw new Error(`"${ch}" is not on this keyboard`);
}

describe.each(Object.entries(LAYOUTS))('the keys on a %s keyboard (plan K20)', (_name, kb) => {
  it('jumps to the markers by the number keys, Shift or not as the keyboard prints them', () => {
    for (let n = 1; n <= 9; n++) expect(markerJump(at(DIGITS[n - 1], false, kb))).toBe(n);
    expect(markerJump({ key: '3', code: 'Numpad3', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false })).toBe(3);
    expect(markerJump(at('Digit1', false, kb, { ctrlKey: true }))).toBeNull();
  });
  it('fits the view with Shift and 1, frames the selection with Shift and 2, never a marker', () => {
    expect(viewKey(at('Digit1', true, kb))).toBe('fit');
    expect(viewKey(at('Digit2', true, kb))).toBe('selection');
    expect(markerJump(at('Digit1', true, kb))).toBeNull();
  });
  it('inserts with , and overwrites with ., and with F9 and F10', () => {
    expect(commandFor(typed(',', kb))).toBe('insertSource');
    expect(commandFor(typed('.', kb))).toBe('overwriteSource');
    expect(commandFor({ ...at('F9', false, kb), key: 'F9' })).toBe('insertSource');
    expect(commandFor({ ...at('F10', false, kb), key: 'F10' })).toBe('overwriteSource');
  });
  it('edits with the letters as the keyboard prints them', () => {
    expect(commandFor(typed('q', kb))).toBe('trimIn');
    expect(commandFor(typed('w', kb))).toBe('trimOut');
    expect(commandFor(typed('l', kb))).toBe('link');
    expect(commandFor(typed('b', kb, { ctrlKey: true }))).toBe('split');
    expect(commandFor(typed('c', kb, { ctrlKey: true }))).toBe('copy');
    expect(commandFor(typed('v', kb, { ctrlKey: true }))).toBe('paste');
    expect(commandFor(typed('L', kb, { ctrlKey: true }))).toBe('unlink');
    expect(commandFor(typed('T', kb))).toBe('defaultTransition');
  });
  it('chooses every tool of the picture by its letter', () => {
    for (const x of DRAW_TOOLS.filter((d) => !d.shift)) expect(toolForKey(typed(x.key, kb), 'select')).toBe(x.id);
    expect(toolForKey(typed('L', kb), 'select')).toBe('line');
  });
});

describe('the keys as they read (plan K20)', () => {
  it('reads a digit by its place', () => {
    expect(digitOf({ key: '&', code: 'Digit1' })).toBe(1);
    expect(digitOf({ key: '0', code: 'Digit0' })).toBeNull();
    expect(digitOf({ key: '0', code: 'Numpad0' }, true)).toBe(0);
    expect(digitOf({ key: '4' })).toBe(4);
  });
  it('names a key read by its place by what the keyboard prints there, and the modifiers as a Mac shows them', () => {
    const azerty = new Map(Object.entries(LAYOUTS.AZERTY).map(([code, [plain]]) => [code, plain]));
    expect(keyLabel('Ctrl+Shift+]', { layout: azerty, names: { Shift: 'Maj' } })).toBe('Ctrl+Maj+$');
    expect(keyLabel('Ctrl+Shift+]', { mac: true })).toBe('⌘⇧]');
    expect(keyLabel('Ctrl++')).toBe('Ctrl++');
    expect(keyLabel('Space', { names: { Space: 'Espace' } })).toBe('Espace');
  });
});
