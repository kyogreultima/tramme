// The section title's bar sits under the descenders (g, j, p, q, y) of the title's last line, as far
// down as the font says they go (plan C3).

import { afterEach, describe, expect, it } from 'vitest';
import { applyOps, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import { TEMPLATES } from '../src/templates.ts';
import { DESCENT } from '../src/fit.ts';

type Layer = { transform: { position: unknown }; props: Record<string, unknown> };
const at = (v: unknown): number[] => (Array.isArray(v) ? (v as number[]) : ((v as { $k: { v: number[] }[] }).$k.at(-1)!.v));

function title(text: string) {
  const start: TrammeDoc = newProject({ name: 'Bar', width: 1920, height: 1080, fps: 30, duration: 6 }).doc;
  const compId = start.root;
  const doc = applyOps(start, TEMPLATES.title.build(start, compId, { text, at: 0 }).ops).doc;
  const layers = Object.values(doc.compositions[compId].layers) as unknown as Layer[];
  const head = layers.find((l) => l.props.weight === 800)!, bar = layers.find((l) => 'fill' in l.props)!;
  const size = head.props.size as number, lines = String(head.props.text).split('\n').length;
  const baseline = at(head.transform.position)[1] + (lines - 1) * size * 1.2;
  const barSize = at((bar.props.size as { $k: { v: number[] }[] }).$k.at(-1)!.v);
  return { size, lines, baseline, barTop: at(bar.transform.position)[1] - barSize[1] / 2 };
}

const real = globalThis.document;
afterEach(() => { (globalThis as { document?: unknown }).document = real; });

describe('the section title bar', () => {
  it('clears the descenders by the estimate when nothing measures', () => {
    const r = title('Gypsy jumping quickly');
    expect(r.barTop).toBeGreaterThan(r.baseline + r.size * DESCENT);
  });

  it('follows the font when it measures deeper descenders', () => {
    // a canvas whose font reports descenders 0.4 em deep
    let px = 0;
    const g = { set font(f: string) { px = Number(/(\d+)px/.exec(f)![1]); }, textBaseline: '', measureText: (s: string) => ({ width: s.length * px * 0.5, fontBoundingBoxDescent: px * 0.4, actualBoundingBoxDescent: px * 0.3 }) };
    (globalThis as { document?: unknown }).document = { createElement: () => ({ getContext: () => g }) };
    const r = title('Gypsy jumping');
    expect(r.barTop).toBeGreaterThan(r.baseline + r.size * 0.4);
  });

  it('goes under the last line of a title on two lines', () => {
    const r = title('A rather long section title that will not hold on one single line, going on');
    expect(r.lines).toBe(2);
    expect(r.barTop).toBeGreaterThan(r.baseline + r.size * DESCENT);
  });
});
