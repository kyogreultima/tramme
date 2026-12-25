// The exports, run in this page one at a time, each on a copy of the film as it
// was when it was asked for (the editor can go on). The export button and the
// list are one thing (plan D11): the button puts its export in line and the
// panel follows it, closed or open. While exports run, the tab's title says how
// far they are, closing the tab asks first, and the end is told (a system
// notification when the editor is in the background). An export a closed or
// crashed page left unfinished comes back in the list, to be taken up again at
// its last segment written (export-resume.ts).

import { effect, signal } from '@preact/signals';
import type { Registry, TrammeDoc } from '@tramme/core';
import { ExportQueue, type ExportJob, type QueuedJob } from './exports.ts';
import { FrameClock, titleWith, type ExportDetails } from './export-progress.ts';
import type { ExportProject } from './export-project.ts';
import { safeName } from './files.ts';
import { VIDEO, type WebFormat } from './formats.ts';
import { recordExportPace } from './export-pace.ts';
import { t } from './i18n/index.ts';
import { S } from './state.ts';
import { THUMB_W, thumbOf } from './verify-export.ts';

/** what a queued export needs, taken when it was asked for */
export interface QueuedExport extends ExportJob {
  format: WebFormat;
  doc: TrammeDoc;
  base: string;
  compId: string;
  registry: Registry;
  /** the project's name, for the file */
  project: string;
  /** the project's id: its web scenes are read from it */
  projectId?: string;
  samples?: number;
  depth: 8 | 10;
  range?: [number, number];
  t: number;
  /** rendered at this scale and rate, the document unchanged (a place's size, plan D1) */
  scale?: number;
  fps?: number;
  /** the rest of the export's choices (quality, weight, sound…, plans D3 to D8), as the panel gave them */
  encode?: Partial<import('./webexport.ts').WebExportOptions>;
  /** the file chosen at the click, written as the film is made (plan D4) */
  picked?: FileSystemFileHandle | null;
  /** encoded in software from the start (plan D10) */
  software?: boolean;
  /** the layers left out of this export (one that stopped an earlier one) */
  skip?: import('./webexport.ts').FailedLayer[];
  /** where it was asked: a copy is kept in that project only (export-project.ts) */
  where?: ExportProject;
  /** the segments it takes up again, when they were kept (plan D11); its own id otherwise */
  resumeId?: string;
  /** the file's name without its extension (a pattern's, plan D14); the project's otherwise */
  fileName?: string;
  /** done once the file is made (the shorts: saved and kept in renders/) */
  after?: (r: Exported) => Promise<void>;
}

export interface Exported {
  blob: Blob; name: string; ext: string; seconds: number; warnings: string[];
  savedAs?: string;
  check?: import('./verify-export.ts').ExportCheck;
  /** the captions as a file of their own, named as the film (plan D17) */
  subtitles?: { blob: Blob; name: string };
}

/** changes whenever a job of the queue does: what draws the list follows it */
export const queueVersion = signal(0);

/** what is kept of a job to make it again after the page closed: all but what lives only in this page */
const lasting = (j: QueuedExport) => {
  const { registry: _r, picked: _p, after: _a, ...rest } = j;
  return rest;
};

