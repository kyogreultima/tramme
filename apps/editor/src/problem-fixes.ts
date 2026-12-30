// "Fix" in the problems panel (plan R2.2), offered only when it is safe: a change that touches the one layer named,
// takes one step of undo, and that the checks, read again on the document as it would be, find gone without a new
// problem for that layer. Four kinds: a text hard to read (its colour to white or near black), a text past the safe
// zone (moved inside), a text on screen too briefly (kept longer), a text block past its box (shrunk to fit, plan I1).

import { applyOps, paintLuma, propPath, runChecks, safeArea, type Op, type QualityIssue, type Registry, type TrammeDoc } from '@tramme/core';
import { t } from './i18n/index.ts';
import { problemKey, type Problem } from './problems.ts';

export interface Fix { label: string; ops: Op[] }

/** the checks a fix is offered for, and what each changes */
export const FIXABLE = new Set(['text-contrast', 'a11y-contrast', 'safe-zone', 'text-time', 'a11y-duration', 'text-overflow']);
/** what a fix must not make worse for its layer */
const AROUND = ['text-contrast', 'safe-zone', 'text-time', 'text-overflow', 'text-overlap', 'text-size'];

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
const round = (x: number) => Math.round(x * 100) / 100;

/** where the problem's layer is and what it shows; null when the fix would reach past it (a layer inside a group or a nested composition) */
function layerOf(doc: TrammeDoc, compId: string, p: Problem) {
  const id = p.layers?.length === 1 ? p.layers[0] : null, c = doc.compositions[compId];
  const layer = id ? c?.layers[id] : undefined;
  if (!id || !layer || layer.locked || layer.type !== 'text') return null;
  return { id, c, layer };
}

/**
 * The changes that would fix the problem, the likeliest first; `boxAt` gives the layer's box on the picture at a
 * moment and moves it in its parent's space (the editor's own placing), for the safe zone.
 */
export function fixCandidates(doc: TrammeDoc, compId: string, p: Problem, place?: { box: (id: string, t: number) => { x: number; y: number; w: number; h: number } | null; move: (id: string, t: number, d: [number, number]) => Op[] }): Fix[] {
  const at = layerOf(doc, compId, p);
  if (!at || !FIXABLE.has(p.check)) return [];
  const { id, c, layer } = at, props = (layer.props ?? {}) as Record<string, unknown>;
  switch (p.check) {
    case 'text-contrast': case 'a11y-contrast': {
      // the colour opposite to the ink it has: a light text close to a light ground goes near black, and the other way
      const ink = paintLuma(props.color, doc.tokens) ?? 1;
      const white = { label: t('problemFixes.white'), ops: [{ op: props.color === undefined ? 'add' : 'replace', path: propPath(compId, id, 'color'), value: '#ffffff' } as Op] };
      const dark = { label: t('problemFixes.dark'), ops: [{ op: props.color === undefined ? 'add' : 'replace', path: propPath(compId, id, 'color'), value: '#111111' } as Op] };
      return ink > 0.5 ? [dark, white] : [white, dark];
    }
    case 'safe-zone': {
      if (!place || p.t === undefined) return [];
      const b = place.box(id, p.t), area = safeArea(c.width, c.height);
      if (!b || b.w > area.w || b.h > area.h) return [];
      const dx = b.x < area.x ? area.x - b.x : b.x + b.w > area.x + area.w ? area.x + area.w - (b.x + b.w) : 0;
      const dy = b.y < area.y ? area.y - b.y : b.y + b.h > area.y + area.h ? area.y + area.h - (b.y + b.h) : 0;
      // a pixel more, so it lands inside rather than on the line
      const ops = place.move(id, p.t, [dx + Math.sign(dx) * 2, dy + Math.sign(dy) * 2]);
      return ops.length ? [{ label: t('problemFixes.safe'), ops }] : [];
    }
    case 'text-time': case 'a11y-duration': {
      const text = typeof props.text === 'string' ? props.text : '', need = Math.max(0.6, 0.5 + 0.25 * words(text)) + 0.3;
      const from = layer.in ?? 0, to = layer.out ?? c.duration;
      if (to - from >= need) return [];
      // longer at its end, then earlier at its start, inside the composition
      const out = Math.min(c.duration, from + need), start = Math.max(0, out - need);
      const ops: Op[] = [{ op: layer.out === undefined ? 'add' : 'replace', path: `/compositions/${compId}/layers/${id}/out`, value: round(out) }];
      if (start < from) ops.push({ op: 'replace', path: `/compositions/${compId}/layers/${id}/in`, value: round(start) });
      return [{ label: t('problemFixes.time', { time: round(out - Math.min(start, from)).toFixed(1) }), ops }];
    }
    case 'text-overflow':
      return props.fit === 'shrink' ? [] : [{ label: t('problemFixes.shrink'), ops: [{ op: props.fit === undefined ? 'add' : 'replace', path: propPath(compId, id, 'fit'), value: 'shrink' }] }];
  }
  return [];
}

/** the problems a set of issues gives for one layer, by key */
const keysFor = (issues: QualityIssue[], id: string) => new Set(issues.filter((i) => i.severity === 'warning' && i.layers?.length === 1 && i.layers[0] === id).map(problemKey));

/**
 * The first candidate that the checks find safe: the problem gone, and no other problem of its layer that was not
 * there before. Null when none is (the person fixes it by hand).
 */
export async function safeFix(doc: TrammeDoc, registry: Registry, compId: string, p: Problem, candidates: Fix[], data: (id: string) => unknown = () => undefined): Promise<Fix | null> {
  if (!candidates.length) return null;
  const id = p.layers![0], only = [...new Set([...AROUND, p.check])];
  const before = keysFor(await runChecks(doc, registry, compId, { only, data }), id);
  for (const fix of candidates) {
    let next: TrammeDoc;
    try { next = applyOps(doc, fix.ops).doc; } catch { continue; }
    const after = keysFor(await runChecks(next, registry, compId, { only, data }), id);
    const fixed = ![...after].some((k) => k.startsWith(`${p.check}|`));
    const worse = [...after].some((k) => !before.has(k));
    if (fixed && !worse) return fix;
  }
  return null;
}
