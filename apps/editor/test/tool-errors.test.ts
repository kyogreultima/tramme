// A tool's errors said to both readers (plan R1): the model reads the English sentence, the person the interface's
// sentence for its code, with what to do. No file of the editor's tools may throw one more bare Error than it did:
// a new error is a ToolError with its sentence in every language.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ToolError, toolErrorOf } from '@tramme/core';
import FR from '../src/i18n/fr.json' with { type: 'json' };
import { noPicture, TOOL_ERROR_CODES, toolErrorText } from '../src/tool-errors.ts';
import { detailOf } from '../src/ai/calls.ts';

const SRC = path.resolve(import.meta.dirname, '../src');
const BASELINE = path.join(import.meta.dirname, 'fixtures/tool-throws.json');

/** the files that define tools of the editor, and how many bare errors each throws */
function throwsByFile(): Record<string, number> {
  const out: Record<string, number> = {};
  const walk = (dir: string) => {
    for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, f.name);
      if (f.isDirectory()) { walk(p); continue; }
      if (!f.name.endsWith('.ts')) continue;
      const s = fs.readFileSync(p, 'utf8');
      if (!/ToolType\b/.test(s)) continue;
      const n = (s.match(/throw new Error\(/g) ?? []).length;
      if (n) out[path.relative(SRC, p).split(path.sep).join('/')] = n;
    }
  };
  walk(SRC);
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}

describe('the errors of the tools', () => {
  it('carry a code the interface words, in English for the model', () => {
    const e = noPicture();
    expect(e).toBeInstanceOf(ToolError);
    expect(e.message).toBe('this file has no picture');
    expect(toolErrorOf(e)).toEqual({ code: 'no-picture', values: {} });
    expect(toolErrorOf(new Error('plain'))).toBeNull();
  });

  it('are said to the person in their language, with what to do', () => {
    const fr = (FR as unknown as { toolErrors: Record<string, string> }).toolErrors;
    for (const code of TOOL_ERROR_CODES) {
      // in English here (the tests' language), in French in the catalogue; each says what to do
      expect(toolErrorText({ code, values: {} }), code).toMatch(/\b(Choose|Select|Transcribe|Bring|Write|Give|Make|Move|Keep|Follow|Cut out|Place|Say|Unlock|Check|Fill in|Connect|Raise|try again)\b/i);
      expect(fr[code], code).toMatch(/(Choisissez|Sélectionnez|Transcrivez|Importez|Écrivez|Donnez|Créez|Placez|Gardez|Suivez|Détourez|Dites|Déverrouillez|Vérifiez|Remplissez|Connectez|Relevez|réessayez)/i);
    }
    expect(toolErrorText(noPicture())).toContain('Choose a video or a picture');
    // a code the interface does not word: the tool's own words are kept
    expect(toolErrorText(new ToolError('nope', 'x'))).toBeNull();
  });

  it('show under a failed call in the person\'s words, the model keeping the tool\'s', () => {
    const r = { content: [{ type: 'text' as const, text: 'this file has no picture' }], isError: true, said: { code: 'no-picture', values: {} } };
    expect(detailOf(r, '')).toContain('Choose a video or a picture');
    expect(r.content[0].text).toBe('this file has no picture');
    expect(detailOf({ content: [{ type: 'text', text: 'plain failure\nmore' }], isError: true }, '')).toBe('plain failure');
  });

  it('never grow by a bare Error in a file of tools', () => {
    const now = throwsByFile();
    if (process.env.TRAMME_THROWS_ACCEPT) fs.writeFileSync(BASELINE, `${JSON.stringify(now, null, 1)}\n`);
    const kept: Record<string, number> = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
    const more = Object.entries(now).filter(([f, n]) => n > (kept[f] ?? 0)).map(([f, n]) => `${f}: ${n} (was ${kept[f] ?? 0})`);
    expect(more, 'throw a ToolError with its sentence (apps/editor/src/tool-errors.ts) instead').toEqual([]);
    const fewer = Object.entries(kept).filter(([f, n]) => (now[f] ?? 0) < n);
    if (fewer.length) console.log(`fewer bare errors in ${fewer.length} file(s): TRAMME_THROWS_ACCEPT=1 keeps the count low`);
  });
});
