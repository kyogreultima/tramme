// plan F5: the title cards, as many of each kind as the plan asks, a name of 3 and of 40 letters fitted in every format
import { describe, expect, it } from 'vitest';
import { applyOps, runChecks, validate } from '@tramme/core';
import { newProject } from '@tramme/project';
import { editorRegistry } from '../src/vocabulary.ts';
import { CARD_FIELDS, CARDS, cardOps } from '../src/title-cards.ts';
import { cardWords, FORMATS } from './one-click-inputs.ts';

const reg = editorRegistry();
const NAMES = { three: 'Ada', forty: 'Bartholomew Montgomery-Featherstonehaughes' };

describe('title cards', () => {
  it('has the kinds and counts the plan names', () => {
    const count: Record<string, number> = {};
    for (const c of CARDS) count[c.kind] = (count[c.kind] ?? 0) + 1;
    expect(count).toEqual({ 'lower-third': 12, opening: 10, chapter: 8, credits: 6, quote: 6, stat: 6, list: 6, compare: 4, price: 4 });
    expect(new Set(CARDS.map((c) => c.id)).size).toBe(62);
    for (const c of CARDS) expect(CARD_FIELDS[c.kind].length).toBeGreaterThan(0);
  });

  it('fits a name of 3 and of 40 letters in the safe area, readable, in every format', async () => {
    expect(NAMES.forty.replace(/[^A-Za-z]/g, '').length).toBe(40);
    const bad: string[] = [];
    for (const card of CARDS) for (const [w, h] of FORMATS) for (const [k, name] of Object.entries(NAMES)) {
      const doc = newProject({ name: 'Cards', width: w, height: h, fps: 30, duration: 8 }).doc;
      const { ops } = cardOps(doc, doc.root, reg, card.id, cardWords(card.kind, name), 1);
      const after = applyOps(doc, ops).doc;
      for (const i of validate(after, reg)) bad.push(`${card.id} ${w}x${h} ${k}: invalid ${i.path} ${i.message}`);
      const issues = await runChecks(after, reg, after.root, { only: ['safe-zone', 'text-size'], step: 0.5 });
      for (const i of issues) bad.push(`${card.id} ${w}x${h} ${k}: ${i.message}`);
    }
    expect(bad).toEqual([]);
  }, 120_000);
});
