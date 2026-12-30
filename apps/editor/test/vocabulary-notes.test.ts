// The vocabulary as the assistant reads it (plan R4): every tool, node, effect and modifier of the editor says when it
// is the right choice and what to keep clear of, and every tool of the editor has its place in the instructions or in
// a guide read on demand, so a new one cannot be added in silence.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { guidesOf, systemParts } from '@tramme/assistant';
import { editorRegistry } from '../src/vocabulary.ts';

const reg = editorRegistry();

describe('the notes of the vocabulary', () => {
  it('say when and what to avoid, for every entry', () => {
    const lacking = (kind: string, list: { name: string; ai?: { when?: string; avoid?: string } }[]) => list.filter((x) => !x.ai?.when || !x.ai?.avoid).map((x) => `${kind} ${x.name}`);
    expect([
      ...lacking('tool', reg.listTools().map(({ tool }) => ({ name: tool.name, ai: tool.ai }))),
      ...lacking('node', reg.listNodes().map((n) => ({ name: n.type, ai: n.ai }))),
      ...lacking('effect', reg.listEffects().map((e) => ({ name: e.type, ai: e.ai }))),
    ]).toEqual([]);
  });

  it('give every tool of the editor a place in the instructions or a guide', () => {
    const reference = fs.readFileSync(new URL('../../../docs/document.md', import.meta.url), 'utf8');
    const known = systemParts(reference).fixed + guidesOf(reference).map((g) => g.text).join('\n');
    const named = (name: string) => new RegExp(`(^|[^\\w-])${name.replace(/[-]/g, '\\-')}([^\\w-]|$)`).test(known);
    expect(reg.listTools().filter(({ from }) => from === 'tramme').map(({ tool }) => tool.name).filter((n) => !named(n))).toEqual([]);
  });
});
