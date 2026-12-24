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
import { canRecompose, expTarget, exportTargetOf, fixOps, presetIssues, PUBLISH_PRESETS, reframeOps, type PublishIssue, type PublishPreset, type ReframeMode } from '../publish.ts';
import { m, t } from '../i18n/index.ts';
import { Icon } from './icons.tsx';
import type { WebFormat } from '../formats.ts';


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

export function PublishPanel({ c, compId, disabled, onFormat }: { c: Composition; compId: string; disabled: boolean; onFormat: (f: WebFormat) => void }) {
  const [id, setId] = useState<string | null>(null);
  const preset = PUBLISH_PRESETS.find((p) => p.id === id);
  const issues = preset ? presetIssues(c, preset) : [];
  const chapters = chaptersOf(c.markers);
  const choose = (p: PublishPreset) => {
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
  const fixAll = (p: PublishPreset) => {
    // one after another, each on the film the one before left (the document is the same one)
    const ops = issues.filter((i) => i.fix === 'trim' || i.fix === 'loudness').flatMap((i) => fixOps(S.doc.peek().compositions[compId], compId, p, i.fix!));
    if (ops.length) commit(t('publish.fixAll'), ops);
  };
  const target = expTarget.value?.compId === compId ? expTarget.value : null;
  return (
    <div class="publish">
      <div class="publish-head">{t('publish.title')}</div>
      <div class="publish-presets">
        {PUBLISH_PRESETS.map((p) => <button key={p.id} class={`chip${p.id === id ? ' on' : ''}`} disabled={disabled} onClick={() => choose(p)}>{t(p.label)}</button>)}
      </div>
      {preset && (issues.length === 0
        ? <div class="publish-ok"><Icon name="check" size={13} />{target && (target.width !== c.width || target.fps !== c.fps) ? t('publish.readyAt', { size: `${target.width}×${target.height}`, fps: target.fps }) : t('publish.ready')}</div>
        : <ul class="publish-issues">
            {issues.map((i) => (
              <li key={i.code}>
                <span>{said(i)}</span>
                {i.code === 'aspect'
                  ? <span class="publish-reframe">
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
