// Writing in the picture (plan K6): a double click on a text puts a real field over it, in its font, size, spacing,
// colour, scale and turn, the layer hidden while it is typed in. The caret, choosing, new lines, the browser's
// spelling and input methods (Japanese, Chinese) and emojis are the field's own; the passage chosen takes a style from
// the buttons above it (plan I3.4). Escape, or a click away, keeps what was typed, in one change.

import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { editRuns, isRuns, plainText, styleOf, styleRuns, type RichText } from '@tramme/core';
import { t } from '../i18n/index.ts';
import { cancelDraft, commit, draft, S } from '../state.ts';
import { changed, RichTools } from './RichTextField.tsx';
import type { Geo } from './geometry.ts';

export interface Writing { id: string; compId: string }

/** the text field over a text layer, while it is written in */
export function TextInPicture({ w, geo, scale, path, onDone }: { w: Writing; geo: Geo; scale: number; path: string; onDone: () => void }) {
  const doc = S.doc.peek(), layer = doc.compositions[w.compId]?.layers[w.id];
  const start: RichText = isRuns(layer?.props?.text) ? layer!.props!.text as RichText : plainText(layer?.props?.text ?? '');
  const [value, setValue] = useState<RichText>(start);
  const area = useRef<HTMLTextAreaElement>(null);
  const kept = useRef(false);
  const words = plainText(value);
  // the layer unseen while it is written in (a draft: never in the document; still there, so its place is known), the field focused with all chosen
  // before the page is painted, so the first key typed already lands in it
  useLayoutEffect(() => {
    const lp = path.replace(/\/props\/text$/, '');
    draft(layer?.transform ? [{ op: 'add', path: `${lp}/transform/opacity`, value: 0 }] : [{ op: 'add', path: `${lp}/transform`, value: { opacity: 0 } }]);
    const el = area.current;
    if (el) { el.focus(); el.select(); }
    return () => { if (!kept.current) cancelDraft(); };
  }, []);
  const keep = () => {
    if (kept.current) return;
    kept.current = true;
    cancelDraft();
    if (JSON.stringify(value) !== JSON.stringify(start)) commit(t('viewport.writeText'), [{ op: 'replace', path, value }]);
    onDone();
  };
  /** a style laid on the chosen passage: kept in the field, written when the writing ends */
  const apply = (patch: Parameters<Parameters<typeof RichTools>[0]['apply']>[0]) => {
    const el = area.current;
    if (!el || el.selectionEnd <= el.selectionStart) return;
    const [a, b] = [el.selectionStart, el.selectionEnd];
    setValue(styleRuns(value, a, b, patch(styleOf(value, a, b))));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a, b); });
  };
  const p = (layer?.props ?? {}) as Record<string, unknown>, L = geo.layer.props as Record<string, unknown>;
  const size = Number(L.size) || 64, font = typeof L.font === 'string' ? doc.assets[L.font]?.family || L.font : null;
  const m = geo.matrix, b = geo.bounds;
  const color = typeof L.color === 'string' ? L.color : '#FFFFFF';
  const align = (L.align as string) === 'center' || (L.align as string) === 'right' ? L.align as string : 'left';
  // where the buttons go: above the field's highest corner, on the screen's axes
  const tops = [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]].map(([x, y]) => [(m.a * x + m.c * y + m.e) * scale, (m.b * x + m.d * y + m.f) * scale]);
  const toolsAt = { left: Math.min(...tops.map((q) => q[0])), top: Math.min(...tops.map((q) => q[1])) - 40 };
  return (
    <>
      <RichTools apply={apply} class="in-picture" style={{ left: toolsAt.left, top: toolsAt.top }} />
      <textarea
        ref={area} class="text-in-picture" spellcheck={true} aria-label={t('viewport.writeText')} value={words}
        style={{
          transform: `matrix(${m.a * scale}, ${m.b * scale}, ${m.c * scale}, ${m.d * scale}, ${m.e * scale}, ${m.f * scale}) translate(${b.x}px, ${b.y}px)`,
          minWidth: `${Math.max(b.w, size)}px`, minHeight: `${b.h}px`, ...(typeof p.width === 'number' && p.width > 0 ? { width: `${b.w}px`, whiteSpace: 'pre-wrap' } : {}),
          font: `${L.italic ? 'italic ' : ''}${Math.round(Number(L.weight) || 400)} ${size}px ${font ? `"${font}", ` : ''}sans-serif`,
          letterSpacing: `${(Number(L.tracking) || 0) * size}px`, lineHeight: String(Number(L.lineHeight) || 1.2), color, textAlign: align as 'left',
        }}
        onPointerDown={(e) => e.stopPropagation()}
        onInput={(e) => { const next = (e.target as HTMLTextAreaElement).value, c = changed(words, next); setValue(editRuns(value, c.from, c.to, c.insert)); }}
        onBlur={(e) => { if ((e.relatedTarget as HTMLElement | null)?.closest('.rich-tools.in-picture')) return; keep(); }}
        onKeyDown={(e) => {
          e.stopPropagation();
          // an input method composing a word keeps its keys
          if (e.isComposing) return;
          if (e.key === 'Escape') { e.preventDefault(); keep(); }
        }} />
    </>
  );
}
