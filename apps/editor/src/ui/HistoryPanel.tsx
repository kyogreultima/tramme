// The gestures of the session in a panel (plan L15): the list of their names, the assistant's grouped by its message;
// going back to any of them, comparing it with now (the frame at the playhead, then and now) and keeping it as a version.

import { useEffect, useState } from 'preact/hooks';
import type { TrammeDoc } from '@tramme/core';
import { t } from '../i18n/index.ts';
import { goToHistory, historyDocAt, historyList, S, toast } from '../state.ts';
import { fileProject, sameFileProject } from '../files.ts';
import { addVersion } from '../versions.ts';
import { Stills } from '../frames.ts';
import { Popover } from './controls.tsx';
import { Icon } from './icons.tsx';

/** the rows of the list: each gesture, and a heading before the gestures one message of the assistant made */
export function historyRows(list: { label: string; source?: string; done: boolean }[]): ({ kind: 'group'; id: string } | { kind: 'gesture'; index: number; label: string; done: boolean; ai: boolean })[] {
  const out: ReturnType<typeof historyRows> = [];
  let group: string | null = null;
  list.forEach((g, i) => {
    const ai = g.source?.startsWith('ai') ? g.source : null;
    if (ai && ai !== group) out.push({ kind: 'group', id: ai });
    group = ai;
    out.push({ kind: 'gesture', index: i, label: g.label, done: g.done, ai: !!ai });
  });
  return out;
}

let stills: Stills | null = null;

export function HistoryPop({ anchor, onClose }: { anchor: HTMLElement; onClose: () => void }) {
  const { list, position } = historyList.value;
  const [comparing, setComparing] = useState<number | null>(null);
  const rows = historyRows(list);
  const keep = async (n: number) => {
    const project = fileProject();
    try {
      await addVersion(project, historyDocAt(n) as TrammeDoc, n ? list[n - 1].label : t('history.start'));
      if (sameFileProject(project)) toast(t('history.kept'), 'info', 2500);
    } catch (e) { toast((e as Error).message, 'error'); }
  };
  return (
    <Popover anchor={anchor} onClose={onClose} class="history-pop" align="right">
      <div class="history-head">{t('history.title')}</div>
      {comparing !== null && <Compare n={comparing} onClose={() => setComparing(null)} />}
      <div class="history-rows" role="list">
        <HistoryRow n={0} label={t('history.start')} here={position === 0} done onGo={() => goToHistory(0)} onCompare={() => setComparing(0)} onKeep={() => void keep(0)} />
        {rows.map((r) => r.kind === 'group'
          ? <div key={`g${r.id}`} class="history-group"><Icon name="chat" size={12} />{t('history.assistant')}</div>
          : <HistoryRow key={r.index} n={r.index + 1} label={r.label} here={position === r.index + 1} done={r.done} indent={r.ai} onGo={() => goToHistory(r.index + 1)} onCompare={() => setComparing(r.index + 1)} onKeep={() => void keep(r.index + 1)} />)}
        {!list.length && <p class="muted">{t('history.empty')}</p>}
      </div>
    </Popover>
  );
}

function HistoryRow({ n, label, here, done, indent, onGo, onCompare, onKeep }: { n: number; label: string; here: boolean; done: boolean; indent?: boolean; onGo: () => void; onCompare: () => void; onKeep: () => void }) {
  return (
    <div class={`history-row${here ? ' here' : ''}${done ? '' : ' undone'}${indent ? ' indent' : ''}`} role="listitem" data-history-row={n}>
      <button class="history-go" title={t('history.goTo')} onClick={onGo}>{here && <Icon name="next" size={10} />}<span>{label}</span></button>
      <button class="icon-btn xs" title={t('history.compare')} aria-label={t('history.compare')} data-compare onClick={onCompare}><Icon name="eye" size={12} /></button>
      <button class="icon-btn xs" title={t('history.keep')} aria-label={t('history.keep')} data-keep onClick={onKeep}><Icon name="star" size={12} /></button>
    </div>
  );
}

/** the frame at the playhead as it was after gesture `n`, beside the frame now */
function Compare({ n, onClose }: { n: number; onClose: () => void }) {
  const [pics, setPics] = useState<[string, string] | null>(null);
  useEffect(() => {
    let live = true;
    const then = historyDocAt(n) as TrammeDoc, now = S.doc.peek(), compId = S.compId.peek(), time = S.time.peek();
    stills ??= new Stills();
    void (async () => {
      try {
        const id = then.compositions[compId] ? compId : then.root;
        const a = await stills!.still(then, Math.min(time, then.compositions[id].duration), id, 320, 0.8);
        const b = await stills!.still(now, time, compId, 320, 0.8);
        if (live) setPics([a, b]);
      } catch { if (live) setPics(null); }
    })();
    return () => { live = false; };
  }, [n]);
  return (
    <div class="history-compare" data-history-compare>
      <div class="history-compare-pics">
        <figure><figcaption>{t('history.then')}</figcaption>{pics ? <img src={pics[0]} alt="" /> : <div class="muted">…</div>}</figure>
        <figure><figcaption>{t('history.now')}</figcaption>{pics ? <img src={pics[1]} alt="" /> : <div class="muted">…</div>}</figure>
      </div>
      <button class="btn sm" onClick={onClose}>{t('common.close')}</button>
    </div>
  );
}
