// Top bar: project, the view (studio or atelier), history, format, frame rate, export.

import { rateOptions } from '../rates.ts';
import { useEffect, useState } from 'preact/hooks';
import { signal } from '@preact/signals';
import { audioClips, docForRow, exportSizeOf, FRAME_RATES, pointer, rateLabel, type TrammeDoc } from '@tramme/core';
import { DOCUMENT } from '@tramme/project';
import { api } from '../api.ts';
import { addVersion, listVersions, removeVersion, type Snap } from '../versions.ts';
import { VersionCompare } from './VersionCompare.tsx';
import { HistoryPop } from './HistoryPanel.tsx';
import { preview } from '../preview.ts';
import { canPickSaveFile, copyImage, pickSaveFile, saveBlob, saveLabel } from '../download.ts';
import { fileProject, requireFileProject, sameFileProject, safeName, takenPaths, upload, type FileProject } from '../files.ts';
import { canRedo, canUndo, comp, commit, redo, redoLabel, S, saveHeld, saveNow, setTime, toast, undo, undoLabel } from '../state.ts';
import { ago, contentEnd, fmtSeconds, snap } from '../model.ts';
import { shortsOf } from '../shorts.ts';
import { openMenu, Popover, Select, Toggle, type MenuItem } from './controls.tsx';
import { expTarget, PublishPanel } from './PublishPanel.tsx';
import { GalleryDialog } from './GalleryDialog.tsx';
import { CloudRender, serverRender } from './CloudRender.tsx';
import { galleryNeeds } from '../gallery.ts';
import { account } from '../accounts.ts';
import { hdrCapability } from '../hdr.ts';
import { ExportQueueList } from './ExportQueueList.tsx';
import { exportQueue, panelJob, panelOpen, queueProgress, queueVersion, restoreUnfinished, type Exported, type QueuedExport } from '../export-queue.ts';
import type { QueuedJob } from '../exports.ts';
import { stageText, type ExportDetails } from '../export-progress.ts';
import { allowNotifications } from '../notify.ts';
import { ExportPoints } from './ExportPoints.tsx';
import { ExportBatch } from './ExportBatch.tsx';
import { APP_VERSION } from '../version.ts';
import { explainExportError, exportReport, type ExportProblem } from '../export-error.ts';
import { exportProject, requireExportProject, sameExportProject, type ExportProject } from '../export-project.ts';
import { exportRangeOf } from '../exportspan.ts';
import { exportPace, heavyHere, thisDevice } from '../export-pace.ts';
import { VIDEO, WEB_FORMATS, type WebFormat } from '../formats.ts';
import { Icon } from './icons.tsx';
import { Brand } from './Logo.tsx';
import { settingsOpen, prefs, VIEWS } from '../settings.ts';
import { setView, VIEW_LABEL, ViewSwitch } from './views.tsx';
import { HelpButton, helpMenu } from './Help.tsx';
import { WindowControls, windowBar } from './WindowControls.tsx';
import { AccountMenu } from './AccountMenu.tsx';
import { m, t } from '../i18n/index.ts';
import { go } from '../nav.ts';
import { lastProjects, noteOpened, recentProjects } from '../project-list.ts';
import { FormatsPop } from './FormatsPop.tsx';
import { encodableDeep, warmEncoder } from '../encoders.ts';
import { cloudRequestOf, exportOptionsOf, exportSettings, keepsAlpha, loadExportSettings, saveExportSettings, transparentDoc } from '../export-settings.ts';
import { ExportSettings } from './ExportSettings.tsx';
import { versionTable } from '../row-versions.ts';

const FORMATS: [string, string, number, number][] = [
  ['9x16', '9:16 · 1080×1920', 1080, 1920],
  ['4x5', '4:5 · 1080×1350', 1080, 1350],
  ['1x1', '1:1 · 1080×1080', 1080, 1080],
  ['16x9', '16:9 · 1920×1080', 1920, 1080],
  ['4k', '16:9 · 3840×2160', 3840, 2160],
];

interface Done { blob: Blob; name: string; seconds: number; warnings: string[]; project: ExportProject; jobId: string; saved?: string; savedAs?: string; check?: import('../verify-export.ts').ExportCheck; subtitles?: { blob: Blob; name: string } }

/** a film just exported, on its way to the gallery (accounts in the cloud only): its dialog outlives the export popover */
const galleryVideo = signal<Blob | null>(null);
const GALLERY_NEEDS = { account: m('gallery.needsAccount'), mp4: m('gallery.needsMp4'), export: m('gallery.needsExport') };

/** two versions compared (plan S8.2): open beside the popover, which closes */
const comparing = signal<{ project: FileProject; versions: Snap[]; first: Snap } | null>(null);

/** the picture of a version made of what is on screen: the frame the person stands on, or the middle of the film */
async function versionPicture(): Promise<Blob | null> {
  const doc = S.doc.peek(), c = doc.compositions[doc.root];
  return preview.thumbnail(S.time.peek() > 0 && S.compId.peek() === doc.root ? S.time.peek() : c.duration / 2, 320).catch(() => null);
}

