import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { guidesOf, systemParts } from '../src/index.ts';

const reference = fs.readFileSync(new URL('../../../docs/document.md', import.meta.url), 'utf8');

describe('the guides read on demand', () => {
  it('finds every guide it names: a renamed heading or chapter is not dropped in silence', () => {
    const names = guidesOf(reference).map((g) => g.name).sort();
    expect(names).toEqual(['builders', 'clips', 'critic', 'editor-keys', 'events', 'film-plan', 'hydracept', 'interface', 'moodboard', 'node-plugins', 'references', 'remake', 'scenes', 'sequences', 'shorts', 'sources', 'speaking', 'stock', 'surfaces', 'tilts', 'tracking', 'typefaces', 'webscene']);
  });

  it('leaves their text out of the system prompt and lists them at its end', () => {
    const { fixed } = systemParts(reference);
    for (const g of guidesOf(reference)) {
      // the editor's keys are written by the editor from its table of commands (plan K18): listed, with no text of their own here
      if (g.text) expect(fixed).not.toContain(g.text);
      expect(fixed).toContain(`- ${g.name}: ${g.line}`);
    }
    // what every film needs stays: the rules, motion, sound, the document's structure and properties
    for (const kept of ['Rules:', 'Motion: space before time', 'Sound: a video without sound', '## Structure', '## Properties']) expect(fixed).toContain(kept);
  });

  it('keeps the part read on every request under its budget (plan R4): what new work needs goes in a guide', () => {
    // 96,168 characters when the plan's vocabulary was placed in its guides; a rule added here makes room first
    expect(systemParts(reference).fixed.length).toBeLessThanOrEqual(96_200);
  });

  it('shrinks the system prompt by a quarter at least', () => {
    const whole = systemParts(reference).fixed.length + guidesOf(reference).reduce((n, g) => n + g.text.length, 0);
    expect(systemParts(reference).fixed.length).toBeLessThan(whole * 0.75);
  });
});

describe('a subsection read on demand', () => {
  it('joins the guide of its name, or makes its own, and leaves the rest of its section', () => {
    const events = guidesOf(reference).find((g) => g.name === 'events')!;
    expect(events.text).toMatch(/^A story that keeps score/);
    expect(events.text).toContain('### Event lists');
    const { fixed } = systemParts(reference);
    expect(fixed).not.toContain('### Sequences');
    expect(fixed).toContain('### Following the music');
  });
});
