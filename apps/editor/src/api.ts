// Calls to the server (the Worker in production, `wrangler dev` locally):
// projects and their files in storage, and the server side of the assistant.
// In personal mode (mode.ts) the same calls are answered in the browser: the
// storage by the service worker, the providers by the key vault. In the
// desktop app the app answers the storage, and the page the providers, with
// the keys of the system keychain put back by the app (tauri.ts).

import { roomFor } from './space.ts';
import type { TrammeDoc, Op } from '@tramme/core';
import { isMedia, LIMITS, pathIssue, type Manifest } from '@tramme/project';
import type { KeyedProvider, KeyStatus, Voice } from '@tramme/api';
import type { Usage } from '@tramme/assistant';
export type { Voice };
import { vaultOrigin } from './mode.ts';
import { t } from './i18n/index.ts';
import { desktopFetch, tauri } from './tauri.ts';
import { vaultFetch } from './vault/link.ts';
import type { FileKind } from './sources.ts';
import { readLimitedBody } from './plugins/host.ts';
import { keepProjects } from './project-list.ts';

export interface ChatItem {
  id: string;
  role: 'user' | 'assistant';
  /** text (user message, or assistant text) */
  text?: string;
  /** user: what the message was about */
  context?: string;
  /** user: the moment of the film the message was written at (s), the scene it is about, and where on the picture it is pinned (fractions of the frame) */
  at?: number;
  scene?: string;
  pin?: [number, number];
  /** user: everything drawn on the picture for this note (points, paths, areas), with the pin above standing for the first */
  pins?: import('./retouch.ts').Pin[];
  /** user: files joined to the message (files of the project) */
  attachments?: { path: string; name: string; kind: FileKind; asset?: string }[];
  /** assistant activity: tool name and short description; use: the vocabulary's tool a use_tool call runs; detail: once done, why it failed or the tool's own line for the user (who made a sound, a picture); start and duration in ms */
  tool?: { name: string; summary: string; use?: string; done?: boolean; error?: boolean; detail?: string; progress?: ToolProgress; start?: number; ms?: number };
  /** a still the assistant rendered (data URL) */
  image?: { url: string; caption: string };
  /** what the assistant thinks before answering (summary streamed by the API); start and duration in ms */
  thinking?: { text: string; done?: boolean; start?: number; ms?: number };
  /** a proposal of changes (its ops live in the state while pending; the saved conversation keeps them too, so a reload does not lose the take) */
  proposal?: { id: string; label: string; count: number; status: 'pending' | 'accepted' | 'rejected'; lines: string[]; ops?: import('@tramme/core').Op[] };
  /** what the turn cost, at its end */
  usage?: TurnUsage;
  /** assistant: the scene this item was made for, when it was built apart from the others */
  building?: string;
  /** assistant: the scenes about to be built apart, in order (the board that shows them side by side) */
  scenes?: string[];
  /** assistant: how the scene built apart (`building`) ended: built, or failed and why */
  sceneEnd?: { built: boolean; why?: string };
  /** assistant: a turn that failed (plan R7): its kind, and the message a press sends again */
  failure?: { kind: import('./ai/failure-text.ts').FailureKind; again?: string };
}

/** a turn's cost: its tokens (when the path reports them: `unknown` when the route told nothing, which is not zero), the tools it ran, the pictures it looked at, its length, the route it took */
export interface TurnUsage extends Usage {
  tools: number; images: number; ms: number; model: string; route: 'server' | 'chat' | 'companion' | 'local'; unknown?: true;
  /** the critic's requests of the turn, counted apart (its own model, its own tokens) */
  consults?: Usage & { n: number; model: string };
  /** the scene this turn built apart (its name) */
  scene?: string;
}

/** how far a running tool is */
export interface ToolProgress { done: number; total: number; step?: string }

