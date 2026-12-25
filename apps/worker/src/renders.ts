// Export in the cloud: a project rendered on a server as the desktop export
// renders it (the command line, in the renderer container, apps/renderer), its
// film kept with the project (renders/cloud-<job>.mp4). A signed-in person asks
// for it; the job waits in the queue (RenderQueue, one at a time, the plans with
// a priority first) and says where it is until the film is there.
//
//   POST /api/projects/<id>/renders {comp?, profile?, render?, format?, level?, size?, fps?, from?, to?, transparent?}
//                                                       a job (above 1080p, a 4K export: the plans that have it); the settings read by
//                                                       core's export-settings.ts, what is not valid left out
//   GET  /api/renders                                                  this person's jobs, the newest first
//   GET  /api/renders/<job>                                            one, and where it is
//
// In the workspace: renders/<job>.json, the job's record. A server of one (`pnpm dev`, the private mode) has the
// same routes on its own projects, rendered by the renderer started on this machine (RENDERER_URL). Once a
// job of an account is over, the backend mails its owner (the page may be closed).

import { internal } from './accounts.ts';

import { DurableObject } from 'cloudflare:workers';
import { HttpError, json, prefixedBucket, readJson, storageRoute, workspacePrefix, type Bucket, type Edge } from '@tramme/api';
import { exportSizeOf, type ExportLevel } from '@tramme/core/export-levels';
import { cloudFile, cloudQuery, readCloudSettings, type CloudSettings } from '@tramme/core/export-settings';
import { termsOf } from '@tramme/plans';
import type { Env } from './http.ts';
import { limitsOn } from './limits.ts';

export type Quality = '1080p' | '4k';
/** what a job makes: the film, or the Premiere Pro timeline with its clips (a zip) */
export type Format = 'mp4' | 'premiere';
export interface Job {
  id: string;
  project: string;
  quality: Quality;
  /** none: the film */
  format?: Format;
  profile?: 'master';
  /** the render profile (packages/render/src/profiles.ts): fast, or faithful when absent */
  render?: 'fast';
  /** the film's settings, as the export panel or the command line gave them (plan D20): kind, quality, size, rate, part, transparency */
  settings?: CloudSettings;
  /** a job made before the settings: its quality alone (read as settings.level) */
  level?: ExportLevel;
  comp?: string;
  status: 'queued' | 'rendering' | 'done' | 'failed';
  createdAt: string;
  updatedAt: string;
  /** the film, a file of the project, once done */
  file?: string;
  error?: string;
  /** a plan whose jobs go first (Pro) */
  priority: boolean;
  /** the account that asked for it (none on a server of one): told by mail when it is over */
  userId?: string;
  /** the render under way, as the renderer knows it, and when it started */
  renderId?: string;
  startedAt?: string;
}

/** a job's settings, those of a job made before them included (its quality alone) */
export const settingsOf = (job: Pick<Job, 'settings' | 'level'>): CloudSettings => job.settings ?? (job.level ? { level: job.level } : {});

const JOB = (id: string) => `renders/${id}.json`;
const newJob = () => `${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}-${Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 6)}`;

export async function readJob(files: Bucket, id: string): Promise<Job | null> {
  if (!/^[0-9]{14}-[a-z0-9]{1,8}$/.test(id)) return null;
  const o = await files.get(JOB(id));
  return o ? await o.json<Job>() : null;
}
const writeJob = (files: Bucket, job: Job) => files.put(JOB(job.id), JSON.stringify(job), { httpMetadata: { contentType: 'application/json' } });

