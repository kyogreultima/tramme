// The hard texts (plan E10) through every recipe and dressing that takes a text, in the four frames
// of E4: each one runs or refuses with a sentence (never a crash, an "undefined" or a NaN), and what it
// lays out is a valid document whose numbers are all finite. The nodes that draw text are tried in
// Chrome (packages/cli/test/hard-texts.test.ts).

import { describe, expect, it } from 'vitest';
import { applyOps, validate, type Op, type ToolContext, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import { TEMPLATES } from '../src/templates.ts';
import { editorRegistry } from '../src/vocabulary.ts';
import { HARD_TEXTS } from './hard-texts.ts';
import { DRESSINGS, FORMATS, RECIPES } from './one-click-inputs.ts';

const reg = editorRegistry();
const project = ([w, h]: [number, number]) => { const d = newProject({ name: 'Hard', width: w, height: h, fps: 30, duration: 8 }).doc; d.assets.logo = { type: 'image', src: 'assets/logo.png' }; return d; };
const ctxOf = (doc: TrammeDoc): ToolContext => ({ doc, compId: doc.root, time: 1, selection: [], registry: reg, writeFile: async (p: string) => p } as unknown as ToolContext);
/** a number that is not one, anywhere in what was laid out */
const notFinite = (x: unknown, at = ''): string | null => {
  if (typeof x === 'number') return Number.isFinite(x) ? null : at;
  if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) { const bad = notFinite(v, `${at}/${k}`); if (bad) return bad; }
  return null;
};

const pieces: [string, (doc: TrammeDoc, text: string) => Promise<Op[]>][] = [
  ...Object.entries(RECIPES).map(([name, make]) => [`recipe ${name}`, async (doc: TrammeDoc, text: string) => ((await reg.tool(name).tool.run(make(text), ctxOf(doc))) as { ops: Op[] }).ops] as [string, (doc: TrammeDoc, text: string) => Promise<Op[]>]),
  ...Object.entries(DRESSINGS).map(([name, make]) => [`dressing ${name}`, async (doc: TrammeDoc, text: string) => TEMPLATES[name].build(doc, doc.root, { at: 1, ...make(text) }).ops] as [string, (doc: TrammeDoc, text: string) => Promise<Op[]>]),
];

describe('the hard texts through the recipes and dressings', () => {
  for (const [name, run] of pieces) {
    it(name, async () => {
      const bad: string[] = [];
      for (const f of FORMATS) for (const [k, text] of Object.entries(HARD_TEXTS)) {
        const start = project(f);
        let ops: Op[];
        try { ops = await run(start, text); } catch (e) {
          const msg = (e as Error).message;
          // a refusal says why in words; a crash does not
          if (!(e instanceof Error) || e instanceof TypeError || e instanceof RangeError || /undefined|NaN|null|is not a function|Cannot read/.test(msg)) bad.push(`${f.join('x')} ${k}: ${msg}`);
          continue;
        }
        const doc = applyOps(start, ops).doc;
        for (const i of validate(doc, reg)) bad.push(`${f.join('x')} ${k}: invalid ${i.path} ${i.message}`);
        const nan = notFinite(ops);
        if (nan) bad.push(`${f.join('x')} ${k}: a number that is not one at ${nan}`);
      }
      expect(bad).toEqual([]);
    }, 60_000);
  }
});
