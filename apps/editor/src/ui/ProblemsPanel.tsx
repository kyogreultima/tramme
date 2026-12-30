// The problems of the film by the picture (plan R2): a quiet counter in the picture's toolbar that opens on the
// list, each problem in words with a small picture of its moment (the layer outlined), "Go there", "Fix" when the
// fix is safe (problem-fixes.ts, read again by the checks before it is offered) and "Ignore here".
// The pictures are drawn one at a time on a renderer of their own, only while the list is open and the film is still.

import { useEffect, useRef, useState } from 'preact/hooks';
import { Evaluator, sampleAt } from '@tramme/core';
import { t } from '../i18n/index.ts';
import { assetData } from '../preview.ts';
import { FIXABLE, fixCandidates, safeFix, type Fix } from '../problem-fixes.ts';
import { ignoredOf, ignoreOps, problems, showAllOps, type Problem } from '../problems.ts';
import { sandboxedDoc } from '../installed.ts';
import { movesOps, placedSelection } from './layer-actions.ts';
import { commit, comp, S, select, setTime } from '../state.ts';
import { Popover } from './controls.tsx';
import { Icon } from './icons.tsx';

/** the longest the list shows; the rest is counted */
const MOST = 40;
/** the small picture's width (px) */
const THUMB = 112;

/** the moment of a problem shown and its layer chosen */
export function goTo(p: Problem) {
  if (p.t !== undefined) setTime(p.t);
  const ids = (p.layers ?? []).filter((x) => comp.peek().layers[x]);
  if (ids.length) select(ids);
}

/** the problem kept quiet in this project */
export const ignore = (p: Problem) => commit(t('filmProblems.ignoredStep'), ignoreOps(S.doc.peek(), p.key));

let stills: import('../frames.ts').Stills | null = null;
/** drawn pictures by document version and moment */
const drawn = new Map<string, string>();

/** the frame at the problem's moment, its layer outlined, as a data URL */
async function thumbOf(p: Problem): Promise<string> {
  const doc = S.doc.peek(), compId = S.compId.peek(), at = p.t ?? 0, key = `${S.version.peek()}|${compId}|${at}|${(p.layers ?? []).join(',')}`;
  const had = drawn.get(key);
  if (had) return had;
  stills ??= new (await import('../frames.ts')).Stills();
  const c = doc.compositions[compId], url = await stills.still(doc, at, compId, THUMB);
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement('canvas'), k = THUMB / c.width;
  canvas.width = THUMB; canvas.height = Math.round(c.height * k);
  const g = canvas.getContext('2d')!;
  g.drawImage(image, 0, 0, canvas.width, canvas.height);
  // the layers named, outlined where they are at that moment
  try {
    const placed = sampleAt(new Evaluator(doc, S.registry.peek(), { data: assetData }), compId, at).layers.filter((x) => p.layers?.includes(x.id) && x.box);
    g.strokeStyle = '#ff5a4e'; g.lineWidth = 2;
    for (const x of placed) g.strokeRect(x.box!.x * k, x.box!.y * k, x.box!.w * k, x.box!.h * k);
  } catch { /* the picture alone */ }
  const out = canvas.toDataURL('image/jpeg', 0.82);
  if (drawn.size > 200) drawn.clear();
  drawn.set(key, out);
  return out;
}

/** the small pictures of the list, drawn one after the other while it is open and nothing plays */
function useThumbs(list: Problem[]): Record<string, string> {
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const version = S.version.value, playing = S.playing.value;
  useEffect(() => {
    if (playing) return;
    let live = true;
    void (async () => {
      for (const p of list) {
        if (!live) return;
        try { const url = await thumbOf(p); if (live) setThumbs((x) => (x[p.key] === url ? x : { ...x, [p.key]: url })); } catch { /* no picture for this one */ }
      }
    })();
    return () => { live = false; };
  }, [version, playing, list.map((p) => p.key).join('|')]);
  return thumbs;
}

