// The exports in line, under the export button: what waits (in an order that can
// be changed), what runs with its progress and time left (paused or not), what
// is done and can be saved, what failed or stopped and can be asked again with
// the same choices, or taken up where it stopped (plan D11).

import { exportQueue, queueVersion, type QueuedExport } from '../export-queue.ts';
import { stageText, type ExportDetails } from '../export-progress.ts';
import { saveBlob, saveLabel } from '../download.ts';
import { t } from '../i18n/index.ts';
import { plainRenderMessage } from '../render-message.ts';
import { explainExportError } from '../export-error.ts';
import { Icon } from './icons.tsx';

export function ExportQueueList() {
  void queueVersion.value;
  const jobs = exportQueue.jobs;
  if (!jobs.length) return null;
  const finished = jobs.some((j) => j.status !== 'waiting' && j.status !== 'running');
  const waiting = jobs.filter((j) => j.status === 'waiting');
  return (
    <div class="export-queue">
      <div class="export-queue-head"><span>{t('topbar.queue')}</span>{finished && <button class="btn sm ghost" onClick={() => exportQueue.clearFinished()}>{t('topbar.clearQueue')}</button>}</div>
      {jobs.map((j) => {
        const details = j.details as ExportDetails | undefined, kept = !!(j as unknown as QueuedExport).resumeId, w = waiting.indexOf(j);
        return (
          <div key={j.id} class={`export-job ${j.status}`}>
            <span class="name" title={j.label}>{j.label}</span>
            {j.status === 'running' && <div class="progress"><i style={{ width: `${Math.round((j.progress ?? 0) * 100)}%` }} /></div>}
            {j.status === 'waiting' && <span class="faint">{t('topbar.queueWaiting')}</span>}
            {j.status === 'cancelled' && <span class="faint">{t('topbar.queueCancelled')}</span>}
            {j.status === 'error' && <span class="err">{kept ? t('topbar.queueInterrupted') : t('topbar.queueFailed')}</span>}
            {j.status === 'done' && j.result && <button class="btn sm" onClick={() => void saveBlob(j.result!.blob, j.result!.name)}><Icon name="download" />{saveLabel()}</button>}
            {j.status === 'done' && j.result?.subtitles && <button class="btn sm" onClick={() => void saveBlob(j.result!.subtitles!.blob, j.result!.subtitles!.name)}><Icon name="download" />{t('export.saveSubtitles', { ext: j.result.subtitles.name.split('.').pop()!.toUpperCase() })}</button>}
            {j.status === 'running' && <button class="icon-btn xs" title={j.paused ? t('export.resume') : t('export.pause')} onClick={() => (j.paused ? exportQueue.resume(j.id) : exportQueue.pause(j.id))}><Icon name={j.paused ? 'play' : 'pause'} /></button>}
            {j.status === 'waiting' && waiting.length > 1 && <>
              <button class="icon-btn xs" title={t('topbar.queueUp')} disabled={w === 0} onClick={() => exportQueue.move(j.id, -1)}><Icon name="chevronUp" /></button>
              <button class="icon-btn xs" title={t('topbar.queueDown')} disabled={w === waiting.length - 1} onClick={() => exportQueue.move(j.id, 1)}><Icon name="chevronDown" /></button>
            </>}
            {(j.status === 'error' || j.status === 'cancelled') && <button class="btn sm" onClick={() => exportQueue.retry(j.id)}><Icon name="redo" />{kept ? t('topbar.queueResume') : t('topbar.queueRetry')}</button>}
            {(j.status === 'waiting' || j.status === 'running') && <button class="icon-btn xs" title={t('topbar.cancelExport')} onClick={() => exportQueue.cancel(j.id)}><Icon name="x" /></button>}
            {j.status === 'running' && details && <div class="why faint">{stageText(details)}</div>}
            {/* why it failed, in a sentence under its name; the engine's own words stay in the tooltip */}
            {j.status === 'error' && j.error && <div class="why" title={j.error}>{kept ? j.error : plainRenderMessage(explainExportError(j.failure ?? new Error(j.error), (j as unknown as QueuedExport).doc).text)}</div>}
          </div>
        );
      })}
    </div>
  );
}
