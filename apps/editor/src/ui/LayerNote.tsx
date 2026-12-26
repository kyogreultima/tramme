// A note kept on a layer (plan L9), written in a small box opened from the layer's menu.

import { signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { t } from '../i18n/index.ts';
import { commit, S } from '../state.ts';
import { layersFieldOps } from '../tidy.ts';

const noteFor = signal<{ id: string; x: number; y: number } | null>(null);
export const openLayerNote = (id: string, at: { clientX: number; clientY: number }) => { noteFor.value = { id, x: at.clientX, y: at.clientY }; };

export function LayerNoteBox() {
  const open = noteFor.value, ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { ref.current?.focus(); }, [open?.id]);
  if (!open) return null;
  const compId = S.compId.peek(), l = S.doc.value.compositions[compId]?.layers[open.id];
  if (!l) return null;
  const save = (text: string) => {
    noteFor.value = null;
    const c = S.doc.peek().compositions[compId], ops = layersFieldOps(c, compId, [open.id], 'note', text);
    if (ops.length) commit(t('tidy.note'), ops);
  };
  const x = Math.max(8, Math.min(open.x, innerWidth - 288)), y = Math.max(8, Math.min(open.y, innerHeight - 180));
  return (
    <div class="layer-note" role="dialog" aria-label={t('tidy.note')} style={{ left: x, top: y }}>
      <div class="layer-note-head">{t('tidy.noteOn', { name: l.name ?? open.id })}</div>
      <textarea ref={ref} class="input" rows={4} defaultValue={l.note ?? ''} placeholder={t('tidy.notePlaceholder')}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') noteFor.value = null; if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save((e.target as HTMLTextAreaElement).value); }}
        onBlur={(e) => save((e.target as HTMLTextAreaElement).value)} />
    </div>
  );
}