function VersionsPop({ anchor, onClose }: { anchor: HTMLElement; onClose: () => void }) {
  const [project] = useState(fileProject);
  const [list, setList] = useState<Snap[] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    listVersions(project).then((versions) => { if (live && sameFileProject(project)) setList(versions); }).catch(() => {});
    return () => { live = false; };
  }, []);
  // the state is saved first: the snapshot says exactly what the user sees
  const create = async () => {
    if (!sameFileProject(project)) return;
    setBusy(true);
    try {
      await saveNow();
      setList(await addVersion(project, S.doc.peek() as TrammeDoc, undefined, { thumb: await versionPicture() }));
      toast(t('topbar.versionAdded'));
    } catch (e) { toast(t('common.couldNotSaveError', { error: (e as Error).message }), 'error'); }
    setBusy(false);
  };
  // the document of the snapshot becomes the document: the page reloads on it. What is on screen is kept first as a
  // version of its own (plan S8.1): nothing to confirm, nothing lost, the way back is in the list
  const restore = async (v: Snap) => {
    if (!sameFileProject(project)) return;
    setBusy(true);
    try {
      await saveNow();
      await addVersion(project, S.doc.peek() as TrammeDoc, t('topbar.autoBeforeRestore', { label: v.label }), { auto: true, thumb: await versionPicture() });
      const id = project.id, r = await api.readText(id, v.file);
      requireFileProject(project);
      if (!r) throw new Error(`${v.file}: missing`);
      JSON.parse(r.text) as TrammeDoc;
      await api.write(id, DOCUMENT, r.text, { type: 'application/json' });
      requireFileProject(project);
      // the reloaded page must not be asked to save what it is only starting to read: the write above is the state of record
      S.save.value = 'saved';
      location.reload();
    } catch (e) { toast((e as Error).message, 'error'); setBusy(false); }
  };
  const remove = async (v: Snap) => {
    if (!sameFileProject(project)) return;
    try { setList(await removeVersion(project, v)); } catch (e) { toast((e as Error).message, 'error'); }
  };
  return (
    <Popover anchor={anchor} onClose={onClose} class="versions-pop" align="left">
      <div style={{ fontWeight: 600 }}>{t('topbar.versions')}</div>
      <div class="faint" style={{ fontSize: 11 }}>{t('topbar.versionsHint')}</div>
      <button class="btn sm" disabled={busy} onClick={create}><Icon name="clock" />{t('topbar.addVersionNow')}</button>
      {list === null && <span class="faint" style={{ fontSize: 11 }}>{t('common.searching')}</span>}
      {list !== null && list.length === 0 && <span class="faint" style={{ fontSize: 11 }}>{t('topbar.noVersionYet')}</span>}
      {list?.map((v) => (
        <div key={v.file} class="versions-row" data-version-auto={v.auto ? '' : undefined}>
          {v.thumb ? <img class="version-thumb" src={api.fileUrl(project.id, v.thumb)} alt="" loading="lazy" /> : <span class="version-thumb"><Icon name="clock" /></span>}
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={v.label}>{v.label}</span>
            <span class="faint" style={{ fontSize: 11 }}>{ago(v.at)}{v.auto && <> · {t('topbar.versionAuto')}</>}</span>
          </span>
          <button class="icon-btn" disabled={busy} title={t('versionCompare.open')} aria-label={t('versionCompare.open')} data-version-compare-open onClick={() => { comparing.value = { project, versions: list ?? [], first: v }; onClose(); }}><Icon name="compare" /></button>
          <button class="btn sm" disabled={busy} onClick={() => restore(v)}>{t('topbar.restore')}</button>
          <button class="icon-btn" disabled={busy} title={t('common.delete')} onClick={() => remove(v)}><Icon name="trash" /></button>
        </div>
      ))}
    </Popover>
  );
}
type FailedLayer = import('../webexport.ts').FailedLayer;
type ExpState = { waiting: true; ahead: number } | { done: number; total: number; paused?: boolean; details?: ExportDetails } | Done | { error: string; problem: ExportProblem; skip?: FailedLayer[]; choices: Record<string, unknown> };

// the export is the queue's (export-queue.ts, plan D11): closing the popover neither stops
// it nor loses the finished file — opening the popover again shows it as it stands
/** the formats whose file is written as it is made (plan D4) */
const STREAMED = new Set<WebFormat>(['mp4', 'webm', 'png']);
const expFormat = signal<WebFormat>('mp4');
/** asked from elsewhere (the thumbnail's comparison, plan S14.4): the export opened on a format */
const exportAsked = signal(0);
export function openExport(format: WebFormat) { expFormat.value = format; exportAsked.value++; }
const expSamples = signal('doc');
/** the marked part of the film only, when it has marks */
const expRange = signal(true);
/** 10 bits a channel (MP4, WebM), when this browser encodes it */
const expDeep = signal(false);
/** the copies kept in the project's renders/ folder, by export */
const keptPaths = signal<Record<string, string>>({});
const panelExport = () => { void queueVersion.value; const id = panelJob.value; return id ? exportQueue.find(id) as (QueuedJob<Exported> & QueuedExport) | undefined : undefined; };
/** what the panel shows of the export it follows, in this project */
function panelState(): ExpState | null {
  const job = panelExport();
  if (!job || job.where?.id !== S.project.value.id) return null;
  if (job.status === 'waiting') return { waiting: true, ahead: exportQueue.jobs.filter((j) => j.status === 'running' || j.status === 'waiting').findIndex((j) => j.id === job.id) };
  if (job.status === 'running') { const d = job.details as ExportDetails | undefined; return { done: d?.done ?? 0, total: d?.total ?? 0, paused: job.paused, details: d }; }
  if (job.status === 'done' && job.result) return { ...job.result, project: job.where, jobId: job.id, saved: keptPaths.value[job.id] };
  if (job.status === 'error') return { error: job.error ?? '', problem: explainExportError(job.failure ?? new Error(job.error ?? ''), job.doc), skip: job.skip, choices: { format: job.format, depth: job.depth, samples: job.samples, scale: job.scale, fps: job.fps, ...job.encode } };
  return null;
}
/** the editor at the moment and on the layer an export stopped on */
function goToProblem(problem: ExportProblem) {
  const layer = problem.layer;
  if (layer && S.doc.peek().compositions[layer.compId]) S.compId.value = layer.compId;
  if (problem.time !== undefined) setTime(problem.time);
  if (layer && comp.peek().layers[layer.id]) S.selection.value = [layer.id];
}
/** the size of a film for review (plan D18): small enough to send, large enough to read */
const REVIEW_SIZE = '540p';
const running = () => { const j = panelExport(); return !!j && (j.status === 'waiting' || j.status === 'running'); };

