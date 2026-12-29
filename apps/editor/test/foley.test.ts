import { describe, expect, it } from 'vitest';
import type { SoundCue, SoundEntry } from '@tramme/core';
import { foleyProposals, isMine, similarSounds } from '../src/foley.ts';

const s = (id: string, kind: string, tags: string[], extra: Partial<SoundEntry> = {}): SoundEntry => ({ id, title: id, kind, tags, source: 'built-in', duration: 1, peakAt: 0, ...extra });
const LIB = [
  s('whoosh-a', 'whoosh', ['air', 'fast'], { family: 'wa' }), s('whoosh-a2', 'whoosh', ['air', 'fast'], { family: 'wa' }), s('whoosh-b', 'whoosh', ['air', 'soft']),
  s('thump', 'impact', ['tap', 'soft', 'thump']), s('impact-heavy', 'impact', ['heavy', 'metal']), s('pop', 'pop', ['bubble', 'click']),
  s('bed', 'music', ['whoosh']), s('mine', 'impact', ['door'], { source: 'library' }),
];

describe('the sound library (plan M12)', () => {
  it('finds sounds like one: its kind first, one per family, never itself', () => {
    expect(similarSounds(LIB, 'whoosh-a').map((e) => e.id)).toEqual(['whoosh-b']);
    // the other impacts, then a sound that shares a word
    expect(similarSounds(LIB, 'thump').map((e) => e.id)).toEqual(['impact-heavy', 'mine', 'whoosh-b']);
    expect(similarSounds(LIB, 'nothing')).toEqual([]);
  });

  it('tells the sounds that are the user\'s', () => {
    expect(LIB.filter(isMine).map((e) => e.id)).toEqual(['mine']);
  });

  it('proposes a sound for each move, by its kind and weight, never two at one instant nor music', () => {
    const cues: SoundCue[] = [
      { t: 1, kind: 'cut', layer: 'a', strength: 1, weight: 'support' },
      { t: 1.1, kind: 'land', layer: 'b', strength: 0.2, weight: 'support' },
      { t: 2, kind: 'land', layer: 'b', strength: 0.5, weight: 'hero' },
      { t: 3, kind: 'appear', layer: 'c', strength: 0.3, weight: 'support' },
      { t: 4, kind: 'cut', layer: 'a', strength: 1, weight: 'support' },
    ];
    const p = foleyProposals(cues, LIB);
    expect(p.map((x) => [x.t, x.kind])).toEqual([[1, 'cut'], [2, 'land'], [3, 'appear'], [4, 'cut']]);
    expect(p[0].sound).toMatch(/^whoosh/);
    expect(p[1].sound).toBe('impact-heavy');
    expect(p[2].sound).toBe('pop');
    // the second cut takes the next whoosh, not the same family again
    expect(p[3].sound).not.toBe(p[0].sound);
    expect(p.some((x) => x.sound === 'bed')).toBe(false);
  });
});
