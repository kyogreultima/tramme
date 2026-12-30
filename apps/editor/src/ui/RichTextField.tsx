// The text layer's text in several styles (plan I3): typed as plain words, a passage chosen in it set in bold,
// italic, a colour or a highlight by the buttons above it; what is typed keeps the runs around it. With the
// setting on, **bold**, _italic_ and ==highlight== typed in the text become runs when it is left.

import { useRef, useState } from 'preact/hooks';
import { editRuns, isRuns, plainText, quickStyle, styleOf, styleRuns, type RichText, type TextRunStyle } from '@tramme/core';
import { t } from '../i18n/index.ts';
import { prefs } from '../settings.ts';

export const HIGHLIGHT = '#FFE066';

/** what typing changed between two versions of a text: where, what went and what came */
export function changed(before: string, after: string): { from: number; to: number; insert: string } {
  let a = 0;
  while (a < before.length && a < after.length && before[a] === after[a]) a++;
  let b = 0;
  while (b < before.length - a && b < after.length - a && before[before.length - 1 - b] === after[after.length - 1 - b]) b++;
  return { from: a, to: before.length - b, insert: after.slice(a, after.length - b) };
}

/** a run's style as the preview line shows it */
const look = (st: TextRunStyle | undefined) => ({
  ...(st?.weight ? { fontWeight: st.weight } : {}), ...(st?.italic ? { fontStyle: 'italic' } : {}),
  ...(typeof st?.color === 'string' ? { color: st.color } : {}), ...(typeof st?.box === 'string' ? { background: st.box, color: typeof st?.color === 'string' ? st.color : '#111' } : {}),
  ...(st?.shift ? { verticalAlign: st.shift > 0 ? 'super' : 'sub' } : {}), ...(st?.size && st.size !== 1 ? { fontSize: `${Math.round(st.size * 100)}%` } : {}),
});

/**
 * The buttons that style the chosen passage of a text (plan I3), shared by the inspector's field and the text written
 * in the picture (plan K6): bold, italic, a highlight, a colour, no style. They keep the focus where the text is.
 */
export function RichTools({ apply, class: cls = '', style }: { apply: (patch: (st: TextRunStyle) => Partial<Record<keyof TextRunStyle, unknown>> | null) => void; class?: string; style?: Record<string, string | number> }) {
  const keep = (e: MouseEvent) => e.preventDefault();
  return (
    <div class={`rich-tools ${cls}`} style={style} role="toolbar" aria-label={t('richText.tools')} onPointerDown={(e) => e.stopPropagation()}>
      <button class="btn sm rich-bold" title={t('richText.boldHint')} onMouseDown={keep} onClick={() => apply((st) => ({ weight: (st.weight ?? 0) >= 600 ? undefined : 700 }))}><b>{t('richText.bold')}</b></button>
      <button class="btn sm rich-italic" title={t('richText.italicHint')} onMouseDown={keep} onClick={() => apply((st) => ({ italic: st.italic ? undefined : true }))}><i>{t('richText.italic')}</i></button>
      <button class="btn sm rich-highlight" title={t('richText.highlightHint')} onMouseDown={keep} onClick={() => apply((st) => ({ box: st.box ? undefined : HIGHLIGHT }))}>{t('richText.highlight')}</button>
      <label class="btn sm rich-color" title={t('richText.colorHint')} onMouseDown={(e) => { if ((e.target as HTMLElement).tagName !== 'INPUT') e.preventDefault(); }}>
        {t('richText.color')}
        <input type="color" value="#E5402A" onChange={(e) => { const c = (e.target as HTMLInputElement).value.toUpperCase(); apply(() => ({ color: c })); }} />
      </label>
      <button class="btn sm rich-clear" title={t('richText.clearHint')} onMouseDown={keep} onClick={() => apply(() => null)}>{t('richText.clear')}</button>
    </div>
  );
}

/** onDraft: the words as they are typed, before Enter or leaving the field: the picture follows them, and a tab closed meanwhile keeps them (plan S13.2) */
export function RichTextField({ value, onCommit, onDraft, onCancel }: { value: unknown; onCommit: (v: RichText) => void; onDraft?: (v: RichText) => void; onCancel?: () => void }) {
  const [draft, setDraft] = useState<RichText | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const cur: RichText = draft ?? (isRuns(value) ? value : plainText(value));
  const words = plainText(cur);
  // Enter then the blur it causes: one commit, not two (each would be its own undo)
  const handled = useRef<RichText | null>(null);
  const dropped = useRef(false);
  const done = () => {
    // Escape gave the words up: the blur that follows commits nothing
    if (draft === null || handled.current === draft || dropped.current) { dropped.current = false; return; }
    handled.current = draft;
    // typed marks made into runs, when asked for (a text already in runs is left as typed)
    const out = prefs.peek().quickMarks && typeof draft === 'string' ? quickStyle(draft, { highlight: HIGHLIGHT }) : draft;
    setDraft(null);
    // drafted as typed, the value shown is already the typed one: what was typed is committed all the same
    if (onDraft || JSON.stringify(out) !== JSON.stringify(value)) onCommit(out);
  };
  /** the chosen passage, or nothing chosen */
  const chosen = (): [number, number] | null => { const el = area.current; return el && el.selectionEnd > el.selectionStart ? [el.selectionStart, el.selectionEnd] : null; };
  const apply = (patch: (st: TextRunStyle) => Partial<Record<keyof TextRunStyle, unknown>> | null) => {
    const range = chosen();
    if (!range) return;
    const next = styleRuns(cur, range[0], range[1], patch(styleOf(cur, range[0], range[1])));
    setDraft(null);
    onCommit(next);
    // the same passage stays chosen, to lay another style on it
    requestAnimationFrame(() => { area.current?.focus(); area.current?.setSelectionRange(range[0], range[1]); });
  };
  return (
    <div class="rich-text">
      <RichTools apply={apply} />
      <div class="field area">
        <textarea ref={area} value={words} spellcheck={false} rows={2}
          onInput={(e) => { handled.current = null; dropped.current = false; const next = (e.target as HTMLTextAreaElement).value, c = changed(words, next), edited = editRuns(cur, c.from, c.to, c.insert); setDraft(edited); onDraft?.(edited); }}
          onBlur={done}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); done(); (e.target as HTMLElement).blur(); }
            if (e.key === 'Escape') { dropped.current = true; setDraft(null); onCancel?.(); (e.target as HTMLElement).blur(); }
          }} />
      </div>
      {isRuns(cur) && <div class="rich-preview" aria-hidden="true">{cur.map((r, i) => <span key={i} style={look(r.style)}>{r.text}</span>)}</div>}
    </div>
  );
}