/** the formats the simple view's export shows first (plan S6.2), and whether the person asked for the rest */
const BRIEF_FORMATS: WebFormat[] = ['mp4', 'gif', 'image'];
const moreExport = signal(false);

function ExportPop({ anchor, onClose }: { anchor: HTMLElement; onClose: () => void }) {
  const c = comp.value;
  const format = expFormat.value, samples = expSamples.value, state = panelState();
  // another format: the panel lets go of a finished export (it stays in the list)
  const setFormat = (id: WebFormat) => { expFormat.value = id; if (!running()) panelJob.value = null; };
  useEffect(() => { panelOpen.value = true; return () => { panelOpen.value = false; }; }, []);
  // the place's size and rate, for the composition it was chosen on
  const target = expTarget.value?.compId === S.compId.value ? expTarget.value : null;
  // the quality, size and rate chosen for this project (plan D3), over the destination's
  const projectId = S.project.value.id;
  useEffect(() => { exportSettings.value = loadExportSettings(projectId); }, [projectId]);
  const chosen = exportOptionsOf(exportSettings.value, c, target, format);
  const fps = chosen.fps ?? c.fps;
  const encode = { scale: chosen.scale, fps: chosen.fps, level: chosen.level, bitrate: chosen.bitrate, maxBytes: chosen.maxBytes ?? target?.maxBytes, mute: target?.mute, codec: chosen.codec, audioBitrate: chosen.audioBitrate, keyInterval: chosen.keyInterval, dither: chosen.dither, loop: chosen.loop, image: chosen.image, sound: chosen.sound, stemTracks: chosen.stemTracks, animated: chosen.animated, outlineText: chosen.outlineText, animatedSvg: chosen.animatedSvg, subtitles: chosen.subtitles };
  const video = VIDEO.has(format);
  // the part between the in mark and the out mark, when there are marks and it is asked for
  const marked = exportRangeOf(c), range = marked && expRange.value ? marked : undefined;
  // a 10-bit codec this browser encodes at this size, asked before the export offers it (undefined: still asking)
  const deepable = format === 'mp4' || format === 'webm';
  const [deepLabel, setDeepLabel] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (!deepable) return;
    let live = true;
    setDeepLabel(undefined);
    const w = chosen.width, h = chosen.height;
    // the encoder asked ahead: its first answer of a session can take seconds (plan D2)
    warmEncoder(format, w, h);
    encodableDeep(format, w, h).then((d) => { if (live) setDeepLabel(d?.label ?? null); }).catch(() => { if (live) setDeepLabel(null); });
    return () => { live = false; };
  }, [format, chosen.width, chosen.height]);
  // the shorts of the document, named short-* by the build: exported one by one, in the format chosen above
  const shorts = shortsOf(S.doc.value);
  // time left empty after the last layer: the composition can be brought back to its content before the export
  const end = snap(contentEnd(c), c.fps), empty = format !== 'svg' && end > 0 && end < c.duration - 0.5 / c.fps;
  const trim = () => commit(t('topbar.trimToContent'), [{ op: 'replace', path: pointer('compositions', S.compId.peek(), 'duration'), value: end }]);
  // the film as it is now, as an export of the queue; `skip`: layers left out of it only (one that stopped the last one), the document left as it is
  const jobOf = (extra: Partial<QueuedExport> = {}, skip: FailedLayer[] = []): QueuedExport => {
    const compId = S.compId.peek(), format = extra.format ?? expFormat.value;
    return {
      id: `${Date.now()}-${exportQueue.jobs.length}`, label: t('topbar.queuedName', { name: S.project.peek().name, format }), format,
      doc: S.doc.peek(), skip,
      base: new URL(S.docUrl.peek(), location.href).href, compId, registry: S.registry.peek(), project: S.project.peek().name, projectId: S.project.peek().id, where: exportProject(),
      samples: expSamples.value === 'doc' || expSamples.value === 'fast' ? undefined : Number(expSamples.value), depth: expDeep.value && deepable && deepLabel ? 10 : 8, range, t: S.time.peek(), ...encode, encode,
      ...(expSamples.value === 'fast' ? { encode: { ...encode, profile: 'fast' as const } } : {}),
      ...extra,
      // a transparent background (plan D15): the composition's left out, in a format that keeps alpha
      ...(exportSettings.peek().transparent && keepsAlpha(format, exportSettings.peek(), expDeep.value && deepable && deepLabel ? 10 : 8)
        ? { doc: transparentDoc(extra.doc ?? S.doc.peek(), extra.compId ?? compId) } : {}),
    };
  };
  const run = async (skip: FailedLayer[] = [], software = false) => {
    const format = expFormat.value;
    // the end is told by the system when the editor is in the background: asked now, at the click
    void allowNotifications();
    // a film or a picture sequence: where to put it asked now, at the click, and written there as it is made (plan D4)
    let picked: FileSystemFileHandle | null = null;
    if (STREAMED.has(format) && canPickSaveFile()) {
      const ext = format === 'png' ? 'png.zip' : format;
      try { picked = await pickSaveFile(`${safeName(S.project.peek().name)}.${ext}`, format === 'png' ? 'application/zip' : `video/${format}`); }
      catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
    // the layers left out: on a copy of the document, the document left as it is
    const { withoutLayer } = await import('../webexport.ts');
    const doc = skip.reduce((d, l) => withoutLayer(d, l, S.compId.peek()), S.doc.peek());
    const job = jobOf({ picked, software, doc }, skip);
    exportQueue.add(job);
    panelJob.value = job.id;
  };
  // a film to send for review (plan D18): 540p, the fast blur, a light rate, in MP4, the name and the time burned in as chosen;
  // the panel's own choices left as they are
  const review = async () => {
    void allowNotifications();
    const p = S.project.peek(), s = exportSettings.peek(), cur = comp.peek();
    const sized = exportSizeOf(cur.width, cur.height, REVIEW_SIZE);
    const scale = sized && sized.scale < 1 ? sized.scale : undefined;
    const burn = { name: s.reviewName === false ? undefined : p.name, timecode: s.reviewTimecode !== false };
    const encode = { scale, level: 'light' as const, profile: 'fast' as const, review: burn };
    const job = jobOf({ format: 'mp4', samples: undefined, depth: 8, scale, fps: undefined, encode, label: t('topbar.reviewQueued', { name: p.name }), fileName: `${safeName(p.name)}-${t('topbar.reviewFile')}` });
    exportQueue.add(job);
    panelJob.value = job.id;
  };
  // all the shorts, each an export of the queue named after its title, saved and kept in renders/ once made
  // several files from the cut chosen (plan D14): each an export of the queue, named from the pattern, saved once made
  const sizeOf = (cid: string) => { const o = exportOptionsOf(exportSettings.peek(), S.doc.peek().compositions[cid], cid === S.compId.peek() ? target : null, format); return `${o.width}x${o.height}`; };
  const queueBatch = (files: import('./ExportBatch.tsx').BatchFile[]) => {
    void allowNotifications();
    const doc = S.doc.peek(), rows = versionTable.peek();
    for (const { item, name } of files) {
      exportQueue.add(jobOf({
        id: `${Date.now()}-${exportQueue.jobs.length}`, label: name, compId: item.compId, range: item.range, fileName: name,
        // a row's version of the film (plan P8.3): the document as that row makes it
        ...(item.row !== undefined && rows[item.row] ? { doc: docForRow(doc, rows[item.row]) } : {}),
        scale: exportOptionsOf(exportSettings.peek(), doc.compositions[item.compId], item.compId === S.compId.peek() ? target : null, format).scale,
        after: async (r) => { await saveBlob(r.blob, r.name); },
      }));
    }
  };
  const exportAll = () => {
    const doc = S.doc.peek(), project = exportProject();
    void allowNotifications();
    const all = shortsOf(doc);
    all.forEach(({ id: cid, name }, i) => {
      exportQueue.add(jobOf({
        id: `${Date.now()}-${cid}`, label: t('topbar.shortOfN', { name, i: i + 1, n: all.length }), compId: cid, scale: exportOptionsOf(exportSettings.peek(), doc.compositions[cid]).scale,
        after: async (r) => {
          const ext = r.ext === 'png.zip' ? 'zip' : r.ext;
          await saveBlob(r.blob, `${safeName(name)}.${r.ext}`);
          if (!sameExportProject(project)) return;
          try { await upload(await takenPaths(), `renders/${safeName(name)}.${ext}`, r.blob); } catch { /* the file is on disk anyway */ }
        },
      }));
    });
  };
  // the film as it is now, put in line: the editor goes on while it renders
  const enqueue = () => { void allowNotifications(); exportQueue.add(jobOf()); };
  // a copy in the project's renders/ folder (kept out of .tramme archives)
  const keep = async (done: Done) => {
    try {
      requireExportProject(done.project);
      const path = await upload(await takenPaths(), `renders/${done.name.replace(/\.png\.zip$/, '.zip').replace(/\.lottie\.json$/, '.json')}`, done.blob);
      requireExportProject(done.project);
      keptPaths.value = { ...keptPaths.value, [done.jobId]: path };
    } catch (e) { toast(t('topbar.couldNotSaveTo', { error: (e as Error).message }), 'error'); }
  };
  // what publishing in the gallery still asks for, said before the export rather than after
  const gallery = galleryNeeds(account.value.status, format, state && 'blob' in state ? state.name : null);
  // the simple view (plan S6.2): the destinations, the usual formats and Export; the rest under "More"
  const brief = prefs.value.view === 'simple' && !moreExport.value;
  const shown = brief ? WEB_FORMATS.filter(([id]) => BRIEF_FORMATS.includes(id) || id === format) : WEB_FORMATS;
  return (
    <Popover anchor={anchor} onClose={onClose} class="export-pop" align="right">
      <div style={{ fontWeight: 600 }}>{t('common.export')}</div>
      <div class="export-options">
      <PublishPanel c={c} compId={S.compId.value} disabled={running()} onFormat={setFormat} />
      <div class="export-formats">
        {shown.map(([id, label, hint]) => (
          <button key={id} class={format === id ? 'on' : ''} disabled={running()} onClick={() => setFormat(id)}>
            <span>{t(label)}</span><span class="faint">{t(hint)}</span>
          </button>
        ))}
      </div>
      <div class="row"><span class="muted">{t('common.image')}</span><span class="mono">{chosen.width}×{chosen.height} · {t('common.nFps', { n: rateLabel(fps) })} · {fmtSeconds(c.duration)}</span></div>
      {brief && <button class="btn ghost sm export-more" data-export-more onClick={() => { moreExport.value = true; }}><Icon name="sliders" />{t('topbar.moreExport')}</button>}
      {!brief && <>
      {target && <div class="faint" style={{ fontSize: 11 }}>{t('publish.renderedAt', { size: `${target.width}×${target.height}`, fps: target.fps })} <button class="btn ghost sm" onClick={() => { expTarget.value = null; }}>{t('publish.ownSize')}</button></div>}
      <ExportSettings c={c} format={format} projectId={projectId} target={target} seconds={range ? range[1] - range[0] : c.duration} sound={audioClips(S.doc.value, S.compId.value).length > 0} filmed={Object.values(c.layers).some((l) => l.type === 'video')} onFormat={setFormat} at={S.time.value} disabled={running()}>
        {deepable && <div class="row"><span class="muted">{t('topbar.tenBit')}</span>
          {deepLabel
            ? <span title={deepLabel} style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Toggle on={expDeep.value} onChange={(v) => { expDeep.value = v; }} /><span class="faint" style={{ fontSize: 11 }}>{deepLabel}</span></span>
            : <span class="faint" style={{ fontSize: 11 }}>{deepLabel === null ? t('topbar.tenBitUnavailable') : t('common.searching')}</span>}
        </div>}
      </ExportSettings>
      {video && <ExportBatch projectId={projectId} format={format} size={sizeOf} disabled={running()} onQueue={queueBatch} />}
      {marked && video && <label class="row export-range"><span class="muted">{t('topbar.onlyMarked', { from: fmtSeconds(marked[0]), to: fmtSeconds(marked[1]) })}</span><Toggle on={expRange.value} onChange={(v) => { expRange.value = v; }} /></label>}
      {empty && <div class="export-trim"><span>{t('topbar.contentEndsAt', { end: fmtSeconds(end), duration: fmtSeconds(c.duration) })}</span><button class="btn sm" disabled={running()} onClick={trim}>{t('topbar.trimToContent')}</button></div>}
      {shorts.length > 1 && <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <button class="btn" onClick={exportAll}><Icon name="film" />{t('topbar.exportAllShorts', { n: shorts.length })}</button>
      </div>}
      {video && <div class="row"><span class="muted">{t('topbar.blur')}</span>
        <Select value={samples} options={[['doc', t('topbar.documentSetting')], ['fast', t('topbar.blurFast')], ['1', t('topbar.noBlurFast')], ['8', t('topbar.nSubFrames', { n: 8 })], ['16', t('topbar.nSubFrames', { n: 16 })]]} onChange={(v) => { expSamples.value = v; }} />
      </div>}
      {video && <div class="row"><span class="muted">{t('topbar.reviewBurn')}</span><div class="export-review">
        <label><span class="faint">{t('topbar.reviewBurnName')}</span><Toggle on={exportSettings.value.reviewName !== false} onChange={(v) => saveExportSettings(projectId, { ...exportSettings.peek(), reviewName: v ? undefined : false })} /></label>
        <label><span class="faint">{t('topbar.reviewBurnTime')}</span><Toggle on={exportSettings.value.reviewTimecode !== false} onChange={(v) => saveExportSettings(projectId, { ...exportSettings.peek(), reviewTimecode: v ? undefined : false })} /></label>
      </div></div>}
      {deepable && !hdrCapability() && <div class="faint" style={{ fontSize: 11 }}>{t('topbar.hdrUnavailable')}</div>}
      </>}
      {state && 'waiting' in state && <div class="faint" style={{ fontSize: 11 }}>{t('export.waitingInQueue', { n: state.ahead })}</div>}
      {state && 'total' in state && <div class="export-running">
        {state.details?.preview && <img class="export-preview" src={state.details.preview} alt="" />}
        <div class="export-running-text">
          <div class="progress"><i style={{ width: `${(100 * state.done) / Math.max(1, state.total)}%` }} /></div>
          <div class="faint mono" style={{ fontSize: 11 }}>{state.details ? stageText(state.details) : t('export.preparingEncoder')}</div>
          {state.details?.weight && <div class="faint mono" style={{ fontSize: 11 }}>{t('export.weightSoFar', { written: (state.details.weight.bytes / 1e6).toFixed(1), expected: (state.details.weight.estimate / 1e6).toFixed(1) })}</div>}
        </div>
      </div>}
      {state && 'blob' in state && <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ color: 'var(--ok)' }}>{t('topbar.doneInSS', { s: state.seconds.toFixed(1) })}</div>
        <div class="mono faint" style={{ fontSize: 11, userSelect: 'text', wordBreak: 'break-all' }}>{state.name} · {t('topbar.nMb', { n: (state.blob.size / 1e6).toFixed(2) })}</div>
        {state.warnings.length > 0 && <ul class="export-warn">{state.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
        {state.check?.ok && <div class="faint" style={{ fontSize: 11 }}>{t('export.checked')}</div>}
        {state.check && !state.check.ok && <div class="export-trim export-check">
          <div>{t('export.checkFailed')}</div>
          <ul class="export-warn">{state.check.problems.map((p) => <li key={p}>{p}</li>)}</ul>
          <button class="btn sm" disabled={running()} onClick={() => run([], true)}>{t('export.retrySoftware')}</button>
        </div>}
        <div class="export-saves">
          {state.savedAs
            ? <span class="faint" style={{ fontSize: 11 }}>{t('export.savedAs', { name: state.savedAs })}</span>
            : <button class="btn sm" onClick={() => saveBlob(state.blob, state.name)}><Icon name="download" />{saveLabel()}</button>}
          {state.subtitles && <button class="btn sm" onClick={() => saveBlob(state.subtitles!.blob, state.subtitles!.name)}><Icon name="download" />{t('export.saveSubtitles', { ext: state.subtitles.name.split('.').pop()!.toUpperCase() })}</button>}
          {state.blob.type.startsWith('image/') && state.blob.type !== 'image/gif' && state.blob.type !== 'image/svg+xml' && typeof ClipboardItem !== 'undefined' && <button class="btn sm" onClick={() => copyImage(state.blob).then(() => toast(t('export.copied'), 'info', 1500), (e: Error) => toast(t('export.copyFailed', { error: e.message }), 'error'))}><Icon name="copy" />{t('export.copyImage')}</button>}
          {gallery === 'ready' && <button class="btn sm primary" onClick={() => { galleryVideo.value = state.blob; }}><Icon name="upload" />{t('gallery.publishButton')}</button>}
          {state.saved
            ? <span class="faint" style={{ fontSize: 11 }}>{t('topbar.keptInPath', { path: state.saved })}</span>
            : <button class="btn sm" onClick={() => keep(state)}><Icon name="folder" />{t('topbar.keepInTheProject')}</button>}
        </div>
      </div>}
      {/* why it stopped and the way out (plan D12): go to that moment, export without that layer, a report for help */}
      {state && 'error' in state && <div class="export-problem">
        <div class="prop-note err">{state.problem.text}</div>
        <div class="export-saves">
          {state.problem.time !== undefined && <button class="btn sm" onClick={() => goToProblem(state.problem)}><Icon name="target" />{t('export.goToMoment')}</button>}
          {state.problem.layer && <button class="btn sm" disabled={running()} onClick={() => run([...(state.skip ?? []), state.problem.layer!])}>{t('export.withoutLayer')}</button>}
          <button class="btn sm ghost" onClick={() => { void navigator.clipboard?.writeText(exportReport(state.problem, state.choices, { version: APP_VERSION, userAgent: navigator.userAgent, language: navigator.language })).then(() => toast(t('export.reportCopied'), 'info', 1500), () => toast(t('export.reportCopyFailed'), 'error')); }}><Icon name="copy" />{t('export.copyReport')}</button>
        </div>
      </div>}
      {/* what to look at before exporting (plan D13): said, never in the way */}
      {VIDEO.has(format) && !running() && <ExportPoints />}
      {gallery && gallery !== 'ready' && <div class="faint export-gallery">{t(GALLERY_NEEDS[gallery])}</div>}
      {serverRender.value && <CloudRender disabled={running()} ask={cloudRequestOf(format, exportSettings.value, { range, depth: expDeep.value && deepable && deepLabel ? 10 : 8, samples })} heavy={video ? heavyHere(chosen.width, chosen.height, Math.round((range ? range[1] - range[0] : c.duration) * fps), exportPace(), thisDevice()) : null} />}
      <ExportQueueList />
      </div>
      {running()
        ? <div class="export-go">
            {state && 'total' in state && <button class="btn outline" onClick={() => (state.paused ? exportQueue.resume(panelJob.peek()!) : exportQueue.pause(panelJob.peek()!))}><Icon name={state.paused ? 'play' : 'pause'} />{state.paused ? t('export.resume') : t('export.pause')}</button>}
            <button class="btn" onClick={() => exportQueue.cancel(panelJob.peek()!)}><Icon name="stop" />{t('topbar.cancelExport')}</button>
          </div>
        : <div class="export-go">
            {video && !brief && <button class="btn outline export-review-go" title={t('topbar.reviewHint')} onClick={() => void review()}><Icon name="send" />{t('topbar.review')}</button>}
            {!brief && <button class="btn outline" title={t('topbar.addToQueue')} onClick={enqueue}><Icon name="plus" />{t('topbar.addToQueue')}</button>}
            <button class="btn primary" onClick={() => run()}><Icon name="download" />{t('common.export')}</button>
          </div>}
    </Popover>
  );
}

