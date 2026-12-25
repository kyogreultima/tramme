import { describe, expect, it } from 'vitest';
import { animatorStates, animatorsIssue, atRest, TEXT_ANIMATIONS, withTextAnimation } from '../src/index.ts';

const count = { letter: 12, word: 3, line: 2 };
const of = (i: number) => ({ word: Math.floor(i / 4), line: Math.floor(i / 6) });
const states = (id: string, t: number, layerIn = 0, layerOut = 4) => animatorStates(TEXT_ANIMATIONS.find((x) => x.id === id)!.make(80), count, of, t, layerIn, layerOut);
const visible = (s: ReturnType<typeof states>) => s.filter((x) => x.opacity > 0.05 && x.scale > 0.05).length;

describe('thirty text animations (plan I5.3)', () => {
  it('are thirty: entrances, exits and loops, each valid', () => {
    expect(TEXT_ANIMATIONS).toHaveLength(30);
    expect(new Set(TEXT_ANIMATIONS.map((x) => x.id)).size).toBe(30);
    for (const role of ['in', 'out', 'loop']) expect(TEXT_ANIMATIONS.filter((x) => x.role === role).length).toBeGreaterThanOrEqual(6);
    for (const x of TEXT_ANIMATIONS) expect(animatorsIssue(x.make(80)), x.id).toBeNull();
  });
  for (const x of TEXT_ANIMATIONS) {
    it(`${x.id}: moves the text, then leaves it exactly at rest`, () => {
      if (x.role === 'in') {
        // something is moved at the start, everything at rest once the sweep is done
        expect(states(x.id, 0.05).some((s) => !atRest(s)), 'moves at first').toBe(true);
        expect(states(x.id, 2.5).every(atRest), 'at rest after').toBe(true);
        // and the text shows up as it comes in
        expect(visible(states(x.id, 2.5))).toBe(12);
      } else if (x.role === 'out') {
        // at rest until it starts, then gone or moved by the layer's end
        expect(states(x.id, 1).every(atRest), 'at rest before').toBe(true);
        expect(states(x.id, 3.99).some((s) => !atRest(s)), 'moved at the end').toBe(true);
      } else {
        // a loop moves something during its run, and is at rest where each run starts again
        const every = x.make(80)[0].time!.repeat!;
        expect([0.2, 0.4, 0.6, 0.8].some((t) => states(x.id, t).some((s) => !atRest(s))), 'moves').toBe(true);
        expect(states(x.id, every * 2 + 1e-6).every(atRest), 'at rest on the seam').toBe(true);
      }
    });
  }
  it('replaces the animation of the same role and keeps the others', () => {
    let a = withTextAnimation(undefined, 'rise-letters', 80);
    a = withTextAnimation(a, 'wave', 80);
    a = withTextAnimation(a, 'pop-letters', 80);
    expect(a.map((x) => x.preset)).toEqual(['loop:wave', 'in:pop-letters']);
  });
});
