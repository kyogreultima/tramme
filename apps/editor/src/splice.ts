// A clip cut into spans of its file takes the clips linked to it along: its
// sound on another track, a second camera. They are cut at the same moments
// and laid back the same way, each piece linked to its own picture only.

import { linkedIds, pointer, type Layer, type Op, type ToolContext } from '@tramme/core';
import { freshId } from './model.ts';

const r = (x: number) => Math.round(x * 1e4) / 1e4;
const clockOf = (l: Layer, duration: number) => ({ start: Number(l.props?.start) || 0, rate: Number(l.props?.rate) || 1, lin: l.in ?? 0, lout: l.out ?? duration });

/**
 * The operations on the clips linked to `lid`, which is being cut into
 * `spans` (file seconds) laid back to back from its in point: `pieces` are its
 * parts, itself first. `gone` are layers another edit replaces, left out.
 * Returns the pieces made, by the layer each comes after in the stack.
 */
export function spliceLinked(ctx: ToolContext, lid: string, spans: readonly { from: number; to: number }[], pieces: readonly string[], gone: readonly string[] = []): { ops: Op[]; after: Record<string, string[]> } {
  const comp = ctx.doc.compositions[ctx.compId], layer = comp.layers[lid], ops: Op[] = [], after: Record<string, string[]> = {};
  const others = linkedIds(comp, lid).filter((id) => id !== lid && !gone.includes(id));
  if (!others.length) return { ops, after };
  const at = (...path: string[]) => pointer('compositions', ctx.compId, 'layers', ...path);
  const used = new Set(Object.values(comp.layers).map((l) => l.link)), taken: Record<string, unknown> = { ...comp.layers, ...Object.fromEntries(pieces.map((id) => [id, 1])) };
  // a link of its own for each piece after the first
  const links = pieces.map((id, i) => {
    if (!i) return layer.link!;
    let n = 1;
    while (used.has(`k${n}`)) n++;
    used.add(`k${n}`);
    ops.push({ op: 'add', path: at(id, 'link'), value: `k${n}` });
    return `k${n}`;
  });
  const lead = clockOf(layer, comp.duration);
  for (const m of others) {
    const l = comp.layers[m], own = clockOf(l, comp.duration), same = Math.abs(own.lin - lead.lin) < 1e-3 && Math.abs(own.lout - lead.lout) < 1e-3;
    let cursor = lead.lin, kept = false;
    after[m] = [];
    spans.forEach((s, i) => {
      // the span in composition time before the cut, and how far it moves
      const a0 = lead.lin + (s.from - lead.start) / lead.rate, b0 = lead.lin + (s.to - lead.start) / lead.rate, shift = cursor - a0;
      cursor += b0 - a0;
      // a clip with ends of its own (a sound heard before its picture) keeps what goes past the picture's
      const a = same ? a0 : !i && a0 - lead.lin < 1e-3 ? own.lin : Math.max(own.lin, a0), b = same ? b0 : i === spans.length - 1 && lead.lout - b0 < 1e-3 ? own.lout : Math.min(own.lout, b0);
      if (b - a < 1e-3) return;
      const start = r(own.start + (a - own.lin) * own.rate);
      if (!kept) {
        ops.push({ op: 'add', path: at(m, 'in'), value: r(a + shift) }, { op: 'add', path: at(m, 'out'), value: r(b + shift) }, { op: 'add', path: at(m, 'props', 'start'), value: start }, { op: 'add', path: at(m, 'link'), value: links[i] });
      } else {
        const id = freshId(taken, `${m}-${i + 1}`);
        taken[id] = 1;
        after[m].push(id);
        ops.push({ op: 'add', path: at(id), value: { ...structuredClone(l), name: `${l.name ?? m} · ${i + 1}`, in: r(a + shift), out: r(b + shift), link: links[i], props: { ...l.props, start } } });
      }
      kept = true;
    });
  }
  return { ops, after };
}
