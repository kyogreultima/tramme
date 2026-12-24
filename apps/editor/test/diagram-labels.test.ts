// Diagram labels are centred in their boxes, whatever their number of lines, and the lines and type read
// on a dark background as on a light one (plan C4).

import { describe, expect, it } from 'vitest';
import { applyOps, colourOf, contrastRatio, backdropOf, fitText, readableColor, safeArea, type ToolContext, type TrammeDoc } from '@tramme/core';
import { builtinRegistry } from '@tramme/nodes';
import { newProject } from '@tramme/project';
import * as diagram from '../../../plugins/diagram.js';

const reg = builtinRegistry().clone().use(diagram as never, 'diagram.js');
const TEXT = 'flowchart LR\nA[Pull] --> B[Build the release candidate] --> E[Package the signed installers for everyone] --> C[Run every single test on every supported platform and device we ship to, tonight and again tomorrow]';

async function build(background: string, tokens: Record<string, string>) {
  const start: TrammeDoc = newProject({ name: 'D', width: 1920, height: 1080, fps: 30, duration: 6 }).doc;
  start.compositions[start.root].background = background;
  for (const [k, v] of Object.entries(tokens)) start.tokens[k] = { type: 'color', value: v };
  const compId = start.root;
  const ctx = {
    doc: start, compId, time: 0, selection: [], registry: reg,
    fitText: (s: string, o: never) => fitText(s, o), safeArea: () => safeArea(1920, 1080),
    readableColor: (n: string[], r: number, f: string, a?: string) => readableColor(start, compId, n, r, f, a),
  } as unknown as ToolContext;
  const out = await diagram.tools[0].run({ text: TEXT } as never, ctx);
  const doc = applyOps(start, out.ops as never).doc;
  return { doc, layers: Object.values(doc.compositions[compId].layers), back: backdropOf(doc, compId) };
}

describe('diagram labels', () => {
  it('centre the block of lines in the box, for 1, 2 and 3 lines', async () => {
    const { layers } = await build('#101014', {});
    const counts = new Set<number>();
    for (const t of layers.filter((l) => String(l.name).startsWith('label '))) {
      const box = layers.find((b) => b.name === `box ${String(t.name).slice(6)}`)!;
      const size = t.props!.size as number, n = String(t.props!.text).split('\n').length;
      counts.add(n);
      const [, y] = t.transform!.position as number[], [, by] = box.transform!.position as number[];
      // from the capitals of the first line (0.72 em above its baseline) to the baseline of the last
      const mid = (y - 0.72 * size + y + (n - 1) * 1.2 * size) / 2;
      expect(Math.abs(mid - by)).toBeLessThan(1.5);
    }
    expect([...counts].sort()).toEqual([1, 2, 3]);
  });

  for (const [what, background, tokens] of [
    ['a dark background, a new project', '#0b0b0f', { text: '#f5f5f5' }],
    ['a dark background with a dark ink token', '#111111', { ink: '#1c1917', plate: '#f4f1ea' }],
    ['a light background', '#fafaf7', { text: '#1a1a1a' }],
  ] as const) {
    it(`read on ${what}`, async () => {
      const { doc, layers, back } = await build(background, tokens);
      const edge = layers.find((l) => String(l.name).startsWith('edge ') && !String(l.name).endsWith('label'))!;
      const label = layers.find((l) => String(l.name).startsWith('label '))!;
      const box = layers.find((l) => String(l.name).startsWith('box '))!;
      const stroke = colourOf(doc, edge.props!.stroke)!, ink = colourOf(doc, label.props!.color)!, plate = colourOf(doc, box.props!.fill)!;
      expect(contrastRatio(stroke, back)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(ink, plate)).toBeGreaterThanOrEqual(4.5);
    });
  }
});
