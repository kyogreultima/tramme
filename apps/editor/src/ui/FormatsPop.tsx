// "Make formats" (plan S5.3): the formats of the film open beside it, each with what goes past its frame, and the ones it
// has not yet made in one step. A format is a composition linked to the film (plan S5.2): its texts and pictures are the
// film's, its places its own. Exporting all of them at once is "One file per format" in the export's panel (plan D14).

import { coverOpen } from './CoverDialog.tsx';
import { openCompare } from './CoverCompare.tsx';
import { useEffect, useState } from 'preact/hooks';
import { applyOps, type Op } from '@tramme/core';
import { familyOf } from '../format-links.ts';
import { FILM_SHAPES, formatIssues, formatOps, type FormatIssue } from '../film-formats.ts';
import { t } from '../i18n/index.ts';
import { openReadings } from '../readings.ts';
import { commit, S, select, toast } from '../state.ts';
import { Popover } from './controls.tsx';
import { Icon } from './icons.tsx';

/** what the checks of a format say, in words */
function issuesText(list: FormatIssue[]): string {
  const n = (k: FormatIssue['kind']) => list.filter((x) => x.kind === k).length;
  const out: string[] = [];
  if (n('text-cut')) out.push(t('formats.cut', { n: n('text-cut') }));
  if (n('text-unsafe')) out.push(t('formats.unsafe', { n: n('text-unsafe') }));
  if (n('text-small')) out.push(t('formats.small', { n: n('text-small') }));
  if (n('face-out')) out.push(t('formats.faces', { n: n('face-out') }));
  return out.join(' · ');
}

/** the analyses the checks and the placing read (where people are in the pictures) */
const readings = () => openReadings();

export function FormatsPop({ anchor, onClose }: { anchor: HTMLElement; onClose: () => void }) {
  const doc = S.doc.value, compId = S.compId.value;
  const family = familyOf(doc, compId), comps = family.length ? family : [compId];
  const have = (w: number, h: number) => comps.some((id) => doc.compositions[id]?.width === w && doc.compositions[id]?.height === h);
  const missing = FILM_SHAPES.filter((s) => !have(s.width, s.height));
  const [wanted, setWanted] = useState<Set<string>>(new Set());
  const [issues, setIssues] = useState<Record<string, FormatIssue[]>>({});
  const [busy, setBusy] = useState(false);
  // what goes past each format, read again after each change of the document
  useEffect(() => {
    let live = true;
    void readings().then((data) => {
      const out: Record<string, FormatIssue[]> = {};
      for (const id of comps) { try { out[id] = formatIssues(S.doc.peek(), S.registry.peek(), id, data); } catch { out[id] = []; } }
      if (live) setIssues(out);
    }, () => {});
    return () => { live = false; };
  }, [S.version.value, comps.join('|')]);

  const make = async () => {
    if (!wanted.size) return;
    setBusy(true);
    try {
      const data = await readings();
      // the film each format is placed from: the one open, or the film it is a format of
      let next = S.doc.peek();
      const from = next.compositions[compId].linked ?? compId, ops: Op[] = [], made: string[] = [];
      for (const s of FILM_SHAPES.filter((x) => wanted.has(x.id))) {
        const r = formatOps(next, S.registry.peek(), from, s.width, s.height, data);
        ops.push(...r.ops);
        next = applyOps(next, r.ops).doc;
        made.push(s.id);
      }
      if (commit(t('formats.made', { list: made.join(', ') }), ops)) {
        toast(t('formats.madeToast', { n: made.length }), 'info', 6000);
        setWanted(new Set());
      }
    } catch (x) { toast((x as Error).message, 'error'); }
    setBusy(false);
  };

  return (
    <Popover anchor={anchor} onClose={onClose} class="formats-pop" align="right">
      <div style={{ fontWeight: 600 }}>{t('formats.title')}</div>
      <div class="faint" style={{ fontSize: 11 }}>{t('formats.hint')}</div>
      <div class="formats-list" data-formats-list>
        {comps.map((id) => {
          const c = doc.compositions[id], said = issues[id] ? issuesText(issues[id]) : '';
          return (
            <button key={id} class={`formats-row${id === compId ? ' on' : ''}`} data-format-comp={id} aria-current={id === compId ? 'true' : undefined}
              onClick={() => { S.compId.value = id; select([]); }}>
              <span class="formats-name">{c.name}</span>
              <span class="faint mono">{c.width}×{c.height}</span>
              <span class={`formats-said${said ? ' warn' : ''}`} data-format-issues={issues[id]?.length ?? ''}>{issues[id] ? said || t('formats.fine') : '…'}</span>
            </button>
          );
        })}
      </div>
      {missing.length > 0 && <>
        <div style={{ fontWeight: 600, marginTop: 8 }}>{t('formats.makeIn')}</div>
        <div class="chips" role="group" aria-label={t('formats.makeIn')}>
          {missing.map((s) => (
            <button key={s.id} class={`chip${wanted.has(s.id) ? ' on' : ''}`} aria-pressed={wanted.has(s.id)} data-format-shape={s.id}
              onClick={() => setWanted((had) => { const n = new Set(had); if (n.has(s.id)) n.delete(s.id); else n.add(s.id); return n; })}>{s.id}</button>
          ))}
        </div>
        <button class="btn sm primary" data-make-formats disabled={busy || !wanted.size} onClick={() => void make()}><Icon name="copy" />{t('formats.make', { n: wanted.size })}</button>
      </>}
      <div style={{ fontWeight: 600, marginTop: 8 }}>{t('coverc.section')}</div>
      <div class="chips">
        <button class="btn sm" data-formats-cover onClick={() => { onClose(); coverOpen.value = true; }}><Icon name="image" />{t('cover.title')}</button>
        {Object.values(doc.compositions).some((x) => x.cover === (doc.compositions[compId].cover ?? doc.compositions[compId].linked ?? compId)) && <button class="btn sm" data-formats-compare onClick={() => { onClose(); openCompare(); }}>{t('coverc.title')}</button>}
      </div>
    </Popover>
  );
}
