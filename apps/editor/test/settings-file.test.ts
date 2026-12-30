// @vitest-environment happy-dom
// The settings (plan S10): a file of them leaves out what only records what happened and every choice about money and
// permissions, and reading one back checks each value as the browser's own are and never sets those choices; each
// setting says its default in words, a choice by the label its control shows.

import { describe, expect, it } from 'vitest';
import { h } from 'preact';

const { DEFAULT_PREFERENCES, NOT_IN_FILE, preferencesFile, readPreferencesFile } = await import('../src/settings.ts');
const { valueWords } = await import('../src/ui/SettingsRows.tsx');
const { Seg, Toggle } = await import('../src/ui/controls.tsx');

describe('a file of settings', () => {
  it('keeps the settings, not what records the past, nor the choices about money and permissions', () => {
    const file = JSON.parse(preferencesFile({ ...DEFAULT_PREFERENCES, motion: 'half', confirmPaid: false, grants: [{ plugin: 'x.js', kind: 'network', target: 'a.com', at: 1 }], lastUpdateCheck: 5 }));
    expect(file.kind).toBe('tramme-preferences');
    expect(file.preferences.motion).toBe('half');
    for (const k of NOT_IN_FILE) expect(file.preferences, k).not.toHaveProperty(k);
  });

  it('reads back what it names, each value checked, never a choice about money or permissions', () => {
    const read = readPreferencesFile(JSON.stringify({ kind: 'tramme-preferences', version: 1, preferences: { motion: 'quarter', blur: 'sideways', confirmPaid: false, paidPerTurn: 99, grants: [{ plugin: 'x.js', kind: 'network', target: 'evil.example', at: 1 }], effectsDb: 400 } }));
    expect(read).toEqual({ motion: 'quarter', blur: DEFAULT_PREFERENCES.blur, effectsDb: 12 });
    expect(readPreferencesFile('{"kind":"tramme-shortcuts"}')).toBeNull();
    expect(readPreferencesFile('not json')).toBeNull();
  });
});

describe('a default in words', () => {
  it("says a choice by its control's label, a switch as on or off, a number with its unit", () => {
    expect(valueWords('half', h(Seg, { value: 'full', options: [['full', 'Full'], ['half', 'Half']], onChange: () => {} }))).toBe('Half');
    expect(valueWords(true, h(Toggle, { on: false, onChange: () => {} }))).toBe('On');
    expect(valueWords(-8, h('span', { unit: 'dB' }))).toBe('-8 dB');
  });
});

describe('the density and the text size', () => {
  it('reads what was saved, the defaults for anything else', async () => {
    const { savedLook } = await import('../src/theme/pref.ts');
    expect(savedLook({})).toEqual({ density: 'comfortable', textSize: 100, accent: 'theme' });
    expect(savedLook({ density: 'compact', textSize: 120 })).toEqual({ density: 'compact', textSize: 120, accent: 'theme' });
    expect(savedLook({ density: 'airy', textSize: 300 })).toEqual({ density: 'comfortable', textSize: 100, accent: 'theme' });
  });
});
