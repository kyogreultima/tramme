// Every recipe and dressing keeps its text inside the frame's safe area and off the other texts
// (plan C1), whatever the text: one word, twelve words, a word of forty letters, three lines; in
// 16:9, 1:1, 4:5 and 9:16.

import { describe, expect, it } from 'vitest';
import { applyOps, runChecks, type ToolContext, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import { TEMPLATES } from '../src/templates.ts';
import { editorRegistry } from '../src/vocabulary.ts';

const reg = editorRegistry();
const FORMATS: [number, number][] = [[1920, 1080], [1080, 1080], [1080, 1350], [1080, 1920]];
const TEXTS = {
  word: 'Tramme',
  twelve: 'A short film about making things move with care and good taste',
  long: 'Pneumonoultramicroscopicsilicovolcanoconi',
  lines: 'First line\nSecond line here\nThird',
};
type Make = (text: string) => Record<string, unknown>;
// what each recipe takes its text in (the rest at its defaults)
const RECIPES: Record<string, Make> = {
  'kinetic-title': (x) => ({ text: x }),
  'bar-chart': (x) => ({ data: [x.split(/\s+/)[0], 'Two', x, 'Four'].map((l, i) => `${l.replace(/[:,\n]/g, ' ')}: ${i * 10 + 5}`).join(', '), title: x.replace(/[,:]/g, ' ') }),
  stat: (x) => ({ value: '42 %', label: x }),
  quote: (x) => ({ text: x, author: x.split(/\s+/)[0] }),
  list: (x) => ({ items: [x, 'Two', 'Three'].map((l) => l.replace(/[,\n]/g, ' ')).join(', '), title: x.replace(/,/g, ' ') }),
  timeline: (x) => ({ data: ['2020', '2022', '2024'].map((y, i) => `${y}: ${(i === 1 ? x : 'Fact').replace(/[,:\n]/g, ' ')}`).join(', '), title: x.replace(/[,:]/g, ' ') }),
  'logo-reveal': (x) => ({ name: x, logo: 'logo' }),
};
const DRESSINGS: Record<string, Make> = {
  title: (x) => ({ text: x, subtitle: x }),
  keyword: (x) => ({ text: x }),
  'lower-third': (x) => ({ text: x, subtitle: x }),
  'end-card': (x) => ({ text: x }),
};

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