/** back to the projects, once the last changes are saved */
async function leave(e: MouseEvent) {
  e.preventDefault();
  await saveAndGo('/');
}

/** the project saved, then another page: the projects, or another project (plan S3.3) */
async function saveAndGo(url: string) {
  const project = fileProject();
  try { await saveNow(); if (sameFileProject(project)) go(url); } catch (x) { if (sameFileProject(project)) toast(t('common.couldNotSaveError', { error: (x as Error).message }), 'error'); }
}

/** the projects last opened, in a menu under the logo; a tap saves this one and opens that one */
async function recentMenu(e: MouseEvent, current: string) {
  const at = { clientX: (e.currentTarget as HTMLElement).getBoundingClientRect().left, clientY: (e.currentTarget as HTMLElement).getBoundingClientRect().bottom + 4 };
  const list = await api.list().catch(() => lastProjects() ?? []);
  const recent = recentProjects(list, current);
  const items: MenuItem[] = [
    { section: t('topbar.recentProjects') },
    ...recent.map((m): MenuItem => ({ label: m.name, icon: 'film', detail: ago(m.modified), onClick: () => void saveAndGo(`/p/${encodeURIComponent(m.id)}`) })),
    ...(recent.length ? [] : [{ label: t('topbar.noOtherProject'), disabled: true, onClick: () => {} } as MenuItem]),
    'sep',
    { label: t('topbar.allProjects'), icon: 'grid', onClick: () => void saveAndGo('/') },
  ];
  openMenu(at, items);
}