/** the export routes of a signed-in person: undefined when the request is not one of them */
export async function renderRoute(req: Request, env: Env, edge: Pick<Edge, 'workspaceId' | 'plan'> & { userId?: string }, files: Bucket, queue: (ws: string, job: Job) => Promise<void>): Promise<Response | undefined> {
  const url = new URL(req.url);
  const parts = url.pathname.split('/').slice(2);
  const m = req.method;
  if (parts[0] === 'projects' && parts[2] === 'renders' && parts.length === 3 && m === 'POST') {
    const project = parts[1];
    // the project must be there (its manifest), read through the storage routes
    const info = await storageRoute(new Request(new URL(`/api/projects/${project}`, url)), files, new URL(`/api/projects/${project}`, url)).catch(() => null);
    if (!info?.ok) throw new HttpError(404, 'project not found');
    const body = await readJson<{ comp?: unknown; format?: unknown; profile?: unknown; render?: unknown } & Record<string, unknown>>(req);
    const settings = body.format === 'premiere' ? {} : readCloudSettings(body);
    // the film is rendered at the project's size, or the size asked: above 1080p, it is a 4K export
    const { manifest } = (await info.json()) as { manifest: { width?: number; height?: number } };
    const w = manifest.width ?? 0, h = manifest.height ?? 0, sized = settings.size ? exportSizeOf(w, h, settings.size) : null;
    const quality: Quality = (sized?.width ?? w) * (sized?.height ?? h) > 1920 * 1080 ? '4k' : '1080p';
    const terms = termsOf(edge.plan);
    if (quality === '4k' && limitsOn(env) && !terms.export4k) return json({ error: 'plan_limit', limit: 'export4k', max: false }, 403);
    const now = new Date().toISOString();
    const job: Job = {
      id: newJob(), project, quality, ...(body.format === 'premiere' ? { format: 'premiere' as const } : {}), ...(typeof body.comp === 'string' && /^[\w-]{1,64}$/.test(body.comp) ? { comp: body.comp } : {}),
      ...(body.profile === 'master' && body.format !== 'premiere' ? { profile: 'master' as const } : {}),
      ...(body.render === 'fast' && body.format !== 'premiere' ? { render: 'fast' as const } : {}),
      ...(Object.keys(settings).length ? { settings } : {}),
      status: 'queued', createdAt: now, updatedAt: now, priority: terms.priorityQueue, ...(edge.userId ? { userId: edge.userId } : {}),
    };
    await writeJob(files, job);
    await queue(edge.workspaceId, job);
    return json(job, 202);
  }
  if (parts[0] !== 'renders') return undefined;
  if (parts.length === 1 && m === 'GET') {
    const list = await files.list({ prefix: 'renders/' });
    const jobs = (await Promise.all(list.objects.map((o) => readJob(files, o.key.slice('renders/'.length, -'.json'.length))))).filter((j): j is Job => !!j);
    return json(jobs.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 50));
  }
  if (parts.length === 2 && m === 'GET') {
    const job = await readJob(files, parts[1]);
    if (!job) throw new HttpError(404, 'not found');
    return json(job);
  }
  throw new HttpError(404, 'unknown route');
}

/** where a render is, as its renderer says */
export interface RenderState { status: 'rendering' | 'done' | 'failed'; error?: string }

/**
 * What renders a project (the renderer container, the one started on this machine, or a stand-in in the tests), a
 * render at a time, without a request held for its length: started with the project's archive, asked where it is,
 * its film taken (a response is kept as it arrives), then let go.
 */
export interface Renderer {
  start(archive: ArrayBuffer, job: Job): Promise<string>;
  state(id: string): Promise<RenderState>;
  film(id: string): Promise<ArrayBuffer | Response>;
  drop(id: string): Promise<void>;
}

/** how often the queue asks the renderer where a render is (each question also keeps the container awake) */
export const POLL_MS = 15_000;
/** a render still going after this long is taken as stuck */
const MAX_RENDER_MS = 4 * 60 * 60_000;

/** a response kept without holding it whole (a Premiere export weighs gigabytes): streamed at its announced length */
function streamed(res: Response): ArrayBuffer | ReadableStream | Promise<ArrayBuffer> {
  const length = Number(res.headers.get('content-length'));
  const Fixed = (globalThis as { FixedLengthStream?: new (n: number) => TransformStream }).FixedLengthStream;
  if (!res.body || !Fixed || !(length > 0)) return res.arrayBuffer();
  const { readable, writable } = new Fixed(length);
  void res.body.pipeTo(writable);
  return readable;
}

/** a server of one keeps its projects at the bucket's root: its jobs have no workspace */
export const SERVER = '';

/** the files of a workspace, or the server's own */
const filesOf = (bucket: Bucket, workspaceId: string) => (workspaceId === SERVER ? bucket : prefixedBucket(bucket, workspacePrefix(workspaceId)));

/** a job and the way to change its record */
async function jobAt(bucket: Bucket, workspaceId: string, jobId: string) {
  const files = filesOf(bucket, workspaceId);
  const job = await readJob(files, jobId);
  const step = async (change: Partial<Job>) => { Object.assign(job!, change, { updatedAt: new Date().toISOString() }); await writeJob(files, job!); };
  return { files, job, step };
}

