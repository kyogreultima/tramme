// A text's animators in Lottie (plan I5.4): Lottie's own range selectors, which select each piece as the preview does.

import { describe, expect, it } from 'vitest';
import { animatorAmounts, textAnimators, type TextAnimator } from '@tramme/core';
import { builtinRegistry } from '@tramme/nodes';
import { toLottie } from '../src/index.ts';

const reg = builtinRegistry();
const FPS = 30, OUT = 3;
const doc = (animators: TextAnimator[]) => ({
  schema: 'tramme/1', meta: { title: 'a' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: 640, height: 360, fps: FPS, duration: 4, order: ['t'], layers: {
    t: { type: 'text', name: 'Title', in: 0, out: OUT, transform: { position: [320, 180] }, props: { text: 'Hello there', size: 60, color: '#FFFFFF', animators } },
  } } },
}) as any;

/** a Lottie property's value at frame f (static, or linear keys) */
function at(p: any, f: number): number {
  if (!p.a) return Array.isArray(p.k) ? p.k[0] : p.k;
  const k = p.k as { t: number; s: number[] }[];
  if (f <= k[0].t) return k[0].s[0];
  for (let i = 1; i < k.length; i++) if (f <= k[i].t) return k[i - 1].s[0] + (k[i].s[0] - k[i - 1].s[0]) * ((f - k[i - 1].t) / (k[i].t - k[i - 1].t));
  return k.at(-1)!.s[0];
}

/** how much Lottie's ramp-up selector takes each of n pieces at frame f (lottie-web's rule) */
function lottieRamp(sel: any, n: number, f: number): number[] {
  const o = at(sel.o, f), s = ((at(sel.s, 0) + o) / 100) * n, e = ((at(sel.e, 0) + o) / 100) * n;
  return Array.from({ length: n }, (_, ind) => (e === s ? (ind >= e ? 1 : 0) : Math.max(0, Math.min(1, 0.5 / (e - s) + (ind - s) / (e - s)))) * (at(sel.a, 0) / 100));
}

describe('text animators in Lottie (plan I5.4)', () => {
  for (const id of ['fade-letters', 'fade-letters-out', 'word-by-word']) {
    it(`${id}: each piece selected as the preview selects it`, () => {
      const animators = textAnimators(id, 60);
      const r = toLottie(doc(animators), reg);
      const layer = (r.lottie as any).layers.find((l: any) => l.ty === 5);
      const a = layer.t.a;
      expect(a).toHaveLength(animators.length);
      expect(r.warnings.filter((w) => w.includes('text animator'))).toEqual([]);
      const sel = a[0].s, n = animators[0].unit === 'word' ? 2 : 10;
      expect(sel.b).toBe(animators[0].unit === 'word' ? 3 : 2);
      expect(a[0].a.o.k).toBe(0);
      for (const f of [0, 6, 12, 20, 30, 60, 75, 82, 89]) {
        const want = animatorAmounts(animators[0], n, f / FPS, 0, OUT), got = lottieRamp(sel, n, f);
        got.forEach((g, i) => expect(g, `frame ${f}, piece ${i}`).toBeCloseTo(want[i], 2));
      }
    });
  }
  it('names what Lottie cannot say', () => {
    const r = toLottie(doc([...textAnimators('drop-letters', 60), ...textAnimators('shrink-out', 60), ...textAnimators('blur-in', 60)]), reg);
    const w = r.warnings.join('\n');
    expect(w).toMatch(/bounce/);
    expect(w).toMatch(/from the edges/);
    expect(w).toMatch(/blur/);
  });
});
