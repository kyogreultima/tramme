// How an export goes, said while it runs (plan D11): its stage (preparing the
// encoder, the frames, a pause, writing the file, checking it), the time left
// over the frames (a moving average of the time a frame takes, a pause not
// counted), and the percentage the tab's title shows.

import { t } from './i18n/index.ts';

export type ExportStage = 'preparing' | 'frames' | 'paused' | 'writing' | 'verifying';

export interface ExportDetails {
  stage: ExportStage;
  done: number;
  total: number;
  /** seconds left for the frames, once a few were timed */
  left?: number;
  /** the bytes written and those expected (plan D3) */
  weight?: { bytes: number; estimate: number };
  /** a small picture of the frame under way, as a data URL */
  preview?: string;
}

/** the time a frame takes, averaged as it goes (each new frame weighs a tenth); a pause leaves it as it was */
export class FrameClock {
  private last: number | null = null;
  private lastDone = 0;
  private perFrame: number | null = null;
  private timed = 0;
  private readonly weight: number;
  private readonly warm: number;
  constructor(weight = 0.1, warm = 5) { this.weight = weight; this.warm = warm; }

  /** `done` frames at `now` (ms) */
  tick(done: number, now: number) {
    if (this.last !== null && done > this.lastDone) {
      const each = (now - this.last) / 1000 / (done - this.lastDone);
      this.perFrame = this.perFrame === null ? each : this.perFrame + this.weight * (each - this.perFrame);
      this.timed += done - this.lastDone;
    }
    this.last = now; this.lastDone = done;
  }

  /** after a pause: the time it lasted is not a frame's */
  restart() { this.last = null; }

  /** seconds left for `total` frames, unknown until a few were timed */
  left(done: number, total: number): number | undefined {
    return this.perFrame === null || this.timed < this.warm ? undefined : Math.max(0, (total - done) * this.perFrame);
  }
}

/** a time left as people say it: under a minute in seconds, then minutes and seconds, then hours and minutes */
export function fmtLeft(s: number): string {
  if (s < 57.5) return t('export.leftSeconds', { s: Math.max(5, Math.round(s / 5) * 5) });
  if (s < 3600) { const tens = Math.round(s / 10), m = Math.floor(tens / 6); return t('export.leftMinutes', { m, s: String((tens % 6) * 10).padStart(2, '0') }); }
  const mins = Math.round(s / 60);
  return t('export.leftHours', { h: Math.floor(mins / 60), m: String(mins % 60).padStart(2, '0') });
}

/** what the progress line says at each stage */
export function stageText(d: ExportDetails): string {
  switch (d.stage) {
    case 'preparing': return t('export.preparingEncoder');
    case 'paused': return t('export.pausedAt', { done: d.done, total: d.total });
    case 'writing': return t('export.writing');
    case 'verifying': return t('export.verifying');
    default: return d.left === undefined ? t('common.frameDoneTotal', { done: d.done, total: d.total }) : t('export.framesLeft', { done: d.done, total: d.total, left: fmtLeft(d.left) });
  }
}

/** the tab's title while exports run: "42 % · <title>", the title as it was otherwise */
export function titleWith(title: string, progress: number | null): string {
  const bare = title.replace(/^\d+ % · /, '');
  return progress === null ? bare : `${Math.floor(progress * 100)} % · ${bare}`;
}
