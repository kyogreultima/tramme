// A text's animators as Lottie's own text animators (plan I5.4): each one a range selector over characters
// (spaces left out, as Tramme counts them), words or lines, from `start` to `end` percent, its offset swept frame
// by frame as the preview sweeps it (an entrance, an exit counted from the layer's end, a loop), and its values
// as the animator's properties. What Lottie's selector cannot say (an order other than reading order, a curve,
// a scatter, a blur) is named in a warning, and the rest exported as close as it goes.

import { animatorOffset, parseColor, type TextAnimator } from '@tramme/core';
import { straightKeys } from './lottie-keys.ts';

type Json = Record<string, any>;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** Lottie's selector shapes: 1 square, 2 ramp up, 4 triangle, 6 smooth */
const SHAPES = { square: 1, ramp: 2, triangle: 4, smooth: 6 } as const;
/** what a selector counts: 2 characters without spaces, 3 words, 4 lines */
const BASED = { letter: 2, word: 3, line: 4 } as const;

export interface AnimatorExport { fps: number; layerIn: number; layerOut: number; range: [number, number]; size: number; color: string }

/** Lottie text animators for a text's animators, and what they leave out */
export function lottieTextAnimators(animators: readonly TextAnimator[], o: AnimatorExport): { a: Json[]; warnings: string[] } {
  const warnings = new Set<string>();
  const a = animators.map((x, i) => {
    if (x.order && x.order !== 'normal' && x.order !== 'random') warnings.add(`text animator ${i + 1}: Lottie selects in reading order, not ${x.order === 'center' ? 'from the centre' : x.order === 'edges' ? 'from the edges' : 'reversed'}`);
    if (x.order === 'random') warnings.add(`text animator ${i + 1}: Lottie shuffles the pieces in its own order`);
    if (x.curve === 'bounce') warnings.add(`text animator ${i + 1}: its bounce becomes an eased ramp in Lottie`);
    if (x.spread) warnings.add(`text animator ${i + 1}: Lottie moves every piece the same way (no scatter)`);
    if (x.values.blur) warnings.add(`text animator ${i + 1}: Lottie has no blur on letters`);
    // the offset, in percent, frame by frame over the exported range
    const f0 = Math.floor(o.range[0] * o.fps), f1 = Math.ceil(o.range[1] * o.fps), vals: number[][] = [];
    for (let f = f0; f <= f1; f++) vals.push([r3(animatorOffset(x, f / o.fps, o.layerIn, o.layerOut) * 100)]);
    const v = x.values, props: Json = {};
    if (v.position) props.p = { a: 0, k: [r3(v.position[0]), r3(v.position[1]), 0] };
    if (typeof v.scale === 'number') props.s = { a: 0, k: [r3(v.scale * 100), r3(v.scale * 100), 100] };
    if (typeof v.rotation === 'number') props.r = { a: 0, k: r3(v.rotation) };
    if (typeof v.opacity === 'number') props.o = { a: 0, k: r3(v.opacity * 100) };
    if (typeof v.tracking === 'number') props.t = { a: 0, k: r3(v.tracking * o.size) };
    if (typeof v.skew === 'number') { props.sk = { a: 0, k: r3(v.skew) }; props.sa = { a: 0, k: 0 }; }
    if (typeof v.color === 'string') { const [r, g, b] = parseColor(v.color); props.fc = { a: 0, k: [r3(r / 255), r3(g / 255), r3(b / 255), 1] }; }
    return {
      nm: x.preset ?? `Animator ${i + 1}`,
      s: {
        // an eased curve: Lottie's selector ease (low 41 %, high -41 %), within 9 % of the preview's
        t: 0, ...(x.curve && x.curve !== 'linear' ? { xe: { a: 0, k: -41 }, ne: { a: 0, k: 41 } } : { xe: { a: 0, k: 0 }, ne: { a: 0, k: 0 } }), a: { a: 0, k: r3(Math.max(0, Math.min(1, x.amount ?? 1)) * 100) },
        b: BASED[x.unit === 'item' ? 'line' : x.unit ?? 'letter'], rn: x.order === 'random' ? 1 : 0, sh: SHAPES[x.shape ?? 'ramp'] ?? 2, r: 1,
        s: { a: 0, k: r3((x.start ?? 0) * 100) }, e: { a: 0, k: r3((x.end ?? 1) * 100) }, o: straightKeys(vals, f0),
      },
      a: props,
    };
  });
  return { a, warnings: [...warnings] };
}