export async function rename(value: string) {
  const name = value.trim();
  if (!name || name === S.project.peek().name) return;
  const project = fileProject();
  try {
    const updated = await api.update(project.id, { name });
    if (!sameFileProject(project)) return;
    S.project.value = updated;
    document.title = `${name} · Tramme`;
    if (S.doc.peek().meta.title !== name) commit(t('topbar.projectName'), [{ op: 'replace', path: '/meta/title', value: name }]);
  } catch (e) { if (sameFileProject(project)) toast(t('common.couldNotRenameError', { error: (e as Error).message }), 'error'); }
}


interface FormatChoice { fmt: string; fps: number; setFormat: (id: string) => void; setFps: (n: number) => void; comps: [string, string][] }

/** the compositions, the format and the frame rate, as menu items */
function formatItems(o: FormatChoice): MenuItem[] {
  const items: MenuItem[] = [];
  if (o.comps.length) items.push({ section: t('common.composition') }, ...o.comps.map(([id, name]): MenuItem => ({ label: name, icon: id === S.compId.peek() ? 'check' : undefined, onClick: () => { S.compId.value = id; S.selection.value = []; } })), 'sep');
  items.push({ section: t('common.format') }, ...FORMATS.map(([id, label]): MenuItem => ({ label, icon: id === o.fmt ? 'check' : undefined, onClick: () => o.setFormat(id) })));
  items.push('sep', { section: t('common.frameRate') }, ...FRAME_RATES.map((r): MenuItem => ({ label: t('common.nFps', { n: r.label }), icon: Math.abs(r.fps - o.fps) < 1e-6 ? 'check' : undefined, onClick: () => o.setFps(r.fps) })));
  return items;
}