export type AiEvent =
  | { type: 'item'; item: ChatItem }
  | { type: 'text'; id: string; delta: string }
  | { type: 'tool-done'; id: string; error?: boolean; detail?: string }
  | { type: 'tool-progress'; id: string; progress: ToolProgress }
  | { type: 'thinking'; id: string; delta: string }
  | { type: 'thinking-done'; id: string }
  | { type: 'proposal'; id: string; label: string; ops: Op[] }
  | { type: 'proposal-clear'; id: string }
  | { type: 'reload'; assets: string[] }
  | { type: 'usage'; usage: Usage }
  | { type: 'done' }
  | { type: 'error'; message: string };

export type { KeyedProvider, KeyStatus };

export interface ServerConfig {
  /** personal: projects and keys stay in the browser; cloud: in the signed-in person's account (mode.ts) */
  mode?: 'private' | 'personal' | 'cloud';
  /** personal mode: signing in keeps the projects in the account (the deployment has the cloud) */
  cloud?: boolean;
  format: string;
  limits: { file: number; archive: number; files: number };
  claude: { server: boolean };
  /** other model providers with a key (openai…, custom:<id>) */
  llm?: Record<string, boolean>;
  keys?: KeyStatus;
  /** providers that make sounds, by kind (the first is used when none is named) */
  sound?: Record<'sfx' | 'music' | 'voice', string[]>;
  /** providers that make pictures */
  images?: string[];
  /** providers that make video clips */
  videos?: string[];
  /** the server transcribes speech (Whisper on Workers AI, or an OpenAI key) */
  transcribe?: boolean;
  /** the server hears a dictation as it is said (Deepgram on Workers AI, /api/listen) */
  listen?: boolean;
}

/** a sound made by a provider: the file and what made it */
export interface MadeSound { blob: Blob; provider: string; model: string; voice?: string }
/** a picture made by a provider: the file and what made it */
export interface MadeImage { blob: Blob; provider: string; model: string }
/** what a picture is made from: the words, the proportions, and what the settings or the ask choose */
export interface ImageAsk { prompt: string; ratio?: string; quality?: 'low' | 'medium' | 'high'; provider?: string; size?: 'small' | 'large'; n?: number; reference?: string; mask?: string }
/** a clip made by a provider: the file and what made it */
export interface MadeVideo { blob: Blob; provider: string; model: string }
/** what a clip is made from: the words, the proportions, the length, and a still to animate */
export interface VideoAsk { prompt: string; ratio?: string; duration?: number; source?: string; provider?: string }

export interface ProjectFile { path: string; size: number; etag: string; modified: string }

export class ApiError extends Error {
  status: number;
  issues?: { path: string; message: string }[];
  constructor(status: number, message: string, issues?: { path: string; message: string }[]) { super(message); this.status = status; this.issues = issues; }
}

/** where the provider routes are answered away from the server: the key vault, or the desktop app's page */
const away = vaultOrigin ? vaultFetch : tauri ? desktopFetch : undefined;

/** a route that reaches a provider with the user's key: the server adds it, or the key vault, or the desktop app */
export const reach = (path: string, init?: RequestInit): Promise<Response> => (away ?? fetch)(path, init);

/** the answer when it is a success; what the server said wrong otherwise, as an ApiError */
async function answered(r: Response): Promise<Response> {
  if (r.ok) return r;
  let body: { error?: string; issues?: { path: string; message: string }[]; limit?: string; max?: number } = {};
  try { body = await r.json(); } catch { /* not JSON */ }
  // a plan's limit, said in the person's language
  if (body.error === 'plan_limit') throw new ApiError(r.status, body.limit === 'privateProjects' ? t('plans.limit.privateProjects') : t('plans.limit.cloudProjects', { max: body.max ?? 0 }));
  throw new ApiError(r.status, body.error ?? `HTTP ${r.status}`, body.issues);
}

async function call<T>(path: string, init?: RequestInit, go: typeof reach = fetch): Promise<T> {
  return (await answered(await go(path, init))).json() as Promise<T>;
}

