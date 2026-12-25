// "Convert to paths" (plan I7): a text layer replaced by its letters as shapes, read from its font file, where
// the preview draws them, with the text's time, transform, effects and colour. One shape per letter (in a
// group named after the text) or one path with every letter. The font reader is loaded only when asked.

import { fontAxes, pointer, type Host, type Layer, type Op, type PathValue, type Registry, type TrammeDoc } from '@tramme/core';
import { laidText } from '@tramme/nodes';
import { editorEvaluator } from './evaluator.ts';
import { freshId } from './model.ts';

export type PathsMode = 'letters' | 'one';
/** variable: a variable font drawn at another style than its own, which the letters read from the file do not follow */
export type PathsResult = { ops: Op[]; select: string; note?: 'variable' } | { error: 'font' | 'unreadable' | 'empty' };

/** the bytes of a font asset, read where the document finds it */
export async function fontBytes(doc: TrammeDoc, docUrl: string, asset: string): Promise<Uint8Array | null> {
  const src = doc.assets[asset]?.src;
  if (!src) return null;
  try { const r = await fetch(new URL(src, new URL(docUrl, location.href))); return r.ok ? new Uint8Array(await r.arrayBuffer()) : null; } catch { return null; }
}

/**
 * The ops that put a text layer's letters, as paths, in its place (the same id, its place in the list kept), as
 * the text stands at `time`; or why it cannot: no font file, a file the reader cannot read, nothing to draw.
 */
export async function textToPathsOps(doc: TrammeDoc, compId: string, id: string, time: number, reg: Registry, mode: PathsMode, read: (asset: string) => Promise<Uint8Array | null>, host?: Host): Promise<PathsResult> {
  const c = doc.compositions[compId], layer = c?.layers[id];
  if (!layer || layer.type !== 'text') return { error: 'empty' };
  const p = editorEvaluator(doc, reg).layerAt(id, time, compId).props as Record<string, any>;
  if (!p.font) return { error: 'font' };
  const data = await read(p.font);
  if (!data) return { error: 'unreadable' };
  const { textToPaths, onePath } = await import('@tramme/interop/text-paths');
  const laid = laidText(p as never, host);
  const letters = textToPaths(data, laid.lines, { size: laid.size, tracking: p.tracking ?? 0, baseline: p.baseline });
  if (!letters) return { error: 'unreadable' };
  if (!letters.length) return { error: 'empty' };
  // the text's paint on every shape: its fill, its outline as it draws it (behind the letters, half shows)
  const stroke = typeof p.stroke === 'string' || (p.stroke && typeof p.stroke === 'object') ? { stroke: p.stroke, strokeWidth: Math.max(0, Number(p.strokeWidth) || 0) } : {};
  const paint = { fill: p.color ?? '#FFFFFF', ...stroke };
  const keep = { name: layer.name ?? id, ...(layer.in !== undefined ? { in: layer.in } : {}), ...(layer.out !== undefined ? { out: layer.out } : {}), ...(layer.transform ? { transform: layer.transform } : {}), ...(layer.effects ? { effects: layer.effects } : {}), ...(layer.blend ? { blend: layer.blend } : {}), ...(layer.track ? { track: layer.track } : {}) } as Partial<Layer>;
  const at = pointer('compositions', compId, 'layers', id);
  // the file's outlines are its default style: a weight, an optical size or an axis that differs is not followed
  const axes = fontAxes(data), differs = axes.some((a) => (a.tag === 'wght' ? Math.round(p.weight) !== a.default : a.tag === 'opsz' ? Math.min(a.max, Math.max(a.min, p.opsz ?? laid.size)) !== a.default : a.tag === 'wdth' ? p.wdth != null && p.wdth !== a.default : p.axes?.[a.tag] != null));
  const note = differs ? { note: 'variable' as const } : {};
  if (mode === 'one') {
    const path = onePath(letters.flatMap((x) => x.contours)) as PathValue;
    return { ops: [{ op: 'replace', path: at, value: { ...keep, type: 'shape.path', props: { path, ...paint } } }], select: id, ...note };
  }
  const taken: Record<string, unknown> = { ...c.layers }, kids: string[] = [], ops: Op[] = [];
  for (const x of letters) {
    const kid = freshId(taken, `${id}-${/[A-Za-z0-9]/.test(x.text) ? x.text : 'letter'}`);
    taken[kid] = 1; kids.push(kid);
    ops.push({ op: 'add', path: pointer('compositions', compId, 'layers', kid), value: { type: 'shape.path', name: x.text || 'Letter', transform: { position: [0, 0] }, props: { path: onePath(x.contours), ...paint } } });
  }
  ops.push({ op: 'replace', path: at, value: { ...keep, type: 'group', children: kids } });
  return { ops, select: id, ...note };
}
