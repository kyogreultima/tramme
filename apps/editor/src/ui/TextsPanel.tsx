// The Texts panel (plan I15): every text of the film in one list, with a picture of its moment, its time and its
// layer; each one edited where it stands, with the browser's spelling check; a search and replace over all of them
// (its case, whole words) in one undo; the texts on screen too briefly or out of the frame flagged; the list sent
// out as a CSV for a reading or a translation, and taken back.

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { isTranscript, type QualityIssue, type ToolContext, type Transcript } from '@tramme/core';
import { api } from '../api.ts';
import { filmTexts, findTexts, replaceTexts, setTextOps, textChangeOps, textsCsv, textsFromCsv, type FilmText } from '../film-texts.ts';
import { t } from '../i18n/index.ts';
import { qualityChecksOf } from '../isolated-checks.ts';
import { timecode } from '../model.ts';
import { preview } from '../preview.ts';
import { commit, S, select, toast } from '../state.ts';
import { readJson } from './CaptionsEditor.tsx';
import { Icon } from './icons.tsx';

/** the checks whose findings a text's row shows */
const FLAGGED = new Set(['text-time', 'safe-zone', 'text-fields']);

/** small pictures of the film's moments, one at a time (each a frame drawn by the preview), kept while the film is the same */
const thumbs = new Map<string, Promise<string | null>>();
let queue: Promise<unknown> = Promise.resolve();
function thumbAt(t: number, version: unknown): Promise<string | null> {
  const key = `${t.toFixed(2)}|${String(version)}`;
  let p = thumbs.get(key);
  if (!p) {
    p = (queue = queue.then(() => preview.thumbnail(t, 96).catch(() => null))).then((b) => (b ? URL.createObjectURL(b as Blob) : null)) as Promise<string | null>;
    if (thumbs.size > 200) thumbs.clear();
    thumbs.set(key, p);
  }
  return p;
}

function Thumb({ at, version }: { at: number; version: unknown }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => { let live = true; void thumbAt(at, version).then((s) => { if (live) setSrc(s); }); return () => { live = false; }; }, [at, version]);
  return src ? <img class="text-thumb" src={src} alt="" /> : <span class="text-thumb" />;
}