/** a job started: the project's archive handed to the renderer, the record saying it renders (or why it cannot) */
export async function startJob(bucket: Bucket, workspaceId: string, jobId: string, render: Renderer): Promise<Job | null> {
  const { files, job, step } = await jobAt(bucket, workspaceId, jobId);
  if (!job || job.status !== 'queued') return job;
  try {
    const at = new URL(`https://render/api/projects/${job.project}/export`);
    const archive = await storageRoute(new Request(at), files, at);
    if (!archive?.ok) throw new Error('the project cannot be read');
    const renderId = await render.start(await archive.arrayBuffer(), job);
    await step({ status: 'rendering', renderId, startedAt: new Date().toISOString() });
  } catch (e) {
    await step({ status: 'failed', error: (e as Error).message.slice(0, 500) });
  }
  return job;
}

/** a job that renders asked about: still going, or over (its film kept with the project, or the reason it failed) */
export async function checkJob(bucket: Bucket, workspaceId: string, jobId: string, render: Renderer): Promise<Job | null> {
  const { files, job, step } = await jobAt(bucket, workspaceId, jobId);
  if (!job || job.status !== 'rendering' || !job.renderId) return job;
  const id = job.renderId;
  let state: RenderState;
  // a question that does not come through (the container waking, the network) is asked again at the next round
  try { state = await render.state(id); } catch (e) {
    if (Date.now() - Date.parse(job.startedAt ?? job.updatedAt) < MAX_RENDER_MS) return job;
    state = { status: 'failed', error: (e as Error).message };
  }
  if (state.status === 'rendering' && Date.now() - Date.parse(job.startedAt ?? job.updatedAt) > MAX_RENDER_MS) state = { status: 'failed', error: 'the export took too long' };
  if (state.status === 'rendering') return job;
  try {
    if (state.status === 'failed') { await step({ status: 'failed', error: (state.error || 'the export failed').slice(0, 500) }); return job; }
    const made = await render.film(id);
    const premiere = job.format === 'premiere', kind = cloudFile(settingsOf(job).format);
    const file = premiere ? `renders/premiere-${job.id}.zip` : `renders/cloud-${job.id}.${kind.ext}`;
    await files.put(`projects/${job.project}/${file}`, made instanceof Response ? await streamed(made) : made, { httpMetadata: { contentType: premiere ? 'application/zip' : kind.mime } });
    await step({ status: 'done', file });
  } catch (e) {
    await step({ status: 'failed', error: (e as Error).message.slice(0, 500) });
  } finally {
    await render.drop(id).catch(() => {});
  }
  return job;
}

/** one job from start to end, asked about every `every` ms (the queue does the same across its alarms) */
export async function runJob(bucket: Bucket, workspaceId: string, jobId: string, render: Renderer, every = POLL_MS): Promise<Job | null> {
  let job = await startJob(bucket, workspaceId, jobId, render);
  while (job?.status === 'rendering') {
    await new Promise((r) => setTimeout(r, every));
    job = await checkJob(bucket, workspaceId, jobId, render);
  }
  return job;
}

interface Waiting { workspaceId: string; job: string; priority: boolean; at: string }

/**
 * The queue of the exports: the jobs wait here in order, the plans with a priority first, and are rendered one at
 * a time (one renderer). Each alarm is short: it asks the renderer where the current job is (and comes back
 * POLL_MS later while it renders), or starts the next one. No alarm waits for a whole render; a job's record in
 * its workspace says where it is.
 */