/** a safe fix for each problem of the list that has one, found one after the other while it is open and the film is still */
const fixed = new Map<string, Fix | null>();
function useFixes(list: Problem[]): Record<string, Fix> {
  const [fixes, setFixes] = useState<Record<string, Fix>>({});
  const version = S.version.value, playing = S.playing.value;
  useEffect(() => {
    setFixes({});
    if (playing) return;
    let live = true;
    void (async () => {
      const doc = S.doc.peek(), compId = S.compId.peek();
      // a project drawn in its sandbox is checked there: its fixes are not read again here
      if (sandboxedDoc(doc)) return;
      const place = {
        box: (id: string, at: number) => placedSelection([id], at).items[0]?.box ?? null,
        move: (id: string, at: number, d: [number, number]) => movesOps(placedSelection([id], at), [d]),
      };
      for (const p of list) {
        if (!live) return;
        if (!FIXABLE.has(p.check)) continue;
        const key = `${version}|${p.key}`;
        if (!fixed.has(key)) {
          if (fixed.size > 300) fixed.clear();
          try { fixed.set(key, await safeFix(doc, S.registry.peek(), compId, p, fixCandidates(doc, compId, p, place), assetData)); } catch { fixed.set(key, null); }
        }
        const fix = fixed.get(key);
        if (live && fix) setFixes((x) => ({ ...x, [p.key]: fix }));
      }
    })();
    return () => { live = false; };
  }, [version, playing, list.map((p) => p.key).join('|')]);
  return fixes;
}

/** the rows of a list of problems: each in words with its small picture, Go there, Fix when safe, Ignore here; and the ignored shown again */
export function ProblemRows({ list }: { list: Problem[] }) {
  const shown = list.slice(0, MOST), quiet = ignoredOf(S.doc.value).length;
  const thumbs = useThumbs(shown), fixes = useFixes(shown);
  return (
    <>
      {!!shown.length && (
        <ul class="problems-list" data-problems-list>
          {shown.map((p) => (
            <li key={p.key} class="problem" data-problem={p.check}>
              {thumbs[p.key] ? <img class="problem-thumb" src={thumbs[p.key]} alt="" /> : <span class="problem-thumb blank" />}
              <div class="problem-body">
                <span class="problem-text">{p.text}</span>
                <span class="problem-actions">
                  {(p.t !== undefined || !!p.layers?.length) && <button class="btn sm" data-problem-go onClick={() => goTo(p)}>{p.t !== undefined ? t('filmProblems.goAt', { time: p.t.toFixed(2) }) : t('filmProblems.go')}</button>}
                  {fixes[p.key] && <button class="btn sm primary" data-problem-fix title={fixes[p.key].label} onClick={() => commit(fixes[p.key].label, fixes[p.key].ops)}>{t('filmProblems.fix')}</button>}
                  <button class="btn ghost sm" data-problem-ignore onClick={() => ignore(p)}>{t('filmProblems.ignore')}</button>
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
      {list.length > MOST && <div class="faint">{t('filmProblems.more', { n: list.length - MOST })}</div>}
      {quiet > 0 && (
        <button class="btn ghost sm problems-show" data-problems-show onClick={() => commit(t('filmProblems.showAllStep'), showAllOps(S.doc.peek()))}>
          {quiet === 1 ? t('filmProblems.showOne') : t('filmProblems.showAll', { n: quiet })}
        </button>
      )}
    </>
  );
}

function ProblemsList({ anchor, onClose }: { anchor: HTMLElement; onClose: () => void }) {
  const list = problems.value ?? [];
  return (
    <Popover anchor={anchor} onClose={onClose} class="problems-pop" align="right">
      <div class="problems-head">
        <strong>{t('filmProblems.title')}</strong>
        <span class="faint">{problems.value === null ? t('filmProblems.reading') : list.length ? (list.length === 1 ? t('filmProblems.one') : t('filmProblems.count', { n: list.length })) : t('filmProblems.none')}</span>
      </div>
      <ProblemRows list={list} />
    </Popover>
  );
}

/** the quiet counter in the picture's toolbar */
export function ProblemsButton() {
  const [open, setOpen] = useState<HTMLElement | null>(null);
  const ref = useRef<HTMLButtonElement>(null);
  const list = problems.value, n = list?.length ?? 0;
  const title = list === null ? t('filmProblems.reading') : n ? (n === 1 ? t('filmProblems.one') : t('filmProblems.count', { n })) : t('filmProblems.none');
  return (
    <>
      <button ref={ref} class={`btn ghost sm problems-btn${n ? ' some' : ''}`} data-problems={list === null ? '' : String(n)} title={title} aria-label={title}
        aria-expanded={!!open} onClick={() => setOpen(open ? null : ref.current)}>
        <Icon name={n ? 'alert' : 'check'} />{n > 0 && <span class="problems-n">{n}</span>}
      </button>
      {open && <ProblemsList anchor={open} onClose={() => setOpen(null)} />}
    </>
  );
}
