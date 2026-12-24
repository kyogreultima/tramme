// Exports put in line: each is run on the film as it was when it was asked
// for, one at a time, so the editor stays usable while they go; one can be
// taken out of the line or stopped without stopping the others, the running
// one paused and taken up again, the waiting ones put in another order, a
// failed or stopped one asked again with the same choices (plan D11).

export interface ExportJob {
  id: string;
  /** what the list shows */
  label: string;
  format: string;
  [extra: string]: unknown;
}

export type JobStatus = 'waiting' | 'running' | 'done' | 'error' | 'cancelled';

export interface QueuedJob<R = unknown> extends ExportJob {
  status: JobStatus;
  /** 0 to 1 while it runs */
  progress?: number;
  /** what the export says of itself while it runs (its stage, the time left, a small picture…) */
  details?: Record<string, unknown>;
  /** held by a pause (the running one) */
  paused?: boolean;
  error?: string;
  /** what stopped it, as thrown (a layer that failed, for an export made without it) */
  failure?: unknown;
  result?: R;
}

/** what a running export is given besides its signal: a promise while it is paused, and its own words on how it goes */
export interface ExportControl {
  paused: () => Promise<void> | null;
  report: (details: Record<string, unknown>) => void;
}

type Exec<R> = (job: ExportJob, signal: AbortSignal, progress: (done: number, total: number) => void, control: ExportControl) => Promise<R>;

export class ExportQueue<R = unknown> {
  jobs: QueuedJob<R>[] = [];
  /** called whenever a job changes: the list is drawn again */
  onChange?: () => void;
  /** called once a job is over (done, failed or stopped) */
  onEnd?: (job: QueuedJob<R>) => void;
  /** called with the jobs that leave the list */
  onClear?: (jobs: QueuedJob<R>[]) => void;
  private running: { id: string; abort: AbortController } | null = null;
  private waiting: (() => void)[] = [];
  /** the pause of the running export: the promise it waits on, and what ends it */
  private gate: { promise: Promise<void>; open: () => void } | null = null;
  private seq = 0;

  private exec: Exec<R>;

  constructor(exec: Exec<R>) { this.exec = exec; }

  add(job: ExportJob) {
    this.jobs = [...this.jobs, { ...job, status: 'waiting' }];
    this.changed();
    void this.pump();
  }

  /** a waiting export is taken out of the line, the running one is stopped (paused or not) */
  cancel(id: string) {
    const job = this.jobs.find((j) => j.id === id);
    if (!job) return;
    if (job.status === 'waiting') { this.set(id, { status: 'cancelled' }); this.onEnd?.(this.find(id)!); }
    else if (job.status === 'running') { this.running?.abort.abort(); this.openGate(); }
  }

  /** the running export holds: a film at the end of the segment under way, a picture before its next frame */
  pause(id: string) {
    if (this.running?.id !== id || this.gate) return;
    let open = () => {};
    const promise = new Promise<void>((r) => { open = r; });
    this.gate = { promise, open };
    this.set(id, { paused: true });
  }

  resume(id: string) {
    if (this.running?.id !== id) return;
    this.openGate();
    this.set(id, { paused: false });
  }

  /** a waiting export moved up (delta < 0) or down among the waiting ones */
  move(id: string, delta: number) {
    const waiting = this.jobs.filter((j) => j.status === 'waiting');
    const from = waiting.findIndex((j) => j.id === id), to = Math.max(0, Math.min(waiting.length - 1, from + delta));
    if (from < 0 || from === to) return;
    const order = [...waiting];
    order.splice(to, 0, ...order.splice(from, 1));
    // the waiting ones take their new order in the places they held
    let w = 0;
    this.jobs = this.jobs.map((j) => (j.status === 'waiting' ? order[w++] : j));
    this.changed();
  }

  /** a failed or stopped export asked again with the same choices, at the end of the line; its new id */
  retry(id: string): string | null {
    const job = this.find(id);
    if (!job || (job.status !== 'error' && job.status !== 'cancelled')) return null;
    const { status: _s, progress: _p, details: _d, paused: _pa, error: _e, failure: _f, result: _r, ...again } = job;
    const copy = { ...again, id: `${job.id.replace(/~\d+$/, '')}~${++this.seq}` };
    this.add(copy);
    return copy.id;
  }

  /** a job over already, shown in the list (an export a closed page left unfinished, to be taken up again) */
  restore(job: QueuedJob<R>) {
    if (this.find(job.id)) return;
    this.jobs = [...this.jobs, job];
    this.changed();
  }

  /** the finished, failed and cancelled ones leave the list */
  clearFinished() {
    const gone = this.jobs.filter((j) => j.status !== 'waiting' && j.status !== 'running');
    this.jobs = this.jobs.filter((j) => j.status === 'waiting' || j.status === 'running');
    this.changed();
    if (gone.length) this.onClear?.(gone);
  }

  /** resolves when nothing waits or runs */
  idle(): Promise<void> {
    return this.busy() ? new Promise((r) => this.waiting.push(r)) : Promise.resolve();
  }

  find(id: string) { return this.jobs.find((j) => j.id === id); }
  busy() { return this.running !== null || this.jobs.some((j) => j.status === 'waiting'); }
  private changed() { this.onChange?.(); }
  private set(id: string, patch: Partial<QueuedJob<R>>) {
    this.jobs = this.jobs.map((j) => (j.id === id ? { ...j, ...patch } : j));
    this.changed();
  }
  private openGate() { const g = this.gate; this.gate = null; g?.open(); }

  private async pump() {
    if (this.running) return;
    for (let next = this.jobs.find((j) => j.status === 'waiting'); next; next = this.jobs.find((j) => j.status === 'waiting')) {
      const abort = new AbortController(), id = next.id;
      this.running = { id, abort };
      this.set(id, { status: 'running', progress: 0, paused: false });
      // a total of 0 (a step that counts nothing yet) keeps the progress where it was
      const progress = (done: number, total: number) => { if (total > 0) this.set(id, { progress: Math.min(1, done / total) }); };
      const control: ExportControl = {
        paused: () => this.gate?.promise ?? null,
        report: (details) => this.set(id, { details: { ...this.find(id)?.details, ...details } }),
      };
      try {
        const result = await this.exec(next, abort.signal, progress, control);
        this.set(id, { status: 'done', progress: 1, paused: false, result });
      } catch (e) {
        const stopped = (e as Error).name === 'AbortError';
        this.set(id, stopped ? { status: 'cancelled', paused: false } : { status: 'error', paused: false, error: (e as Error).message, failure: e });
      }
      this.openGate();
      this.running = null;
      this.onEnd?.(this.find(id)!);
    }
    for (const r of this.waiting.splice(0)) r();
  }
}