export function TextsPanel() {
  const doc = S.doc.value, reg = S.registry.value, compId = S.compId.value;
  const [find, setFind] = useState(''), [by, setBy] = useState(''), [matchCase, setCase] = useState(false), [wholeWord, setWhole] = useState(false);
  const [trs, setTrs] = useState<Record<string, Transcript>>({});
  const [flags, setFlags] = useState<Map<string, string>>(new Map());
  const file = useRef<HTMLInputElement>(null);
  // the transcriptions the captions read
  const sources = useMemo(() => {
    const out: Record<string, string> = {};
    for (const c of Object.values(doc.compositions)) for (const l of Object.values(c.layers)) {
      const a = l.type === 'captions' ? (l.props as { transcript?: unknown } | undefined)?.transcript : undefined;
      if (typeof a === 'string' && doc.assets[a]?.src) out[a] = doc.assets[a].src!;
    }
    return out;
  }, [doc]);
  useEffect(() => {
    let live = true;
    void Promise.all(Object.entries(sources).map(async ([a, src]) => [a, await readJson(src)] as const)).then((got) => {
      if (live) setTrs(Object.fromEntries(got.filter(([, x]) => isTranscript(x)) as [string, Transcript][]));
    });
    return () => { live = false; };
  }, [sources]);
  // what the checks find on the texts of the composition shown, a moment after each change
  useEffect(() => {
    const timer = setTimeout(() => {
      const ctx = { doc, registry: reg, compId, time: 0, selection: [] } as unknown as ToolContext;
      void qualityChecksOf(ctx, compId).then((issues: QualityIssue[]) => {
        const m = new Map<string, string>();
        for (const i of issues) if (FLAGGED.has(i.check)) for (const id of i.layers ?? []) if (!m.has(id)) m.set(id, i.say ? t(i.say.text, i.say.params) : i.message);
        setFlags(m);
      }).catch(() => setFlags(new Map()));
    }, 600);
    return () => clearTimeout(timer);
  }, [doc, compId, reg]);

  const transcriptOf = (a: string) => trs[a];
  const list = useMemo(() => filmTexts(doc, reg, transcriptOf), [doc, reg, trs]);
  const shown = find ? findTexts(list, find, { matchCase, wholeWord }) : list;
  const project = S.project.peek()?.id;
  const write = async (path: string, body: Blob) => { if (!project) throw new Error('no project'); await api.write(project, path, body); return path; };
  /** a change of texts, its transcriptions written first, then one commit */
  const apply = async (label: string, r: { ops: import('@tramme/core').Op[]; transcripts: Map<string, Transcript> }) => {
    try {
      const ops = await textChangeOps(S.doc.peek(), r, write);
      if (!ops.length) return;
      for (const [a, tr] of r.transcripts) setTrs((x) => ({ ...x, [a]: tr }));
      commit(label, ops);
    } catch (e) { toast((e as Error).message, 'error'); }
  };
  const replaceAll = () => {
    const r = replaceTexts(S.doc.peek(), list, find, by, { matchCase, wholeWord }, transcriptOf);
    if (!r.count) { toast(t('texts.noneFound'), 'info'); return; }
    void apply(t('texts.replaced', { n: r.count }), r);
  };
  const edit = (x: FilmText, next: string) => { if (next !== x.text) void apply(t('texts.edited'), setTextOps(S.doc.peek(), x, next, transcriptOf)); };
  const go = (x: FilmText) => {
    if (x.compId !== S.compId.peek()) S.compId.value = x.compId;
    if (x.layerId) select([x.layerId]);
    S.time.value = Math.max(0, x.t);
  };
  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob([textsCsv(list)], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url; a.download = `${(doc.meta.title || 'texts').replace(/[^\p{L}\p{N}_-]+/gu, '-')}-texts.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const importCsv = async (f: File) => {
    const r = textsFromCsv(S.doc.peek(), list, await f.text(), transcriptOf);
    if (r.applied) await apply(t('texts.fromCsv', { n: r.applied }), r);
    toast(r.stale ? t('texts.fromCsvStale', { n: r.applied, stale: r.stale }) : t('texts.fromCsvDone', { n: r.applied }), 'info', 5000);
  };
  const lang = typeof doc.meta.lang === 'string' ? doc.meta.lang : undefined;

  return (
    <div class="texts-panel">
      <div class="texts-find">
        <input class="texts-input" placeholder={t('texts.find')} value={find} spellcheck={false} onInput={(e) => setFind((e.target as HTMLInputElement).value)} />
        <button class={`icon-btn xs${matchCase ? ' on' : ''}`} title={t('texts.matchCase')} aria-pressed={matchCase} onClick={() => setCase(!matchCase)}>Aa</button>
        <button class={`icon-btn xs${wholeWord ? ' on' : ''}`} title={t('texts.wholeWord')} aria-pressed={wholeWord} onClick={() => setWhole(!wholeWord)}>ab|</button>
      </div>
      <div class="texts-find">
        <input class="texts-input" placeholder={t('texts.replaceWith')} value={by} spellcheck={false} onInput={(e) => setBy((e.target as HTMLInputElement).value)} />
        <button class="btn sm" disabled={!find} onClick={replaceAll}>{t('texts.replaceAll')}</button>
      </div>
      <div class="texts-count faint">{find ? t('texts.found', { n: shown.length }) : t('texts.count', { n: list.length })}</div>
      <div class="texts-list">
        {shown.map((x) => {
          const flag = x.layerId && x.compId === compId ? flags.get(x.layerId) : undefined;
          return (
            <div class={`text-row${flag ? ' flagged' : ''}`} key={x.key}>
              <button class="text-where" title={t('texts.goTo')} onClick={() => go(x)}>
                {x.compId === compId ? <Thumb at={x.t} version={doc} /> : <span class="text-thumb"><Icon name="comp" /></span>}
                <span class="text-meta"><span class="text-time">{timecode(x.t, doc.compositions[x.compId]?.fps ?? 30)}</span><span class="text-layer">{x.layer} · {x.field}</span></span>
              </button>
              <textarea class="text-edit" spellcheck lang={lang} rows={Math.min(4, Math.max(1, Math.ceil(x.text.length / 34)))} value={x.text}
                onBlur={(e) => edit(x, (e.target as HTMLTextAreaElement).value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); (e.target as HTMLTextAreaElement).blur(); } }} />
              {flag && <span class="text-flag" title={flag}><Icon name="alert" />{flag}</span>}
            </div>
          );
        })}
      </div>
      <div class="texts-foot">
        <button class="btn sm" onClick={exportCsv}>{t('texts.exportCsv')}</button>
        <button class="btn sm" onClick={() => file.current?.click()}>{t('texts.importCsv')}</button>
        <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) void importCsv(f); (e.target as HTMLInputElement).value = ''; }} />
      </div>
    </div>
  );
}
