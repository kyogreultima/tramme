// The guided publication, at the top of the export: where the film is going
// (a preset), what stands between it and that place, each with its fix, and
// the format the export then asks for. The file is the deliverable.
//
// The size and the rate are the export's (plan D1): a film of the place's
// proportions is rendered at its size and rate, the document untouched; one of
// other proportions gets a version of its own (filled, or whole over a blurred
// copy or a plate), opened for the export, the film itself left as it was.

import { useState } from 'preact/hooks';
import { chapterList, chaptersOf, type Composition } from '@tramme/core';
import { commit, S, select, toast } from '../state.ts';
import { send } from '../ai/conversation.ts';
import { allDestinations, canRecompose, expTarget, exportTargetOf, fixOps, forgetDestination, myDestinations, presetIssues, PUBLISH_PRESETS, ratioLabel, reframeOps, saveDestination, type PublishIssue, type PublishPreset, type ReframeMode } from '../publish.ts';
import { exportQueue } from '../export-queue.ts';
import { m, t } from '../i18n/index.ts';
import { Icon } from './icons.tsx';
import type { WebFormat } from '../formats.ts';
import { checkContext } from '../export-checks.ts';
import { formatOfSize, formatOps } from '../film-formats.ts';
import { checkData } from '../picture-reading.ts';


const ISSUE_TEXT: Record<PublishIssue['code'], string> = {
  long: m('publish.issue.long'), aspect: m('publish.issue.aspect'), loudness: m('publish.issue.loudness'),
};

/** an issue said in words: a loudness not aimed at is "as mixed" */
const said = (i: PublishIssue) => t(ISSUE_TEXT[i.code], { ...i.params, ...(i.code === 'loudness' && i.params.from === null ? { from: t('timeline.asMixed') } : {}) } as Record<string, string | number>);

/** the place's size and rate set for the export of a composition of its proportions */
export { expTarget };

function aim(c: Composition, compId: string, p: PublishPreset | undefined) {
  const target = p && exportTargetOf(c, p);
  expTarget.value = target ? { ...target, compId } : null;
}

/** the places shown at once; the others under « More destinations », by group */
const FIRST = ['short', 'square', 'landscape', 'master', 'gif'];
const GROUPS: PublishPreset['group'][] = ['video', 'social', 'message', 'web', 'edit'];
const GROUP_TEXT = { video: m('publish.group.video'), social: m('publish.group.social'), message: m('publish.group.message'), web: m('publish.group.web'), edit: m('publish.group.edit') };
const nameOf = (p: PublishPreset) => (p.id.startsWith('mine-') ? p.label : t(p.label));