const jsonInit = (method: string, body: unknown): RequestInit => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const P = (id: string) => `/api/projects/${encodeURIComponent(id)}`;
const filePath = (path: string) => {
  const bad = pathIssue(path);
  if (bad) throw new Error(`${path}: ${bad}`);
  return path.split('/').map(encodeURIComponent).join('/');
};

export const api = {
  /** what the server offers; in personal mode and in the desktop app, what is connected comes from where the keys are */
  async config(): Promise<ServerConfig> {
    if (!away) return call<ServerConfig>('/api/config');
    const [server, vault] = await Promise.all([call<ServerConfig>('/api/config'), call<Partial<ServerConfig>>('/api/config', undefined, reach)]);
    return { ...server, ...vault };
  },
  /** the Claude models the Anthropic key can use, as Anthropic lists them (the newest first): parsed by the assistant's parseApiModels */
  claudeModels: () => call<unknown>('/api/claude/v1/models?limit=1000', { headers: { 'anthropic-version': '2023-06-01' } }, reach),
  /** models of the providers with a key */
  models: () => call<Record<string, { id: string; label: string; effort?: true }[] | { error: string }>>('/api/models', undefined, reach),

  // ── the providers' keys (private mode, desktop app): sent once, kept by the server or the system keychain, never read back ──
  setKey: (provider: KeyedProvider, key: string, fields?: Record<string, string>) => call<{ provider: string }>(`/api/keys/${provider}`, jsonInit('PUT', { key, ...fields })),
  removeKey: (provider: KeyedProvider) => call<{ deleted: string }>(`/api/keys/${provider}`, { method: 'DELETE' }),
  /** a custom provider of the chat format; no key: the one it has is kept */
  setCustom: (id: string, c: { label: string; base: string; key?: string }) => call<KeyStatus['custom'][number]>(`/api/keys/custom/${encodeURIComponent(id)}`, jsonInit('PUT', c)),
  removeCustom: (id: string) => call<{ deleted: string }>(`/api/keys/custom/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // ── projects ───────────────────────────────────────────────
  /** every list kept on the device, for the home page to draw at once next time (project-list.ts) */
  list: async () => { const list = await call<Manifest[]>('/api/projects'); keepProjects(list); return list; },
  /** `place: 'cloud'`: in the account, from the desktop app, whose own projects are in a folder (its cloud.rs) */
  create: (opts: { id?: string; name: string; width?: number; height?: number; fps?: number; duration?: number; created?: string; empty?: boolean }, place?: 'cloud') =>
    call<Manifest>(place ? `/api/projects?place=${place}` : '/api/projects', jsonInit('POST', opts)),
  info: (id: string) => call<{ manifest: Manifest; files: ProjectFile[] }>(P(id)),
  update: (id: string, patch: { name?: string; thumbnail?: string | null; template?: boolean; folder?: string; tags?: string[]; favorite?: boolean }) => call<Manifest>(P(id), jsonInit('PATCH', patch)),

  // ── the plugin library, shared by the projects ─────────────────
  library: () => call<{ name: string; size: number; modified: string }[]>('/api/library'),
  async libraryGet(name: string, limit = LIMITS.file): Promise<string> {
    const r = await fetch(`/api/library/${encodeURIComponent(name)}`, { cache: 'no-store' });
    if (!r.ok) throw new ApiError(r.status, `no plugin "${name}" in the library (HTTP ${r.status})`);
    return new TextDecoder().decode(await readLimitedBody(r, limit, 'library file'));
  },
  libraryPut: (name: string, code: string) => call<{ name: string; size: number }>(`/api/library/${encodeURIComponent(name)}`, { method: 'PUT', headers: { 'content-type': 'text/javascript' }, body: code }),
  libraryDelete: (name: string) => call<unknown>(`/api/library/${encodeURIComponent(name)}`, { method: 'DELETE' }),

  // ── the sound library, shared by the projects ──────────────────
  sounds: () => call<{ name: string; size: number; modified: string; entry?: unknown }[]>('/api/sounds'),
  soundUrl: (name: string) => `/api/sounds/${encodeURIComponent(name)}`,
  /** a sound kept with its description (kind, tags, length, the moment it lands on) */
  soundDelete: (name: string) => call<{ deleted: string }>(api.soundUrl(name), { method: 'DELETE' }),
  soundPut: (name: string, data: Blob, entry: unknown) => call<{ name: string; size: number }>(api.soundUrl(name), { method: 'PUT', headers: { 'content-type': data.type || 'application/octet-stream', 'x-tramme-entry': JSON.stringify(entry) }, body: data }),
  /** a sound effect, a music bed or a voice-over made by a provider with the user's key */
  async generate(ask: { kind: 'sfx' | 'music' | 'voice'; prompt: string; duration?: number; voice?: string; style?: string; model?: string; provider?: string; plan?: import('./music-structure.ts').MusicStructure }, signal?: AbortSignal): Promise<MadeSound> {
    const r = await answered(await reach('/api/generate', { ...jsonInit('POST', ask), signal }));
    return { blob: await r.blob(), provider: r.headers.get('x-tramme-provider') ?? '', model: r.headers.get('x-tramme-model') ?? '', voice: r.headers.get('x-tramme-voice') ?? undefined };
  },
  /** the voices a voice-over can take, filtered (search, language, accent, gender, age) */
  async voices(q: { provider?: string; search?: string; language?: string; accent?: string; gender?: string; age?: string }, signal?: AbortSignal): Promise<Voice[]> {
    const params = new URLSearchParams(Object.entries(q).filter(([, v]) => v) as [string, string][]);
    return (await call<{ voices: Voice[] }>(`/api/voices?${params}`, { signal }, reach)).voices;
  },
  /** ambientCG's search of materials, or one material's zip (the server passes them on: ambientCG sends no CORS headers) */
  stockAmbient(what: 'search' | 'zip', params: Record<string, string>, signal?: AbortSignal): Promise<Response> {
    return reach(`/api/stock/ambientcg/${what}?${new URLSearchParams(params)}`, { signal });
  },
  /** the search of Pexels (photos or clips) with the user's key, as Pexels answers it */
  async stockPexels(kind: 'photos' | 'videos', query: string, count: number, signal?: AbortSignal): Promise<unknown> {
    return call<unknown>(`/api/stock/pexels/${kind}?${new URLSearchParams({ query, per_page: String(count) })}`, { signal }, reach);
  },
  /**
   * pictures made by a provider with the user's key: one, or n takes of the
   * same ask; a reference (a data URL) to change, a mask beside it
   * (transparent where it may change)
   */
  async generateImages(ask: ImageAsk, signal?: AbortSignal): Promise<MadeImage[]> {
    const r = await answered(await reach('/api/generate-image', { ...jsonInit('POST', ask), signal }));
    const provider = r.headers.get('x-tramme-provider') ?? '', model = r.headers.get('x-tramme-model') ?? '';
    if (!(r.headers.get('content-type') ?? '').startsWith('application/json')) return [{ blob: await r.blob(), provider, model }];
    const j = await r.json() as { images: { type: string; data: string }[] };
    return j.images.map((i) => ({ blob: new Blob([Uint8Array.from(atob(i.data), (c) => c.charCodeAt(0))], { type: i.type }), provider, model }));
  },
  /** a video clip made by a provider with the user's key */
  async generateVideo(ask: VideoAsk, signal?: AbortSignal): Promise<MadeVideo> {
    const r = await answered(await reach('/api/generate-video', { ...jsonInit('POST', ask), signal }));
    return { blob: await r.blob(), provider: r.headers.get('x-tramme-provider') ?? '', model: r.headers.get('x-tramme-model') ?? '' };
  },
  /** to the trash (plan S4); `forever`: erased with its files */
  remove: (id: string, forever = false) => call<{ trashed: string; at: string } | { deleted: string; files: number; bytes: number }>(`${P(id)}${forever ? '?forever=1' : ''}`, { method: 'DELETE' }),
  restore: (id: string) => call<Manifest>(`${P(id)}/restore`, { method: 'POST' }),
  /** the projects in the trash, the latest put there first */
  trash: () => call<Manifest[]>('/api/projects?trash=1'),
  emptyTrash: () => call<{ deleted: number; files: number; bytes: number }>('/api/projects?trash=1', { method: 'DELETE' }),
  duplicate: (id: string, name?: string) => call<Manifest>(`${P(id)}/duplicate`, jsonInit('POST', { name })),
  exportUrl: (id: string) => `${P(id)}/export`,

  // ── files ──────────────────────────────────────────────────
  /** URL of a project file; relative srcs of the document resolve against the document's URL */
  fileUrl: (id: string, path: string) => `${P(id)}/files/${filePath(path)}`,

  /** a text file and its version, or null when it does not exist */
  async readText(id: string, path: string): Promise<{ text: string; etag: string } | null> {
    const r = await fetch(api.fileUrl(id, path), { cache: 'no-store' });
    if (r.status === 404) return null;
    if (!r.ok) throw new ApiError(r.status, `could not read ${path} (HTTP ${r.status})`);
    return { text: await r.text(), etag: r.headers.get('etag') ?? '' };
  },

  /** write a file; with ifMatch, refused (412) when it changed since that version */
  write: (id: string, path: string, body: BodyInit, opts: { ifMatch?: string; type?: string } = {}) => call<{ path: string; size: number; etag: string; modified: string }>(api.fileUrl(id, path), {
    method: 'PUT', body,
    headers: { ...(opts.ifMatch ? { 'if-match': opts.ifMatch } : {}), ...(opts.type ? { 'content-type': opts.type } : {}) },
  }),

  /**
   * Writes a file of any size: one request, or for a large sound or video
   * parts sent three at a time (R2 multipart). Progress in bytes.
   */
  async writeAny(id: string, path: string, blob: Blob, onProgress?: (sent: number, total: number) => void): Promise<{ path: string; size: number; etag: string; modified: string }> {
    filePath(path);
    // a file that will not fit is said before it fails, with what can go (plan S13.4)
    if (blob.size > 1024 * 1024 && !(await roomFor(blob.size))) throw new Error(t('room.givenUp', { name: path.split('/').pop() ?? path }));
    if (blob.size <= LIMITS.file || !isMedia(path)) {
      const r = await api.write(id, path, blob);
      onProgress?.(blob.size, blob.size);
      return r;
    }
    const { uploadId, partSize } = await call<{ uploadId: string; partSize: number }>(`${P(id)}/uploads`, jsonInit('POST', { path, size: blob.size }));
    const count = Math.ceil(blob.size / partSize), parts: { partNumber: number; etag: string }[] = [];
    const queue = Array.from({ length: count }, (_, i) => i + 1);
    let sent = 0;
    const q = `path=${encodeURIComponent(path)}`;
    try {
      const worker = async () => {
        for (let n = queue.shift(); n; n = queue.shift()) {
          const body = blob.slice((n - 1) * partSize, Math.min(blob.size, n * partSize));
          parts.push(await call<{ partNumber: number; etag: string }>(`${P(id)}/uploads/${uploadId}?${q}&part=${n}`, { method: 'PUT', body }));
          sent += body.size;
          onProgress?.(sent, blob.size);
        }
      };
      await Promise.all([worker(), worker(), worker()]);
      return await call(`${P(id)}/uploads/${uploadId}/complete`, jsonInit('POST', { path, parts }));
    } catch (e) {
      fetch(`${P(id)}/uploads/${uploadId}?${q}`, { method: 'DELETE' }).catch(() => {});
      throw e;
    }
  },

  removeFile: (id: string, path: string) => call<{ deleted: string }>(api.fileUrl(id, path), { method: 'DELETE' }),
};

export type { TrammeDoc, Manifest };
