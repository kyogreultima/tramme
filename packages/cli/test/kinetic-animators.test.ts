// Kinetic text's typewriter, drop and scatter run on the text animator engine (plan I5.2): drawn with the
// engine, each letter sits close to where the letter-by-letter drawing it replaces put it, and lands in the same place.

import { describe, expect, it } from 'vitest';
import { animatorStates, graphemes, textUnits } from '@tramme/core';
import { nodes } from '../../../plugins/kinetic.js';

const node = nodes[0];
type Mark = { ch: string; x: number; y: number; a: number };

/** a canvas that only records where each piece is written, at what opacity */
function recorder() {
  const marks: Mark[] = [];
  let m = { x: 0, y: 0, a: 1 };
  const stack: typeof m[] = [];
  const ctx = {
    font: '', fillStyle: '', textBaseline: '', textAlign: '', letterSpacing: '0px',
    get globalAlpha() { return m.a; }, set globalAlpha(v: number) { m.a = v; },
    measureText: (s: string) => ({ width: [...s].length * 50 }),
    save() { stack.push({ ...m }); }, restore() { m = stack.pop()!; },
    translate(x: number, y: number) { m.x += x; m.y += y; }, rotate() {},
    fillText(ch: string, x: number, y: number) { marks.push({ ch, x: m.x + x, y: m.y + y, a: m.a }); },
  };
  return { ctx, marks };
}

function draw(mode: string, t: number, engine: boolean) {
  const { ctx, marks } = recorder();
  const p = Object.fromEntries(Object.entries(node.props).map(([k, d]: [string, any]) => [k, d.default]));
  Object.assign(p, { text: 'Make it move', mode, size: 100 });
  node.render.canvas2d(ctx, p, { t, layerIn: 0, width: 4000, graphemes, textUnits, ...(engine ? { animatorStates } : {}), asset: () => 'x' });
  return marks.filter((k) => /\S/.test(k.ch) && k.a > 0.001);
}

describe('kinetic text on the animator engine (plan I5.2)', () => {
  for (const mode of ['typewriter', 'drop', 'scatter']) {
    it(`${mode}: close to the letter-by-letter drawing, and landed in the same place`, () => {
      // landed: both draw the whole line where the Text layer would
      expect(draw(mode, 3, true)).toEqual(draw(mode, 3, false));
      for (const t of [0.15, 0.3, 0.5]) {
        const a = draw(mode, t, true), b = draw(mode, t, false);
        // as many letters on the way, within two letters
        expect(Math.abs(a.length - b.length)).toBeLessThanOrEqual(2);
        // and the ones both show, in about the same place (a letter is 50 wide, the type 100)
        const near = a.filter((k) => b.some((j) => j.ch === k.ch && Math.hypot(j.x - k.x, j.y - k.y) < 130));
        expect(near.length).toBeGreaterThanOrEqual(Math.min(a.length, b.length) * 0.6);
      }
    });
  }
  it('typewriter types letters on one after another', () => {
    const counts = [0.05, 0.2, 0.35, 0.5].map((t) => draw('typewriter', t, true).length);
    expect(counts).toEqual([...counts].sort((x, y) => x - y));
    expect(counts[3]).toBeGreaterThan(counts[0]);
  });
});