export function PublishPanel({ c, compId, disabled, onFormat }: { c: Composition; compId: string; disabled: boolean; onFormat: (f: WebFormat) => void }) {
  const [id, setId] = useState<string | null>(null);
  // several places at once (plan D8): each becomes an export in the queue
  const [several, setSeveral] = useState<string[]>([]);
  const all = allDestinations();
  const preset = all.find((p) => p.id === id);
  const issues = preset ? presetIssues(c, preset) : [];
  const chapters = chaptersOf(c.markers);
  const choose = (p: PublishPreset, add = false) => {
    // with Ctrl or ⌘ (or once several are chosen): one more place, or one less
    if (add || several.length) {
      const list = several.length ? several : id ? [id] : [];
      const next = list.includes(p.id) ? list.filter((x) => x !== p.id) : [...list, p.id];
      if (next.length > 1) { setSeveral(next); setId(null); aim(c, compId, undefined); return; }
      setSeveral([]);
      p = all.find((x) => x.id === next[0]) ?? p;
      if (!next.length) { setId(null); aim(c, compId, undefined); return; }
    }
    const next = p.id === id ? null : p;
    setId(next?.id ?? null);
    if (next) onFormat(next.format);
    aim(c, compId, next ?? undefined);
  };
  const fix = (p: PublishPreset, i: PublishIssue) => { if (i.fix === 'trim' || i.fix === 'loudness') commit(said(i), fixOps(S.doc.peek().compositions[compId], compId, p, i.fix)); };
  // a version of the place's proportions: a new composition holding the film, opened, the export set to it
  const reframe = (p: PublishPreset, mode: ReframeMode) => {
    const doc = S.doc.peek(), src = doc.compositions[compId];
    const frame = { width: p.width, height: p.height ?? Math.round((p.width * src.height) / src.width / 2) * 2 };
    const r = reframeOps(doc, compId, frame, mode, src.name);
    if (!commit(t('publish.reframed', { ratio: String(issues.find((x) => x.code === 'aspect')?.params.to ?? '') }), r.ops)) return;
    S.compId.value = r.compId;
    select([]);
    aim(S.doc.peek().compositions[r.compId], r.compId, p);
    toast(t('publish.versionMade', { name: S.doc.peek().compositions[r.compId].name }), 'info', 6000);
  };
  /** the film in the place's proportions as a linked format (plan S5.3): the one it has, or a new one placed for it; its id */
  const formatFor = async (p: PublishPreset, from: string): Promise<string | null> => {
    const doc = S.doc.peek(), src = doc.compositions[from];
    const frame = { width: p.width, height: p.height ?? Math.round((p.width * src.height) / src.width / 2) * 2 };
    const have = formatOfSize(doc, from, frame.width, frame.height);
    if (have) return have;
    const base = new URL(S.docUrl.peek(), location.href).href;
    const data = await checkData(checkContext(doc, S.registry.peek(), from, (s) => new URL(s, base).href)).catch(() => () => undefined);
    const r = formatOps(doc, S.registry.peek(), from, frame.width, frame.height, data);
    return commit(t('formats.made', { list: ratioLabel(frame.width, frame.height) }), r.ops) ? r.compId : null;
  };
  const reformat = async (p: PublishPreset) => {
    const id = await formatFor(p, compId);
    if (!id) return;
    S.compId.value = id;
    select([]);
    aim(S.doc.peek().compositions[id], id, p);
    toast(t('publish.formatOpened', { name: S.doc.peek().compositions[id].name }), 'info', 6000);
  };
  const fixAll = (p: PublishPreset) => {
    // one after another, each on the film the one before left (the document is the same one)
    const ops = issues.filter((i) => i.fix === 'trim' || i.fix === 'loudness').flatMap((i) => fixOps(S.doc.peek().compositions[compId], compId, p, i.fix!));
    if (ops.length) commit(t('publish.fixAll'), ops);
  };
  // several places: those of the film's proportions exported as they are, the film's linked format for the others (plan S5.3), made where it has none
  const chosen = several.map((x) => all.find((p) => p.id === x)).filter((p): p is PublishPreset => !!p);
  const queueAll = async () => {
    const made: string[] = [];
    let jobs = 0;
    for (const p of chosen) {
      let doc = S.doc.peek(), at = compId, film = doc.compositions[compId];
      if (!exportTargetOf(film, p)) {
        // the film's format of the place's proportions (plan S5.3), made where it has none
        const had = formatOfSize(doc, compId, p.width, p.height ?? Math.round((p.width * film.height) / film.width / 2) * 2);
        const id = had ?? await formatFor(p, compId);
        if (!id) continue;
        doc = S.doc.peek(); at = id; film = doc.compositions[at];
        if (!had) made.push(nameOf(p));
      }
      const target = exportTargetOf(film, p)!;
      exportQueue.add({
        id: `${Date.now()}-${exportQueue.jobs.length}`, label: `${S.project.peek().name} · ${nameOf(p)}`, format: p.format,
        doc: S.doc.peek(), base: new URL(S.docUrl.peek(), location.href).href, compId: at, registry: S.registry.peek(), project: `${S.project.peek().name} - ${p.id}`, projectId: S.project.peek().id,
        depth: 8, t: S.time.peek(), scale: target.scale, fps: target.fps, encode: { maxBytes: target.maxBytes, mute: target.mute },
      });
      jobs++;
    }
    if (made.length) toast(t('publish.versionsMade', { names: made.join(', ') }), 'info', 6000);
    toast(t('publish.queued', { n: jobs }), 'info', 3000);
    setSeveral([]);
  };
  // one's own place: the film's size and rate now, the format chosen
  const [naming, setNaming] = useState<string | null>(null);
  const saveMine = () => {
    const name = naming?.trim();
    setNaming(null);
    if (!name) return;
    const tg = expTarget.peek();
    saveDestination(name, { width: tg?.width ?? c.width, height: tg?.height ?? c.height, fps: tg?.fps ?? c.fps, format: 'mp4', loudness: c.sound?.loudness === undefined || c.sound.loudness === null ? -14 : Number(c.sound.loudness), ...(tg?.maxBytes ? { maxBytes: tg.maxBytes } : {}) });
  };
  const chip = (p: PublishPreset) => (
    <button key={p.id} class={`chip${p.id === id || several.includes(p.id) ? ' on' : ''}`} disabled={disabled} title={p.source.url ? `${p.source.url} · ${p.source.checked}` : undefined} onClick={(e) => choose(p, e.ctrlKey || e.metaKey)}>{nameOf(p)}</button>
  );
  const target = expTarget.value?.compId === compId ? expTarget.value : null;
  return (
    <div class="publish">
      <div class="publish-head">{t('publish.title')}</div>
      <div class="publish-presets">{all.filter((p) => FIRST.includes(p.id)).map(chip)}</div>
      <details class="publish-more">
        <summary>{t('publish.more')}</summary>
        {GROUPS.map((g) => {
          const list = PUBLISH_PRESETS.filter((p) => p.group === g && !FIRST.includes(p.id));
          return list.length > 0 && <div key={g} class="publish-group"><span class="faint">{t(GROUP_TEXT[g])}</span><div class="publish-presets">{list.map(chip)}</div></div>;
        })}
        {myDestinations.value.length > 0 && <div class="publish-group"><span class="faint">{t('publish.mine')}</span><div class="publish-presets">
          {myDestinations.value.map((p) => <span key={p.id} class="publish-mine">{chip(p)}<button class="btn ghost sm" title={t('publish.forget')} onClick={() => { forgetDestination(p.id); if (id === p.id) choose(p); }}><Icon name="x" size={12} /></button></span>)}
        </div></div>}
        {naming === null
          ? <button class="btn ghost sm" disabled={disabled} onClick={() => setNaming('')}>{t('publish.saveMine')}</button>
          : <div class="publish-name">
              <input class="input" autoFocus placeholder={t('publish.mineName')} value={naming} onInput={(e) => setNaming((e.target as HTMLInputElement).value)} onKeyDown={(e) => { if (e.key === 'Enter') saveMine(); if (e.key === 'Escape') setNaming(null); }} />
              <button class="btn sm primary" disabled={!naming.trim()} onClick={saveMine}>{t('settings.save')}</button>
            </div>}
      </details>
      {chosen.length > 1 && <div class="publish-several">
        <span>{t('publish.several', { n: chosen.length, ready: chosen.filter((p) => exportTargetOf(c, p)).length, versions: chosen.filter((p) => !exportTargetOf(c, p)).length })}</span>
        <button class="btn sm primary" disabled={disabled} onClick={queueAll}>{t('publish.queueAll', { n: chosen.length })}</button>
      </div>}
      {preset && (issues.length === 0
        ? <div class="publish-ok"><Icon name="check" size={13} />{target && (target.width !== c.width || target.fps !== c.fps) ? t('publish.readyAt', { size: `${target.width}×${target.height}`, fps: target.fps }) : t('publish.ready')}</div>
        : <ul class="publish-issues">
            {issues.map((i) => (
              <li key={i.code}>
                <span>{said(i)}</span>
                {i.code === 'aspect'
                  ? <span class="publish-reframe">
                      <button class="btn sm primary" data-publish-format disabled={disabled} title={t('publish.formatHint')} onClick={() => void reformat(preset)}>{t('publish.format')}</button>
                      <button class="btn sm" disabled={disabled} title={t('publish.fillHint')} onClick={() => reframe(preset, 'fill')}>{t('publish.fill')}</button>
                      <button class="btn sm" disabled={disabled} title={t('publish.blurHint')} onClick={() => reframe(preset, 'blur')}>{t('publish.blurGround')}</button>
                      <button class="btn sm" disabled={disabled} title={t('publish.plateHint')} onClick={() => reframe(preset, 'plate')}>{t('publish.plate')}</button>
                      <button class="btn sm" disabled={disabled} title={t('publish.gradientHint')} onClick={() => reframe(preset, 'gradient')}>{t('publish.gradient')}</button>
                      {canRecompose(c, preset) && <button class="btn sm" disabled={disabled} onClick={() => { void send(t('studio.chips.verticalWords')); }}>{t('publish.askVertical')}</button>}
                    </span>
                  : i.fix && <button class="btn sm" disabled={disabled} onClick={() => fix(preset, i)}>{t('publish.fix')}</button>}
              </li>
            ))}
            {issues.filter((i) => i.fix === 'trim' || i.fix === 'loudness').length > 1 && <li><span /><button class="btn sm primary" disabled={disabled} onClick={() => fixAll(preset)}>{t('publish.fixAll')}</button></li>}
          </ul>)}
      {preset && chapters.length > 0 && (
        <div class="publish-chapters">
          <span class="faint">{t('publish.chaptersNote')}</span>
          <button class="btn sm" onClick={() => { void navigator.clipboard?.writeText(chapterList(chapters)); toast(t('timeline.chaptersCopied', { n: chapters.length }), 'info', 1500); }}>{t('publish.copyChapters')}</button>
        </div>
      )}
    </div>
  );
}
