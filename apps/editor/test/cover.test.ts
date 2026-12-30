// The cover of a film (plan S14.1): a sharp picture scores above a blurred one, a lit one above a dark one, a face adds
// to it; the three picked are the best far enough apart; the cover's composition names its film and fills its frame.

import { describe, expect, it } from 'vitest';
import { validate, type TrammeDoc } from '@tramme/core';
import { builtinRegistry } from '@tramme/nodes';
import { candidateTimes, coverOps, lighting, pickThree, scoreCandidates, sharpness } from '../src/cover.ts';

/** a picture of w × h from a function of x, y giving the grey level 0..1 */
const picture = (w: number, h: number, f: (x: number, y: number) => number) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = Math.round(255 * f(x, y)); data.set([v, v, v, 255], (y * w + x) * 4); }
  return { data, width: w, height: h, colorSpace: 'srgb' } as ImageData;
};

describe('a frame worth a cover', () => {
  it('is sharp rather than blurred, lit rather than dark', () => {
    const sharp = picture(80, 45, (x, y) => ((x >> 2) + (y >> 2)) % 2 ? 0.8 : 0.2);
    const soft = picture(80, 45, (x) => 0.5 + 0.3 * Math.sin(x / 12));
    expect(sharpness(sharp)).toBeGreaterThan(10 * sharpness(soft));
    expect(lighting(sharp)).toBeGreaterThan(lighting(picture(80, 45, () => 0.04)));
  });

  it('picks the three best, far enough apart, in the film\'s order', () => {
    const times = candidateTimes(60);
    expect(times).toHaveLength(24);
    expect(times[0]).toBeGreaterThan(3);
    expect(times.at(-1)).toBeLessThan(57);
    const sharpest = times[7], faced = times[17];
    const scored = scoreCandidates(times.map((t) => ({ t, sharp: t === sharpest ? 9 : 1 + (t % 3), light: 0.8, face: t === faced ? 1 : 0 })));
    const three = pickThree(scored, 60);
    expect(three).toHaveLength(3);
    for (let i = 1; i < 3; i++) expect(three[i].t - three[i - 1].t).toBeGreaterThanOrEqual(10);
    // the sharpest and the one with a face are among them
    expect(three.map((c) => c.t)).toEqual(expect.arrayContaining([sharpest, faced]));
  });
});

describe('the cover\'s composition', () => {
  it('names its film, fills its frame, and is a valid document', () => {
    const doc = { schema: 'tramme/1', meta: { title: 'Launch' }, tokens: {}, assets: {}, root: 'film', compositions: { film: { name: 'Launch', width: 1920, height: 1080, fps: 30, duration: 8, layers: {}, order: [] } } } as unknown as TrammeDoc;
    const { ops, id } = coverOps(doc, 'film', '9:16', { id: 'cover-frame', src: 'assets/stills/cover-frame.jpg', name: 'Cover frame' });
    const next = structuredClone(doc) as unknown as { assets: Record<string, unknown>; compositions: Record<string, unknown> };
    for (const op of ops) { const [, where, key] = op.path.split('/'); (next as Record<string, Record<string, unknown>>)[where][key] = (op as { value: unknown }).value; }
    const c = next.compositions[id] as { cover: string; width: number; height: number; layers: { frame: { props: { fit: string } } } };
    expect([c.cover, c.width, c.height, c.layers.frame.props.fit]).toEqual(['film', 1080, 1920, 'cover']);
    expect(validate(next as unknown as TrammeDoc, builtinRegistry())).toEqual([]);
    // a cover of an unknown film is refused
    (next.compositions[id] as { cover: string }).cover = 'nope';
    expect(validate(next as unknown as TrammeDoc, builtinRegistry()).some((i) => i.path.endsWith('/cover'))).toBe(true);
  });
});
