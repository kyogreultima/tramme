// Every recipe and dressing keeps its text inside the frame's safe area and off the other texts
// (plan C1), whatever the text: one word, twelve words, a word of forty letters, three lines; in
// 16:9, 1:1, 4:5 and 9:16.

import { describe, expect, it } from 'vitest';
import { applyOps, runChecks, type ToolContext, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import { TEMPLATES } from '../src/templates.ts';
import { editorRegistry } from '../src/vocabulary.ts';
import { DRESSINGS, FORMATS, RECIPES, TEXTS } from './one-click-inputs.ts';

const reg = editorRegistry();
const project = ([w, h]: [number, number]) => {
  const d = newProject({ name: 'Fit', width: w, height: h, fps: 30, duration: 12 }).doc;
  d.assets.logo = { type: 'image', src: 'assets/logo.png' };
  return d;
};
const ctxOf = (doc: TrammeDoc): ToolContext => ({ doc, compId: doc.root, time: 1, selection: [], registry: reg, writeFile: async (p: string) => p } as unknown as ToolContext);

async function problems(doc: TrammeDoc): Promise<string[]> {
  return (await runChecks(doc, reg, doc.root, { only: ['safe-zone', 'text-overlap'], step: 0.25 })).map((i) => i.message);
}

describe('recipes and dressings fit their text', () => {
  for (const [name, make] of Object.entries(RECIPES)) {
    it(`${name} stays in the safe area`, async () => {
      const bad: string[] = [];
      for (const f of FORMATS) for (const [k, x] of Object.entries(TEXTS)) {
        const start = project(f);
        const out = (await reg.tool(name).tool.run(make(x), ctxOf(start))) as { ops: never[] };
        for (const p of await problems(applyOps(start, out.ops).doc)) bad.push(`${f.join('x')} ${k}: ${p}`);
      }
      expect(bad).toEqual([]);
    });
  }
  for (const [name, make] of Object.entries(DRESSINGS)) {
    it(`the ${name} dressing stays in the safe area`, async () => {
      const bad: string[] = [];
      for (const f of FORMATS) for (const [k, x] of Object.entries(TEXTS)) {
        const start = project(f);
        const { ops } = TEMPLATES[name].build(start, start.root, { at: 1, ...make(x) });
        for (const p of await problems(applyOps(start, ops).doc)) bad.push(`${f.join('x')} ${k}: ${p}`);
      }
      expect(bad).toEqual([]);
    });
  }
});