/** format, frame rate, compositions, view, versions, help and settings, for the narrow bar; `versions` opens their list under the button */
function moreMenu(e: MouseEvent, o: FormatChoice, versions: (anchor: HTMLElement) => void) {
  const btn = e.currentTarget as HTMLElement, r = btn.getBoundingClientRect();
  openMenu({ clientX: r.right, clientY: r.bottom + 4 }, [
    ...formatItems(o),
    'sep',
    { section: t('views.view') },
    ...VIEWS.map((id): MenuItem => ({ label: t(VIEW_LABEL[id]), icon: prefs.value.view === id ? 'check' : undefined, onClick: () => setView(id) })),
    'sep',
    { label: t('topbar.versions'), icon: 'clock', onClick: () => versions(btn) },
    { label: t('common.helpAndGuidedTours'), icon: 'help', onClick: () => helpMenu({ currentTarget: btn } as unknown as MouseEvent, 'editor') },
    { label: t('common.settings'), icon: 'gear', onClick: () => { settingsOpen.value = true; } },
  ]);
}

export function TopBar() {
  const doc = S.doc.value, c = comp.value, save = S.save.value, project = S.project.value;
  const [exp, setExp] = useState<HTMLElement | null>(null);
  const asked = exportAsked.value;
  useEffect(() => { if (asked) setExp(document.querySelector<HTMLElement>('[data-tour="export"]')); }, [asked]);
  const [ver, setVer] = useState<HTMLElement | null>(null);
  const [hist, setHist] = useState<HTMLElement | null>(null);
  const [fmts, setFmts] = useState<HTMLElement | null>(null);
  const panel = panelState(), doneWaiting = panel !== null && 'blob' in panel && !panel.saved, progressing = queueProgress();
  // this project first of those last opened (plan S3.3)
  useEffect(() => { noteOpened(project.id); }, [project.id]);
  // the exports an earlier page of this project left unfinished, back in the list to be taken up again (plan D11)
  useEffect(() => {
    let live = true;
    restoreUnfinished(project.id).then((n) => { if (live && n) toast(t('export.interruptedFound'), 'info', 12_000); }, () => {});
    return () => { live = false; };
  }, [project.id]);
  const cp = pointer('compositions', S.compId.value);
  const fmt = FORMATS.find((f) => f[2] === c.width && f[3] === c.height)?.[0] ?? 'custom';
  const setFormat = (id: string) => {
    const f = FORMATS.find((x) => x[0] === id);
    if (!f) return;
    commit(t('topbar.formatName', { name: f[1] }), [{ op: 'replace', path: `${cp}/width`, value: f[2] }, { op: 'replace', path: `${cp}/height`, value: f[3] }]);
  };
  const comps = Object.entries(doc.compositions);
  const studio = prefs.value.view === 'studio';
  const choice: FormatChoice = { fmt, fps: c.fps, setFormat, setFps: (n) => commit(t('common.frameRate'), [{ op: 'replace', path: `${cp}/fps`, value: n }]), comps: comps.length > 1 ? comps.map(([id, x]) => [id, x.name] as [string, string]) : [] };
  return (
    <header class={`topbar${studio ? ' in-studio' : ''}`} {...windowBar}>
      <a class="brand" href="/" title={t('topbar.allProjects')} onClick={leave}><Brand /></a>
      <button class="icon-btn sm recent-btn" data-recent title={t('topbar.recentProjects')} aria-label={t('topbar.recentProjects')} aria-haspopup="menu" onClick={(e) => void recentMenu(e as unknown as MouseEvent, project.id)}><Icon name="chevronDown" /></button>
      <span class="sep" />
      <div class="project" data-tour="project">
        <input class="title" value={project.name} title={project.name} spellcheck={false} aria-label={t('topbar.projectName')}
          style={{ width: `${Math.max(6, project.name.length + 1)}ch` }}
          onChange={(e) => rename((e.target as HTMLInputElement).value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
        <span class={`save-state ${save === 'saved' ? '' : save === 'error' || saveHeld.value ? 'error' : 'dirty'}`} title={t('topbar.projectId', { id: project.id })}>
          <i class="dot" /><span>{saveHeld.value === 'signedOut' ? t('saveHeld.signedOutTitle') : save === 'saved' ? t('topbar.saved') : save === 'saving' ? t('topbar.saving') : save === 'error' ? t('topbar.notSaved') : t('topbar.modified')}</span>
        </span>
        <button class="icon-btn" data-tour="versions" title={t('topbar.versions')} onClick={(e) => setVer(ver ? null : (e.currentTarget as HTMLElement))}><Icon name="clock" /></button>
        {ver && <VersionsPop anchor={ver} onClose={() => setVer(null)} />}
        {comparing.value && <VersionCompare {...comparing.value} onClose={() => { comparing.value = null; }} />}
        <button class="icon-btn" data-history title={t('history.title')} aria-label={t('history.title')} onClick={(e) => setHist(hist ? null : (e.currentTarget as HTMLElement))}><Icon name="undo" /></button>
        {hist && <HistoryPop anchor={hist} onClose={() => setHist(null)} />}
      </div>
      {!studio && comps.length > 1 && <div style={{ width: 170 }} class="hide-sm"><Select value={S.compId.value} options={comps.map(([id, x]) => [id, x.name])} onChange={(v) => { S.compId.value = v; S.selection.value = []; }} /></div>}
      <span class="grow" />
      <ViewSwitch size="lg" />
      <span class="grow" />
      <div class="group" data-tour="history">
        <button class="icon-btn" title={undoLabel.value ? t('topbar.undoActionCtrlZ', { action: undoLabel.value }) : t('topbar.undoCtrlZ')} disabled={!canUndo.value} onClick={undo}><Icon name="undo" /></button>
        <button class="icon-btn" title={redoLabel.value ? t('topbar.redoActionCtrlShift', { action: redoLabel.value }) : t('topbar.redoCtrlShiftZ')} disabled={!canRedo.value} onClick={redo}><Icon name="redo" /></button>
      </div>
      <span class="sep" />
      <div class="settings" data-tour="format">
        <div style={{ width: 168 }} class="hide-sm">
          <Select value={fmt} options={[...FORMATS.map(([id, label]) => [id, label] as [string, string]), ...(fmt === 'custom' ? [['custom', `${c.width}×${c.height}`] as [string, string]] : [])]} onChange={setFormat} />
        </div>
        <div style={{ width: 84 }}>
          <Select value={String(c.fps)} options={rateOptions(c.fps)} onChange={(v) => choice.setFps(Number(v))} />
        </div>
      </div>
      <button class="icon-btn" data-formats title={t('formats.title')} aria-label={t('formats.title')} onClick={(e) => setFmts(fmts ? null : (e.currentTarget as HTMLElement))}><Icon name="frame" /></button>
      {fmts && <FormatsPop anchor={fmts} onClose={() => setFmts(null)} />}
      <HelpButton page="editor" />
      <button class="icon-btn" data-tour="settings" title={t('common.settingsCtrl')} onClick={() => { settingsOpen.value = true; }}><Icon name="gear" /></button>
      {/* an export goes on with the popover closed (plan D11): the button says how far, and a finished file waits for the next open */}
      <button class="btn primary" data-tour="export" title={doneWaiting ? t('topbar.exportReady') : undefined} onClick={(e) => setExp(exp ? null : (e.currentTarget as HTMLElement))}>
        <Icon name="download" />{doneWaiting && <i class="export-dot" />}<span class="label">{progressing !== null && !exp ? `${Math.floor(progressing * 100)} %` : t('common.export')}</span>
      </button>
      {/* narrow screens: what no longer fits in the bar moves here */}
      <button class="icon-btn more-btn" title={t('topbar.moreOptions')} aria-label={t('topbar.moreOptions')} onClick={(e) => moreMenu(e as unknown as MouseEvent, choice, setVer)}><Icon name="more" /></button>
      <AccountMenu inProject />
      <WindowControls />
      {exp && <ExportPop anchor={exp} onClose={() => setExp(null)} />}
      {galleryVideo.value && <GalleryDialog video={galleryVideo.value} onClose={() => { galleryVideo.value = null; }} />}
    </header>
  );
}

export const notify = toast;
