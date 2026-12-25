// @vitest-environment happy-dom
// Turns of the assistant played again without a model (plan E16, apps/editor/test/turns/replay.ts):
// each recording's calls run through today's tools, in order, on the document the turn began on; each
// tool must answer what it answered then, and the turn must end on the same proposal. The tools that
// answer with a picture are played from the recording; the film each proposal makes is drawn and
// compared in packages/cli/test/assistant-turn-pictures.test.ts.
// TRAMME_TURNS_ACCEPT=1 records the scripted turns again (after a change meant to show in them).

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import { SCRIPTED } from './turns/scripted.ts';
import { PICTURE_TOOLS, scrub, steady, type Turn } from './turns/replay.ts';

const { S } = await import('../src/state.ts');
await import('../src/ai/index.ts');
const { ToolRunner } = await import('../src/ai/tools.ts');

const DIR = path.join(import.meta.dirname, 'turns');
const ACCEPT = process.env.TRAMME_TURNS_ACCEPT === '1';

/** a turn's calls through the tools, from its first document: what each answered, and the proposal at the end */
async function play(doc: TrammeDoc, calls: Turn['calls'] | { tool: string; input: Record<string, unknown> }[], recorded?: Turn['calls']) {
  S.project.value = { ...newProject({ name: 'Replay', width: 64, height: 64, fps: 30, duration: 1 }).manifest, id: 'replay' };
  S.docUrl.value = 'https://tramme.test/api/projects/replay/files/document.tramme.json';
  S.doc.value = doc;
  S.compId.value = doc.root;
  const runner = new ToolRunner();
  const answers: Turn['calls'] = [];
  try {
    for (const [i, c] of calls.entries()) {
      if (PICTURE_TOOLS.has(c.tool) && recorded) { answers.push(recorded[i]); continue; }
      const r = await runner.run(c.tool, structuredClone(c.input));
      const text = steady((r.content ?? []).map((x) => (x.type === 'text' ? x.text : '')).filter(Boolean).join('\n'));
      answers.push({ tool: c.tool, input: c.input, result: { text, ...(r.isError ? { isError: true } : {}) } });
    }
    return { answers, ops: runner.pending?.ops ?? [] };
  } finally { runner.dispose(); }
}

describe('the assistant\'s turns, played again', () => {
  if (ACCEPT) {
    it.each(SCRIPTED.map((s) => [s.name, s] as const))('records %s', async (_n, s) => {
      const doc = newProject({ name: s.name, width: s.size[0], height: s.size[1], fps: 30, duration: s.duration }).doc;
      const { answers, ops } = await play(structuredClone(doc), s.calls);
      const file = path.join(DIR, `${s.name}.json`);
      const was = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) as Turn : null;
      const turn = scrub<Turn>({ name: s.name, source: 'scripted', prompt: s.prompt, doc, calls: answers, ops, ...(was?.pictures ? { pictures: was.pictures } : {}) });
      fs.writeFileSync(file, JSON.stringify(turn, null, 1) + '\n');
      expect(answers.length).toBe(s.calls.length);
    });
    return;
  }

  const turns = fs.readdirSync(DIR).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')) as Turn);
  it('there are about ten turns, each with a proposal', () => {
    expect(turns.length).toBeGreaterThanOrEqual(10);
    for (const t of turns) expect(t.ops.length, t.name).toBeGreaterThan(0);
  });
  it.each(turns.map((t) => [`${t.name} (${t.source})`, t] as const))('%s: the same answers, the same proposal', async (_n, t) => {
    const { answers, ops } = await play(structuredClone(t.doc), t.calls, t.calls);
    const differ = answers.flatMap((a, i) => {
      const was = t.calls[i].result;
      return a.result.text === was.text && !!a.result.isError === !!was.isError ? [] : [`call ${i + 1} (${a.tool}) answers otherwise:\n    then: ${was.text.slice(0, 300)}\n    now:  ${a.result.text.slice(0, 300)}`];
    });
    expect(differ).toEqual([]);
    expect(ops).toEqual(t.ops);
  });
});
