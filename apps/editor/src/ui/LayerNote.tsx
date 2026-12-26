// A small box to write a line or a note, opened where the pointer is (plan L9): a layer's note, a name for a series.

import { signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { t } from '../i18n/index.ts';
import { commit, S } from '../state.ts';
import { layersFieldOps } from '../tidy.ts';

interface TextBox { title: string; value: string; placeholder?: string; multiline?: boolean; x: number; y: number; done: (text: string) => void }
const box = signal<TextBox | null>(null);

/** a box asking for a text: `done` gets what is written on Enter (Ctrl+Enter for a note) or when leaving it; Escape gives up */
export function openTextBox(at: { clientX: number; clientY: number }, opts: Omit<TextBox, 'x' | 'y'>) { box.value = { ...opts, x: at.clientX, y: at.clientY }; }

/** the note of a layer, written in the box */
export function openLayerNote(id: string, at: { clientX: number; clientY: number }) {
  const compId = S.compId.peek(), l = S.doc.peek().compositions[compId]?.layers[id];
  if (!l) return;
  openTextBox(at, {
    title: t('tidy.noteOn', { name: l.name ?? id }), value: l.note ?? '', placeholder: t('tidy.notePlaceholder'), multiline: true,
    done: (text) => { const ops = layersFieldOps(S.doc.peek().compositions[compId], compId, [id], 'note', text); if (ops.length) commit(t('tidy.note'), ops); },
  });
}

export function TextBoxHost() {
  const open = box.value, ref = useRef<HTMLTextAreaElement & HTMLInputElement>(null), ended = useRef(false);
  useEffect(() => { ended.current = false; ref.current?.focus(); ref.current?.select(); }, [open]);
  if (!open) return null;
  const end = (text: string | null) => { if (ended.current) return; ended.current = true; box.value = null; if (text !== null) open.done(text); };
  const keys = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape') end(null);
    if (e.key === 'Enter' && (!open.multiline || e.ctrlKey || e.metaKey)) { e.preventDefault(); end((e.target as HTMLInputElement).value); }
  };
  const x = Math.max(8, Math.min(open.x, innerWidth - 288)), y = Math.max(8, Math.min(open.y, innerHeight - 180));
  return (
    <div class="layer-note" role="dialog" aria-label={open.title} style={{ left: x, top: y }}>
      <div class="layer-note-head">{open.title}</div>
      {open.multiline
        ? <textarea ref={ref} class="input" rows={4} defaultValue={open.value} placeholder={open.placeholder} onKeyDown={keys} onBlur={(e) => end((e.target as HTMLTextAreaElement).value)} />
        : <input ref={ref} class="input" defaultValue={open.value} placeholder={open.placeholder} onKeyDown={keys} onBlur={(e) => end((e.target as HTMLInputElement).value)} />}
    </div>
  );
}