export class RenderQueue extends DurableObject<Env> {
  async fetch(req: Request): Promise<Response> {
    const waiting: Waiting = await req.json();
    const list = ((await this.ctx.storage.get<Waiting[]>('waiting')) ?? []).concat(waiting);
    await this.ctx.storage.put('waiting', list);
    if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now());
    return new Response(null, { status: 202 });
  }

  async alarm() {
    if (!this.env.FILES) return;
    const render = rendererOf(this.env);
    const current = await this.ctx.storage.get<Waiting>('current');
    if (current) {
      const job = await checkJob(this.env.FILES, current.workspaceId, current.job, render);
      if (job?.status === 'rendering') { await this.ctx.storage.setAlarm(Date.now() + POLL_MS); return; }
      await this.ctx.storage.delete('current');
      if (job) await tellOwner(this.env, job);
    }
    const list = (await this.ctx.storage.get<Waiting[]>('waiting')) ?? [];
    if (!list.length) return;
    const next = nextJob(list);
    await this.ctx.storage.put('waiting', list.filter((w) => w !== next));
    const job = await startJob(this.env.FILES, next.workspaceId, next.job, render);
    if (job?.status === 'rendering') { await this.ctx.storage.put('current', next); await this.ctx.storage.setAlarm(Date.now() + POLL_MS); return; }
    if (job) await tellOwner(this.env, job);
    if (list.length > 1) await this.ctx.storage.setAlarm(Date.now());
  }
}

/** the next job: the oldest of the plans with a priority, else the oldest */
export const nextJob = (list: Waiting[]): Waiting => list.find((w) => w.priority) ?? list[0];

/** whether this deployment renders: a queue, and a renderer (the container, or one started on this machine) */
export const renders = (env: Env) => !!env.RENDER_QUEUE && (!!env.RENDERER || !!env.RENDERER_URL);

/** what renders here: the container behind the Worker (container.ts, RendererContainer), else the renderer at RENDERER_URL (`pnpm renderer`) */
export function rendererOf(env: Env): Renderer {
  const call = async (route: string, init: RequestInit = {}): Promise<Response> => {
    if (env.RENDERER) return env.RENDERER.get(env.RENDERER.idFromName('renderer')).fetch(new Request(`http://renderer${route}`, init));
    if (!env.RENDERER_URL) throw new Error('no renderer in this deployment');
    try { return await fetch(`${env.RENDERER_URL.replace(/\/+$/, '')}${route}`, init); } catch { throw new Error('the renderer is not running on this machine: start it with pnpm renderer'); }
  };
  // the renderer's reason as it gave it (the CLI's error, its stack left out); its status only when it gave none
  const refused = async (res: Response) => new Error((await res.text()).trim().slice(0, 480) || `the renderer answered ${res.status}`);
  return {
    async start(archive, job) {
      const q = new URLSearchParams({ quality: job.quality, ...(job.profile ? { profile: job.profile } : {}), ...(job.render ? { render: job.render } : {}), ...(job.comp ? { comp: job.comp } : {}), ...cloudQuery(settingsOf(job)), ...(job.format ? { format: job.format } : {}) });
      const res = await call(`/render?${q}`, { method: 'POST', body: archive });
      if (!res.ok) throw await refused(res);
      return ((await res.json()) as { id: string }).id;
    },
    async state(id) {
      const res = await call(`/render/${encodeURIComponent(id)}`);
      // a render it does not know: it restarted since (it says so)
      if (res.status === 404) return { status: 'failed', error: ((await res.json().catch(() => ({}))) as { error?: string }).error ?? 'the renderer stopped during the export' };
      if (!res.ok) throw await refused(res);
      return (await res.json()) as RenderState;
    },
    async film(id) {
      const res = await call(`/render/${encodeURIComponent(id)}/film`);
      if (!res.ok) throw await refused(res);
      return res;
    },
    async drop(id) { await call(`/render/${encodeURIComponent(id)}`, { method: 'DELETE' }); },
  };
}

/** the owner of a job of an account told it is over, by mail (the backend's); a mail that cannot leave changes nothing */
export async function tellOwner(env: Env, job: Job): Promise<void> {
  if (!job.userId || (job.status !== 'done' && job.status !== 'failed') || !(env.ACCOUNTS || env.ACCOUNTS_URL)) return;
  await internal(env, '/internal/notify/render', { body: { userId: job.userId, project: job.project, job: job.id, status: job.status } }).catch(() => {});
}

/** a job handed to the queue of this deployment */
export const enqueue = (env: Env) => async (workspaceId: string, job: Job) => {
  if (!env.RENDER_QUEUE) throw new HttpError(503, 'no export in the cloud on this deployment');
  await env.RENDER_QUEUE.get(env.RENDER_QUEUE.idFromName('queue')).fetch(new Request('http://queue/enqueue', {
    method: 'POST', body: JSON.stringify({ workspaceId, job: job.id, priority: job.priority, at: job.createdAt } satisfies Waiting),
  }));
};
