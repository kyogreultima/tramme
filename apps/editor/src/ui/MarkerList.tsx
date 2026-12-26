// The list of markers (plan L8): every marker of the composition and of its clips, searched, gone to, renamed and noted
// in place; sent out as text or CSV, and markers taken from a CSV. Its name typed in the ruler, in place.

import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { m, t } from '../i18n/index.ts';
import { timecode, layerName } from '../model.ts';
import { commit, comp, S, setTime, toast } from '../state.ts';
import { findMarkers, markerRows, markersCsv, markersFromCsv, markersText, setMarkerOps } from '../markers.ts';
import { fileNameOf, Popover, saveTextFile } from './controls.tsx';
import { Icon } from './icons.tsx';

/** the names of the marker colours, in the order of MARKER_COLOURS */
export const MARKER_COLOUR_NAMES = [m('markers.pink'), m('markers.orange'), m('markers.yellow'), m('markers.green'), m('markers.teal'), m('markers.blue'), m('markers.violet'), m('markers.grey')];

/** the list, open (with the marker whose note to write first) or closed */
const listOpen = signal<{ focus?: string } | null>(null);
export const openMarkerList = (focus?: string) => { listOpen.value = { focus }; };

/** the timeline's button that opens the list */
export function MarkerListButton() {
  const ref = useRef<HTMLButtonElement>(null);
  const open = listOpen.value;
  return (
    <>
      <button ref={ref} class={`icon-btn xs marker-list-btn${open ? ' on' : ''}`} title={t('markers.list')} aria-label={t('markers.list')} onClick={() => { listOpen.value = open ? null : {}; }}><Icon name="marker" /></button>
      {open && ref.current && <Popover anchor={ref.current} onClose={() => { listOpen.value = null; }} class="marker-list"><MarkerList focus={open.focus} /></Popover>}
    </>
  );
}

function MarkerList({ focus }: { focus?: string }) {
  const c = comp.value, compId = S.compId.value, [query, setQuery] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const all = markerRows(c), rows = findMarkers(all, query);
  const set = (id: string, layer: string | undefined, label: string, patch: Parameters<typeof setMarkerOps>[3]) => commit(label, setMarkerOps(S.doc.peek().compositions[compId], compId, id, patch, layer));
  const take = async (f: File) => {
    const r = markersFromCsv(S.doc.peek().compositions[compId], compId, await f.text());
    if (r.ops.length) commit(t('markers.imported', { n: r.added }), r.ops);
    toast(r.skipped ? t('markers.importedSkipped', { n: r.added, skipped: r.skipped }) : t('markers.imported', { n: r.added }), 'info', 4000);
  };
  return (
    <div class="marker-list-body">
      <input class="input sm" type="search" placeholder={t('markers.search')} value={query} onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />
      <div class="marker-rows">
        {!rows.length && <p class="muted">{all.length ? t('markers.noneFound') : t('markers.empty')}</p>}
        {rows.map((r) => (
          <div key={`${r.layer ?? ''}|${r.id}`} class="marker-row" data-marker-row={r.id} style={r.color ? { '--mk': r.color } : {}}>
            <button class="mk-time mono" title={t('timeline.goToMarker')} onClick={() => { S.playing.value = false; setTime(r.at); }}><i class="mk-dot" />{timecode(r.at, c.fps)}</button>
            <input class="input sm mk-label" value={r.label ?? ''} placeholder={r.id} aria-label={t('markers.rename')}
              onChange={(e) => set(r.id, r.layer, t('markers.rename'), { label: (e.target as HTMLInputElement).value })} />
            {r.layer && <span class="mk-clip muted" title={t('markers.onClip')}>{layerName(r.layer, c.layers[r.layer])}</span>}
            <input class="input sm mk-note" value={r.note ?? ''} placeholder={t('markers.notePlaceholder')} aria-label={t('markers.note')} autoFocus={focus === r.id}
              onChange={(e) => set(r.id, r.layer, t('markers.note'), { note: (e.target as HTMLInputElement).value })} />
          </div>
        ))}
      </div>
      <div class="marker-actions">
        <button class="btn sm" disabled={!rows.length} onClick={() => { void navigator.clipboard?.writeText(markersText(rows, c.fps)).then(() => toast(t('markers.copied', { n: rows.length }), 'info', 1500)).catch(() => {}); }}>{t('markers.copyText')}</button>
        <button class="btn sm" disabled={!rows.length} onClick={() => saveTextFile(`${fileNameOf(S.doc.peek().meta.title, 'markers')}-markers.csv`, markersCsv(rows), 'text/csv')}>{t('markers.exportCsv')}</button>
        <button class="btn sm" onClick={() => file.current?.click()}>{t('markers.importCsv')}</button>
        <input ref={file} type="file" accept=".csv,text/csv,text/plain" hidden onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) void take(f); (e.target as HTMLInputElement).value = ''; }} />
      </div>
    </div>
  );
}

/** a marker's name typed in place: Enter or leaving keeps it, Escape gives it up (null) */
export function MarkerName({ value, onDone }: { value: string; onDone: (v: string | null) => void }) {
  const ref = useRef<HTMLInputElement>(null), done = useRef(false);
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  const end = (v: string | null) => { if (done.current) return; done.current = true; onDone(v); };
  return <input ref={ref} class="mk-rename" value={value} aria-label={t('markers.rename')}
    onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}
    onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') end((e.target as HTMLInputElement).value.trim()); if (e.key === 'Escape') end(null); }}
    onBlur={(e) => end((e.target as HTMLInputElement).value.trim())} />;
}