export const exportQueue = new ExportQueue<Exported>(async (job, signal, progress, control) => {
  const j = job as QueuedExport, t0 = performance.now();
  const { exportInBrowser } = await import('./webexport.ts');
  const clock = new FrameClock();
  let details: ExportDetails = { stage: 'frames', done: 0, total: 0 }, shown = 0;
  const report = (patch: Partial<ExportDetails>) => { details = { ...details, ...patch }; control.report(details as unknown as Record<string, unknown>); };
  const r = await exportInBrowser(j.doc, j.base, j.format, {
    compId: j.compId, registry: j.registry, samples: j.samples, depth: j.depth, range: j.range, t: j.t, projectId: j.projectId,
    ...j.encode, scale: j.scale ?? j.encode?.scale, fps: j.fps ?? j.encode?.fps, picked: j.picked, software: j.software,
    resume: { id: j.resumeId ?? j.id, job: lasting(j) },
    signal,
    paused: control.paused,
    onPreparing: () => report({ stage: 'preparing' }),
    onPaused: (on) => { if (!on) clock.restart(); report({ stage: on ? 'paused' : 'frames' }); },
    onWriting: () => report({ stage: 'writing', left: undefined }),
    onVerifying: () => report({ stage: 'verifying' }),
    onProgress: (done, total, weight) => {
      progress(done, total);
      clock.tick(done, performance.now());
      if (done % 3 === 0 || done === total) report({ stage: details.stage === 'paused' ? 'paused' : 'frames', done, total, left: clock.left(done, total), ...(weight ? { weight } : {}) });
    },
    // a small picture of the frame under way, once a second
    onFrame: (_k, picture) => {
      const now = performance.now();
      if (now - shown < 1000 || typeof OffscreenCanvas === 'undefined') return;
      shown = now;
      const rgb = thumbOf(picture, picture.width, picture.height), h = rgb.length / 4 / THUMB_W;
      const c = document.createElement('canvas'); c.width = THUMB_W; c.height = h;
      c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(rgb), THUMB_W, h), 0, 0);
      report({ preview: c.toDataURL('image/jpeg', 0.7) });
    },
  });
  const stem = safeName(j.project);
  const done: Exported = {
    blob: r.blob, ext: r.ext, name: r.savedAs ?? (j.fileName ? `${j.fileName}.${r.ext}` : j.format === 'svg' ? `${stem}_${j.t.toFixed(2)}.svg` : `${stem}.${r.ext}`), seconds: (performance.now() - t0) / 1000,
    warnings: r.check && !r.check.ok ? [...r.warnings, t('export.checkFailed'), ...r.check.problems] : r.warnings,
    ...(r.savedAs ? { savedAs: r.savedAs } : {}), ...(r.check ? { check: r.check } : {}),
  };
  // the pace of this device (plan D20): what the panel says a long film would take here
  if (VIDEO.has(j.format)) {
    const c = j.doc.compositions[j.compId], scale = j.scale ?? j.encode?.scale ?? 1, fps = j.fps ?? j.encode?.fps ?? c?.fps ?? 30;
    if (c) recordExportPace(c.width * scale, c.height * scale, Math.round((j.range ? j.range[1] - j.range[0] : c.duration) * fps), done.seconds);
  }
  if (r.subtitles) done.subtitles = { blob: r.subtitles.blob, name: `${done.name.replace(/\.[^./]+$/, '')}.${r.subtitles.ext}` };
  await j.after?.(done);
  return done;
});
exportQueue.onChange = () => { queueVersion.value++; };

/** the panel is open: the end of the export it follows is seen there, not told */
export const panelOpen = signal(false);
/** the export the panel follows (the last one its button started) */
export const panelJob = signal<string | null>(null);

// told at the end: in the editor, or by the system when the editor is in the background
exportQueue.onEnd = (job) => {
  if (job.status === 'cancelled' || (panelOpen.peek() && panelJob.peek() === job.id && !document.hidden)) return;
  void import('./notify.ts').then(({ notify }) => job.status === 'done'
    ? notify('Tramme', t('export.doneNotify', { name: (job.result as Exported | undefined)?.name ?? job.label }))
    : notify('Tramme', t('export.failedNotify', { name: job.label }), 'error'));
};
// an export that leaves the list leaves its kept segments too
exportQueue.onClear = (jobs) => {
  const ids = jobs.map((j) => (j as unknown as QueuedExport).resumeId).filter((id): id is string => !!id);
  if (ids.length) void import('./export-resume.ts').then((m) => Promise.all(ids.map((id) => m.forgetExport(id))));
};

/** how far the running export is, 0 to 1, null when none runs */
export function queueProgress(jobs: QueuedJob<Exported>[] = exportQueue.jobs): number | null {
  const running = jobs.find((j) => j.status === 'running');
  return running ? running.progress ?? 0 : null;
}

// the tab's title says how far, and closing the tab asks first, while exports run
const leaving = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
let watching = false;
if (typeof document !== 'undefined') effect(() => {
  void queueVersion.value;
  const title = titleWith(document.title, queueProgress());
  if (title !== document.title) document.title = title;
  const busy = exportQueue.busy();
  if (busy && !watching) addEventListener('beforeunload', leaving);
  else if (!busy && watching) removeEventListener('beforeunload', leaving);
  watching = busy;
});

/** the exports an earlier page of this project left unfinished, back in the list to be taken up again */
export async function restoreUnfinished(projectId: string): Promise<number> {
  const { unfinishedExports } = await import('./export-resume.ts');
  let n = 0;
  for (const state of await unfinishedExports()) {
    const kept = state.job as Omit<QueuedExport, 'registry'> | undefined;
    if (kept && !(kept.id && kept.label && kept.format)) continue;
    if (!kept || kept.projectId !== projectId || exportQueue.jobs.some((j) => (j as unknown as QueuedExport).resumeId === state.id)) continue;
    const done = state.segments.at(-1)?.to ?? 0;
    exportQueue.restore({ ...kept, id: `${kept.id}~kept`, resumeId: state.id, registry: S.registry.peek(), status: 'error', error: t('export.interrupted', { done }) } as unknown as QueuedJob<Exported>);
    n++;
  }
  return n;
}
