// The assistant's ways to a model, and the conversation kept with the
// project. Claude: the local companion (Claude Code login on this machine)
// first, the user's key as fallback. Other providers (OpenAI, Gemini,
// OpenRouter, Z.AI, custom ones) with the keys connected in the settings: the
// server adds them, or in personal mode the key vault (see mode.ts); local
// models (Ollama, LM Studio) straight from the browser. The conversation is
// shared by all of them.

import { tasteNotes } from '../taste.ts';
import { cutByClosing, failureText, said } from './failure-text.ts';
import { ceilings, journal, note, shortTokens, spent, tokensOf } from '../spend.ts';
import { toolErrorText } from '../tool-errors.ts';
import { installed, offIn } from '../installed.ts';
import { computed, signal } from '@preact/signals';
import { SMALL_INSTRUCTIONS, SMALL_TOOLS, smallModel, addUsage, claudeModels, defaultClaudeModel, parseApiModels, setClaudeModels, type ClaudeModel, type Usage, CLI_DEFAULT, COMPANION_PORT, companionStart, EFFORTS, effortFor, effortLevels, ENGINE_MODELS, ENGINES, engineOf, LOCAL_URL, modelLabel, modelName, NO_USAGE, pickModel, PROVIDER_LABEL, providerOf, readableModel, REMOTE, setModelLabels, joinSystem, namedTools, queuedPrompt, setTranslator, slotOf, startingPoints, systemParts, userPrompt, withProject, type Effort, type Engine, type TurnContext, type ToolResult } from '@tramme/assistant';
import { CHAT, CHAT_INDEX, chatPath } from '@tramme/project';
import type { TrammeDoc } from '@tramme/core';
import reference from '../../../../docs/document.md';
import { api, type AiEvent, type ChatItem, type KeyedProvider, type KeyStatus, type TurnUsage } from '../api.ts';
import { propose, S, toast } from '../state.ts';
import { companionModels, companionTurn, NO_ENGINES, pairCompanion, probeCompanion, stopCompanion, type CompanionState, type Engines } from './companion.ts';
import { passes } from './failures.ts';
import { pause, recallDetails, ServerSession, type Message } from './server.ts';
import { harvestNote, realNote, toolSignatures } from './answers.ts';
import { realWanted } from '../stock.ts';
import { ToolRunner } from './tools.ts';
import { BRIEF_PATH } from '../brief.ts';
import { MOODBOARD_PATH, moodboardText, parseMoodboard } from '../moodboard.ts';
import { criticModel, freshTurn, type Via } from './consult.ts';
import { assemblyNote, runScenes } from './scenes-run.ts';
import { todoScenes, type PlanScene } from '../filmplan.ts';
import { consultsOf, countConsult, resetCritic, setCriticHost } from '../critic/tool.ts';
import { setReadingHost } from '../reading/tool.ts';
import { alone, askReading } from '../confirm.ts';
import { prefs } from '../settings.ts';
import { runCall, uid } from './calls.ts';
import { clip } from '../model.ts';
import { FILM_PLAN_PATH, parsePlan, planText } from '../filmplan.ts';
import type { Called, Command } from './commands.ts';
import { describe, imageBlocks, type Attachment } from '../attachments.ts';
import { locale, t } from '../i18n/index.ts';
import { personal } from '../mode.ts';
import { fileProject, sameFileProject } from '../files.ts';
import { assistantPackLines, shippedPacks } from '../packs.ts';
import { held, queue, type Queued } from './queue.ts';

export interface AiSettings {
  model: string;
  /** auto: the companion when it answers, the server otherwise */
  prefer: 'auto' | 'companion' | 'server';
  companionUrl: string;
  token: string;
  /** where local models answer (OpenAI format): Ollama by default, LM Studio on :1234 */
  localUrl: string;
  /** short instructions and a few tools for a small model (plan R11): auto when its name says 30 billion parameters or fewer */
  small: 'auto' | 'on' | 'off';
  /** the effort level chosen for each model that has levels; none chosen: DEFAULT_EFFORT (medium) for Claude, the model's own default for the others */
  efforts: Record<string, Effort>;
  /** tell the user when a turn is over (a notification when the editor is in the background) */
  notify: boolean;
  /** when the proposals are applied without the preview step (confirmed once in the settings): 'turn' at the end of the turn, 'all' as each one is made */
  apply: 'off' | 'turn' | 'all';
  /** a turn cut by a failure that passes (network, busy server) goes on by itself, later each time; never after a quota or a key refused */
  resume: boolean;
  /** how long the conversation stays in the cache of the Messages API: 5 minutes, or an hour (costs more to write, less when the user comes back later) */
  cacheTtl: '5m' | '1h';
  /** how many times a turn may have the film reviewed by the critic (a model that did not make it); 0 turns it off */
  criticRounds: number;
  /** whether a film of 3 scenes or more is built scene by scene, each in a context of its own (auto), or in one conversation (off) */
  scenesApart: 'auto' | 'off';
}

const KEY = 'tramme.assistant';
/** the assistant's settings as they are before anyone changes them (the settings show them, plan S10) */
export function defaultAiSettings(): AiSettings {
  // no Claude model is written here: the one nobody chose is empty until the listing says which is recommended (reconcileClaudeModel)
  return { model: '', prefer: 'auto', companionUrl: `http://127.0.0.1:${COMPANION_PORT}`, token: '', localUrl: LOCAL_URL, small: 'auto', efforts: {}, notify: true, apply: 'off', resume: true, cacheTtl: '5m', criticRounds: 2, scenesApart: 'auto' };
}

function loadSettings(): AiSettings {
  const d = defaultAiSettings();
  try {
    // the settings kept under the tool's former name (model, companion token) are taken over
    const s = { ...d, ...JSON.parse(localStorage.getItem(KEY) ?? localStorage.getItem('emotion.assistant') ?? '{}') } as AiSettings;
    // the Gemini CLI, retired, gave way to Antigravity (its models have other names)
    if (typeof s.model === 'string' && s.model.startsWith('gemini-cli:')) s.model = `antigravity:${CLI_DEFAULT}`;
    if (typeof s.model !== 'string') s.model = d.model;
    const efforts = s.efforts && typeof s.efforts === 'object' ? s.efforts : {};
    s.efforts = Object.fromEntries(Object.entries(efforts).filter(([, e]) => EFFORTS.includes(e)));
    s.notify = s.notify !== false;
    s.resume = s.resume !== false;
    s.cacheTtl = s.cacheTtl === '1h' ? '1h' : '5m';
    s.scenesApart = s.scenesApart === 'off' ? 'off' : 'auto';
    s.criticRounds = Number.isInteger(s.criticRounds) ? Math.min(4, Math.max(0, s.criticRounds)) : d.criticRounds;
    // the former boolean becomes 'turn' (applied at the end of the turn, as before)
    const old = s as AiSettings & { autoApply?: boolean };
    s.apply = s.apply === 'turn' || s.apply === 'all' ? s.apply : old.autoApply === true ? 'turn' : 'off';
    delete (s as Partial<AiSettings> & { autoApply?: boolean }).autoApply;
    return s;
  } catch { return d; }
}

setTranslator(t);

export const aiSettings = signal<AiSettings>(loadSettings());
function keepSettings(patch: Partial<AiSettings>) {
  aiSettings.value = { ...aiSettings.peek(), ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(aiSettings.peek())); } catch { /* private mode */ }
}
export function setAiSettings(patch: Partial<AiSettings>) {
  keepSettings(patch);
  if ('companionUrl' in patch || 'token' in patch || 'localUrl' in patch || ('model' in patch && providerOf(patch.model!) === 'local')) refreshStatus();
}

interface Status {
  companion: 'checking' | CompanionState;
  /** the agents the companion runs: Claude Code, Codex, Antigravity */
  engines: Engines;
  /** the server's Anthropic key */
  server: boolean | null;
  /** the other providers with a key, by slot (openai…, custom:<id>) */
  remote: Record<string, boolean>;
  /** the providers connected and where their keys come from (null until the server answered) */
  keys: KeyStatus | null;
  /** local models: looked for only when one is chosen or the model menu opens */
  local: 'unknown' | 'ok' | 'absent';
}
export const aiStatus = signal<Status>({ companion: 'checking', engines: NO_ENGINES, server: null, remote: {}, keys: null, local: 'unknown' });

/** the providers of the chat format reached through the server: the built-in ones, then the custom ones */
export const remoteProviders = computed(() => [
  ...(Object.keys(REMOTE) as (keyof typeof REMOTE)[]).map((p) => ({ slot: p as string, label: REMOTE[p].label })),
  ...(aiStatus.value.keys?.custom ?? []).map((c) => ({ slot: `custom:${c.id}`, label: c.label })),
]);

/** the provider's name as the user knows it (a custom one by the name they gave it) */
export const providerLabel = (model: string) => remoteProviders.value.find((p) => p.slot === slotOf(model))?.label ?? PROVIDER_LABEL[providerOf(model)];

/** effort: the provider says the model reasons, so it takes an effort level (OpenRouter) */
export interface ModelOption { id: string; label: string; effort?: boolean }
/** models offered by Claude (listed by the companion and the key), by each other provider and by the companion's command lines (filled when the model menu opens) */
export const aiModels = signal<{ claude: ClaudeModel[]; remote: Record<string, ModelOption[] | { error: string }>; local: ModelOption[]; engines: Partial<Record<Engine, ModelOption[]>> }>({ claude: [], remote: {}, local: [], engines: {} });

/** whether OpenRouter's listing says this model reasons */
function reasons(model: string): boolean {
  if (providerOf(model) !== 'openrouter') return false;
  const list = aiModels.value.remote.openrouter;
  return Array.isArray(list) && !!list.find((o) => `openrouter:${o.id}` === model)?.effort;
}

/** the effort levels the model offers (none: no choice to show) */
export const modelEfforts = (model: string) => effortLevels(model, reasons(model));
/** the level the model works at; undefined: its own default */
export const currentEffort = (model: string) => effortFor(model, aiSettings.value.efforts, reasons(model));
/** the level chosen for a model; null: back to its default */
export function setEffort(model: string, effort: Effort | null) {
  const { [model]: _, ...rest } = aiSettings.peek().efforts;
  keepSettings({ efforts: effort ? { ...rest, [model]: effort } : rest });
}

export type Route = 'companion' | 'server' | 'remote' | 'local';

/** the path the next message takes, or null when none is available */
export const aiRoute = computed<Route | null>(() => {
  const { companion, engines, server, remote, local } = aiStatus.value, { prefer, model } = aiSettings.value;
  const provider = providerOf(model), engine = engineOf(model);
  if (provider === 'local') return local === 'ok' ? 'local' : null;
  // Codex and Antigravity: only through the companion, when it has them
  if (engine && engine !== 'claude') return companion === 'ok' && engines[engine] ? 'companion' : null;
  if (provider !== 'anthropic') return remote[slotOf(model)] ? 'remote' : null;
  if (prefer === 'companion') return companion === 'ok' ? 'companion' : null;
  if (prefer === 'server') return server ? 'server' : null;
  return companion === 'ok' ? 'companion' : server ? 'server' : null;
});

/** what the user reads about the companion and the server's key (the assistant's access panel, the settings) */
export function statusLabels(st: Status = aiStatus.value): { companion: string; server: string } {
  return {
    companion: { checking: t('common.searching'), ok: t('common.connected'), unpaired: t('common.tokenToPaste'), absent: t('common.notRunning') }[st.companion],
    server: st.server === null ? t('common.searching') : st.server ? t('common.keySet') : t('common.noKey'),
  };
}

/** the path of a key the user connected: the server, or in personal mode the key itself (no server keeps it) */
export const serverName = () => (personal ? t('personal.yourKey') : t('common.server'));

/** the name of the path, for the assistant's header */
export function routeLabel(route: Route, model: string): string {
  if (route === 'companion') return t('common.companion');
  if (route === 'server') return serverName();
  if (route === 'local') return t('ai.local');
  return providerLabel(model);
}

/**
 * The options of a listing, each with a name to read: its own when the listing gave one (Codex's, OpenRouter's),
 * else its key written out (`gpt-5.1-codex-max` is "GPT-5.1 Codex Max"). The names are kept for the model
 * button and the usage lines, so a model is called the same everywhere. `prefix` is what stands before a key
 * (`codex:`), `prefixed` whether the options' ids carry it already.
 */
function named<T extends ModelOption>(prefix: string, list: T[], prefixed: boolean): T[] {
  const bare = (o: T) => (prefixed ? o.id.slice(prefix.length) : o.id);
  const out = list.map((o) => (o.label === bare(o) ? { ...o, label: readableModel(bare(o)) } : o));
  setModelLabels(out.map((o) => [`${prefix}${bare(o)}`, o.label]));
  return out;
}

const localBase = () => aiSettings.peek().localUrl.replace(/\/+$/, '');

/** the models a local server offers (OpenAI format), or null when none answers */
async function localModels(): Promise<ModelOption[] | null> {
  try {
    const r = await fetch(`${localBase()}/models`, { signal: AbortSignal.timeout(2500) });
    if (!r.ok) return null;
    const body = await r.json() as { data?: { id?: unknown }[] };
    return (body.data ?? []).map((m) => String(m.id ?? '')).filter(Boolean).map((id) => ({ id: `local:${id}`, label: id }));
  } catch { return null; }
}

/**
 * No way to the chosen model, but another AI is connected (only an OpenAI or a
 * Gemini key, say): its strongest model takes over, and the user is told. A
 * local model chosen on purpose stays chosen.
 */
/** the chosen model answered once this session: its route lost for a moment (a companion busy, a look missed) is no reason to replace it */
let reached = false;

async function adoptConnected() {
  const { model } = aiSettings.peek(), st = aiStatus.peek();
  if (aiRoute.peek()) { reached = true; return; }
  // a local model or a command line of this computer chosen on purpose stays chosen (it may just not be started yet)
  if (reached || providerOf(model) === 'local' || (engineOf(model) && engineOf(model) !== 'claude') || st.companion === 'checking') return;
  let next: string | undefined;
  if (st.server || st.companion === 'ok') { await ensureClaudeModels(); next = defaultClaudeModel(); }
  const slots = remoteProviders.peek().map((p) => p.slot).filter((s) => st.remote[s]);
  if (!next && slots.length) {
    if (!Object.keys(aiModels.peek().remote).length) aiModels.value = { ...aiModels.peek(), remote: await api.models().catch(() => ({})) as never };
    for (const slot of slots) {
      const list = aiModels.peek().remote[slot];
      if ((next = Array.isArray(list) ? pickModel(slot, list.map((o) => o.id)) : undefined)) break;
    }
  }
  if (!next || next === model) return;
  keepSettings({ model: next });
  toast(t('ai.modelAdopted', { model: modelLabel(next), provider: providerLabel(next) }));
}

/** the companion and the server looked for once if nothing did yet (the settings opened from the home page) */
export async function ensureStatus() { if (aiStatus.peek().server === null) await refreshStatus(true); }

/** the model menu opens: what each provider offers now */
export async function loadModels() {
  // which keys the server has, before asking it for their models
  await ensureStatus();
  // Claude's models and the command lines' own (listings that take a few seconds), each shown as it comes
  loadClaudeModels().catch(() => {});
  const [remote, local] = await Promise.all([
    Object.values(aiStatus.peek().remote).some(Boolean) ? api.models().catch(() => ({})) : Promise.resolve({}),
    localModels(),
  ]);
  const listings = Object.fromEntries(Object.entries(remote as Record<string, ModelOption[] | { error: string }>).map(([slot, list]) => [slot, Array.isArray(list) ? named(`${slot}:`, list, false) : list]));
  aiModels.value = { ...aiModels.peek(), remote: listings, local: local ?? [] };
  aiStatus.value = { ...aiStatus.peek(), local: local ? 'ok' : 'absent' };
}

// ── the Claude models ────────────────────────────────────────
// Listed now, never written down: by the companion (the Claude Code login: each model's name, effort
// levels and thinking) and by the Anthropic key (the server's or the vault's), the companion's first.

const claudeSources: Record<'companion' | 'key', ClaudeModel[]> = { companion: [], key: [] };

/** a listing came: the models are the companion's, then the key's that it does not have; the assistant's registry and the menu follow */
function setClaudeSource(source: 'companion' | 'key', list: ClaudeModel[]) {
  if (!list.length) return;
  claudeSources[source] = list;
  const seen = new Set(claudeSources.companion.map((m) => m.id));
  const merged = [...claudeSources.companion, ...claudeSources.key.filter((m) => !seen.has(m.id))];
  setClaudeModels(merged);
  aiModels.value = { ...aiModels.peek(), claude: merged };
  reconcileClaudeModel();
}

/** the chosen Claude model is one of those listed; none chosen, or one that is gone, gives the model the listing recommends */
function reconcileClaudeModel() {
  const { model } = aiSettings.peek(), list = claudeModels();
  if (providerOf(model) !== 'anthropic' || !list.length || list.some((m) => m.id === model)) return;
  const next = defaultClaudeModel(list);
  if (!next) return;
  keepSettings({ model: next });
  if (model) toast(t('ai.modelAdopted', { model: modelLabel(next), provider: providerLabel(next) }));
}

/** the companion's listing (Claude's models, the command lines') and the key's, each used as it comes */
async function loadClaudeModels() {
  await ensureStatus();
  const st = aiStatus.peek();
  await Promise.all([
    st.companion === 'ok' ? companionModels(link()).then(({ claude, engines: listed }) => {
      setClaudeSource('companion', claude);
      const engines = Object.fromEntries(ENGINES.map((e) => [e, named(`${ENGINE_MODELS[e].provider}:`, (listed[e] ?? []).map(([id, label]) => ({ id: `${ENGINE_MODELS[e].provider}:${id}`, label })), true)]));
      aiModels.value = { ...aiModels.peek(), engines };
    }) : undefined,
    st.server ? api.claudeModels().then((body) => setClaudeSource('key', parseApiModels(body))).catch(() => {}) : undefined,
  ]);
}

let claudeAsked: Promise<void> | null = null;
/** the Claude models listed before something needs them (a turn, the model taken for the user): once, then kept; the menu asks again when it opens */
export function ensureClaudeModels(): Promise<void> {
  if (claudeModels().length) return Promise.resolve();
  return (claudeAsked ??= loadClaudeModels().finally(() => { claudeAsked = null; }));
}

const link = () => ({ url: aiSettings.peek().companionUrl.replace(/\/+$/, ''), token: aiSettings.peek().token });
/** the companion's address and token (transcription, assistant) */
export const companionLink = link;

/** the companion, paired by itself when it was started for this editor's address */
async function reachCompanion(): Promise<{ state: CompanionState; engines: Engines }> {
  const found = await probeCompanion(link());
  if (found.state !== 'unpaired') return found;
  const token = await pairCompanion(link().url);
  if (!token || token === link().token) return found;
  keepSettings({ token });
  return probeCompanion(link());
}

/** quiet: no "checking" state shown (the periodic look while the assistant is unavailable) */
export async function refreshStatus(quiet = false) {
  if (!quiet) aiStatus.value = { ...aiStatus.peek(), companion: 'checking' };
  const before = aiStatus.peek();
  const wantLocal = providerOf(aiSettings.peek().model) === 'local';
  const [companion, config, local] = await Promise.all([
    reachCompanion(),
    before.server !== null
      ? Promise.resolve({ server: before.server, remote: before.remote, keys: before.keys })
      : api.config().then((c) => ({ server: c.claude.server, remote: c.llm ?? {}, keys: c.keys ?? null })).catch(() => ({ server: false, remote: {}, keys: null })),
    wantLocal ? localModels() : Promise.resolve(undefined),
  ]);
  const next: Status = { companion: companion.state, engines: companion.engines, ...config, local: local === undefined ? before.local : local ? 'ok' : 'absent' };
  if (local) aiModels.value = { ...aiModels.peek(), local };
  if (quiet && JSON.stringify(next) === JSON.stringify(aiStatus.peek())) return;
  aiStatus.value = next;
  await adoptConnected();
  // a Claude model with a way to it: its listing asked once, in the background, so the model button and the turn's lines say its name ("Opus 5.5"), not its id, before the menu is ever opened;
  // a listing asked before this route answered (a turn started at once) is let finish first, then asked again if it found nothing
  if (providerOf(aiSettings.peek().model) === 'anthropic' && (next.companion === 'ok' || next.server)) (claudeAsked ?? Promise.resolve()).catch(() => {}).then(() => ensureClaudeModels()).catch(() => {});
  // an OpenRouter model: its listing says whether it takes an effort level
  if (providerOf(aiSettings.peek().model) === 'openrouter' && next.remote.openrouter && !aiModels.peek().remote.openrouter) loadModels().catch(() => {});
}

/**
 * How long to wait before looking for the companion again (plan C15): 15 s while it answers; while it
 * is missing, 4 s, then twice as long after each look that misses, up to 5 minutes.
 */
export function companionWait(found: boolean, misses: number): number {
  return found ? 15_000 : Math.min(300_000, 4000 * 2 ** Math.max(0, misses));
}

let wakeWatch: (() => void) | null = null;
/** looked for again at once, the wait started over: the assistant's panel opened, a route asked for (plan C15) */
export function lookForCompanion() { wakeWatch?.(); }

/**
 * The companion looked for whenever it may have started or stopped, on every screen and whatever
 * route works: rarely once it answers; while it is missing, less and less often (companionWait); not
 * at all while the tab is hidden; at once when the window comes back or the assistant opens (plan C15).
 */
export function watchCompanion(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined, busy = false, stopped = false, misses = 0;
  const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';
  const wait = () => {
    clearTimeout(timer);
    if (stopped || hidden()) return;
    const found = aiStatus.peek().companion === 'ok';
    timer = setTimeout(look, companionWait(found, misses));
  };
  // never a second look while one is in flight: a companion that hangs would pile up requests
  const look = async () => {
    clearTimeout(timer);
    if (busy || stopped) return;
    busy = true;
    try { await refreshStatus(true); } catch { /* the next look tries again */ } finally {
      busy = false;
      misses = aiStatus.peek().companion === 'ok' ? 0 : misses + 1;
      wait();
    }
  };
  const again = () => { misses = 0; void look(); };
  const shown = () => { if (hidden()) clearTimeout(timer); else again(); };
  addEventListener('focus', again);
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', shown);
  wakeWatch = again;
  wait();
  return () => {
    stopped = true; clearTimeout(timer); removeEventListener('focus', again);
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', shown);
    if (wakeWatch === again) wakeWatch = null;
  };
}

// ── conversations ────────────────────────────────────────────
// Each conversation is a file of the project (.tramme/chats/<id>.json); an
// index lists them for the history. "New conversation" keeps the others.

export interface ChatMeta { id: string; title: string; created: string; modified: string; count: number }

const runner = new ToolRunner();
/** given: the project's note (brief, plan, installed plugins) as this conversation last read it, sent again only when it changes */
let session: { companion?: string; server: ServerSession; given?: string } = { server: new ServerSession() };
let created = '';

export const chat = signal<ChatItem[]>([]);
/** the conversations of the project, most recent first */
export const chats = signal<ChatMeta[]>([]);
/** the open conversation; null until its first message is saved */
export const chatId = signal<string | null>(null);

const pid = () => S.project.peek().id;
const newChatId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const sorted = (list: ChatMeta[]) => [...list].sort((a, b) => b.modified.localeCompare(a.modified));

/** a conversation file: its items and how to continue it */
function parse(text: string) {
  const j = JSON.parse(text);
  if (Array.isArray(j)) return { items: j as ChatItem[], companion: undefined, server: undefined, created: '', queue: [] as Queued[] };
  return {
    items: (Array.isArray(j.items) ? j.items : []) as ChatItem[],
    companion: typeof j.companion === 'string' ? j.companion : undefined,
    server: Array.isArray(j.server) ? (j.server as Message[]) : undefined,
    created: typeof j.created === 'string' ? j.created : '',
    queue: (Array.isArray(j.queue) ? j.queue.filter((q: Queued) => q && typeof q.id === 'string' && typeof q.text === 'string') : []) as Queued[],
  };
}

function titleOf(items: ChatItem[]): string {
  const first = items.find((it) => it.role === 'user' && it.text)?.text ?? t('ai.conversation');
  const line = first.replace(/\s+/g, ' ').trim();
  return clip(line, 69);
}

/** open the most recent conversation of the project; an older single chat.json becomes the first one */
export async function loadChats(files: { path: string }[]) {
  const has = (p: string) => files.some((f) => f.path === p);
  let list: ChatMeta[] = [];
  if (has(CHAT_INDEX)) {
    try { list = JSON.parse((await api.readText(pid(), CHAT_INDEX))?.text ?? '[]'); } catch { list = []; }
  }
  if (!list.length && has(CHAT)) {
    const old = await api.readText(pid(), CHAT);
    if (old) {
      try {
        const c = parse(old.text);
        if (c.items.length) {
          const now = new Date().toISOString(), id = newChatId();
          await api.write(pid(), chatPath(id), JSON.stringify({ version: 1, created: now, items: c.items, companion: c.companion, server: c.server }), { type: 'application/json' });
          list = [{ id, title: titleOf(c.items), created: now, modified: now, count: c.items.filter((it) => it.role === 'user').length }];
          await api.write(pid(), CHAT_INDEX, JSON.stringify(list), { type: 'application/json' });
        }
        await api.removeFile(pid(), CHAT).catch(() => {});
      } catch { /* unreadable: left as it is */ }
    }
  }
  chats.value = sorted(list);
  if (chats.peek().length) await openChat(chats.peek()[0].id);
  else newChat();
}

export async function openChat(id: string) {
  const f = await api.readText(pid(), chatPath(id));
  if (!f) {
    chats.value = chats.peek().filter((c) => c.id !== id);
    newChat();
    return;
  }
  const c = parse(f.text);
  runner.clear();
  session = { companion: c.companion, server: new ServerSession(c.server) };
  created = c.created || chats.peek().find((x) => x.id === id)?.created || new Date().toISOString();
  chatId.value = id;
  // messages waiting when the page was left do not leave by themselves: the user sends them
  queue.value = c.queue;
  held.value = c.queue.length > 0;
  // a conversation saved before its calls kept their line: read back from the history
  chat.value = recallDetails(c.items, c.server);
  // the page was closed while a turn of this conversation ran: told, and offered again (plan R7)
  const cut = cutByClosing(pid(), id);
  if (cut !== null) chat.value = [...chat.value, { id: uid(), role: 'assistant', text: failureText(said('closed', t('failure.closed')), { proposal: false, queued: 0 }), failure: { kind: 'closed', again: cut } }];
  // the take left waiting (a reload, a turn cut by an error) is offered again
  const waiting = c.items.findLast((it) => it.proposal)?.proposal;
  if (waiting?.status === 'pending' && waiting.ops?.length) propose({ id: waiting.id, label: waiting.label, ops: waiting.ops });
}

/** a fresh conversation; the previous one stays in the history */
export function newChat() {
  runner.clear();
  session = { server: new ServerSession() };
  created = '';
  chatId.value = null;
  chat.value = [];
  queue.value = [];
  held.value = false;
}

export async function deleteChat(id: string) {
  await api.removeFile(pid(), chatPath(id)).catch(() => {});
  chats.value = chats.peek().filter((c) => c.id !== id);
  await api.write(pid(), CHAT_INDEX, JSON.stringify(chats.peek()), { type: 'application/json' });
  if (chatId.peek() === id) newChat();
}

/** the last few stills keep their picture; older ones keep their caption; the take waiting for a decision keeps its changes */
function lighter(items: ChatItem[]): ChatItem[] {
  let images = 0;
  const p = S.proposal.peek(), waiting = p?.status === 'pending' ? p : null;
  return [...items].reverse().map((it) => {
    if (it.proposal) return { ...it, proposal: { ...it.proposal, ops: it.proposal.id === waiting?.id ? waiting.ops : undefined } };
    if (!it.image) return it;
    if (++images <= 12) return it;
    return { id: it.id, role: it.role, text: `(image : ${it.image.caption})` };
  }).reverse();
}

/** write the open conversation and its line in the index (nothing for an empty one) */
export async function saveChat(items: ChatItem[] = chat.peek()) {
  if (!items.length) return;
  const now = new Date().toISOString();
  let id = chatId.peek();
  if (!id) { id = newChatId(); chatId.value = id; created = now; }
  const data = { version: 1, created, items: lighter(items), companion: session.companion, server: session.server.toJSON(), ...(queue.peek().length ? { queue: queue.peek() } : {}) };
  await api.write(pid(), chatPath(id), JSON.stringify(data), { type: 'application/json' });
  const meta: ChatMeta = { id, title: titleOf(items), created, modified: now, count: items.filter((it) => it.role === 'user').length };
  chats.value = sorted([meta, ...chats.peek().filter((c) => c.id !== id)]);
  await api.write(pid(), CHAT_INDEX, JSON.stringify(chats.peek()), { type: 'application/json' });
}

export interface AskPayload {
  text: string; context: TurnContext; doc: TrammeDoc; decisions: { id: string; status: string }[]; attachments?: Attachment[];
  /** the tools and workflows the message names (/name), in the order written; a tool's form filled in rides with it */
  commands?: Called[];
  /** messages written during the previous turn, answered together, each with its own context (text and context are the last one's) */
  queued?: { text: string; context: TurnContext }[];
  /** the layers of the composition on screen the message is about, alone (plan R6): its proposals are kept to them */
  layers?: string[];
  /** it asks three variants of them (plan R6.2): made as new layers named after them, the originals left */
  variants?: boolean;
}

/** what the user did without the assistant (tools run from the / menu), told at the next message */
const ranAlone: string[] = [];

/** a tool run straight from the / menu, without a model: its activity, pictures and proposal in the conversation */
export async function* runTool(name: string, input: Record<string, unknown>, signal?: AbortSignal): AsyncGenerator<AiEvent> {
  const project = fileProject();
  // a tool run by the person is not kept to the layers an earlier message was about
  runner.layerScope = null;
  const r = yield* runCall(runner, 'use_tool', { name, input }, signal, false);
  if (signal?.aborted || !sameFileProject(project)) return;
  const said = r.content.map((c) => (c.type === 'text' ? c.text : '')).filter(Boolean).join('\n');
  // a tool's error in the person's words, with what to do (plan R1); the model keeps the tool's own
  if (r.isError) yield { type: 'error', message: (r.said && toolErrorText(r.said)) || said };
  else if (runner.notice) yield { type: 'item', item: { id: uid(), role: 'assistant', text: runner.notice } };
  ranAlone.push(`The user ran the tool "${name}" from the / menu with ${JSON.stringify(input)}${r.isError ? ', which failed' : ''}: ${said || 'no message'}`);
  yield { type: 'done' };
}

/** one of the assistant's own tools run as a model would call it, its events then its result (automated checks: __tramme.callTool) */
export async function* callTool(name: string, input: Record<string, unknown>, signal?: AbortSignal): AsyncGenerator<AiEvent, ToolResult> {
  return yield* runCall(runner, name, input, signal);
}

/** the note that tells the assistant which command the message comes with */
function commandNote(c: Command, input?: Record<string, unknown>): string {
  if (c.kind === 'prompt') return `The user picked the workflow "${c.title}" (/${c.name}). Follow it, adapted to what they add in their message:\n${c.prompt}`;
  const filled = input && Object.keys(input).length ? ` They already filled in: ${JSON.stringify(input)}.` : '';
  return `The user called the tool "${c.name}" (/${c.name}): run it with use_tool, its input taken from their message and the context (selection, time), then check the result.${filled}`;
}

/** where a critic's consult goes: the route the turn takes and the critic's model on it; null when the assistant has no route */
export function criticVia(): Via | null {
  const route = aiRoute.peek();
  return route ? viaFor(route, criticModel(route, aiSettings.peek().model)) : null;
}

/** where a request to this model goes on this route, with what the route needs (the chat server, the companion's engine and link) */
function viaFor(route: Route, model: string): Via {
  const engine = engineOf(aiSettings.peek().model);
  // a command line takes its own model name, none for its default
  const asked = route === 'companion' && engine !== 'claude' ? (modelName(model) === CLI_DEFAULT ? '' : modelName(model)) : model;
  return {
    route, model: asked, effort: currentEffort(model),
    ...(route === 'local' ? { target: { url: localBase() } } : route === 'remote' ? { target: { url: `/api/llm/${encodeURIComponent(slotOf(model))}` } } : {}),
    ...(route === 'companion' && engine ? { engine, link: link() } : {}),
  };
}
setCriticHost({ via: criticVia, rounds: () => aiSettings.peek().criticRounds });
setReadingHost({ via: criticVia, counted: countConsult, accepted: () => prefs.peek().acceptReadings || alone(), ask: (r, stills, assets) => askReading(r, stills, assets.map((x) => ({ id: x.id, name: x.name ?? x.id }))) });

/** one user message; yields the assistant's events */
export async function* ask(p: AskPayload, signal: AbortSignal): AsyncGenerator<AiEvent> {
  const project = fileProject();
  const current = () => !signal.aborted && sameFileProject(project);
  if (!aiRoute.peek()) await refreshStatus();
  if (!current()) return;
  const route = aiRoute.peek();
  if (!route) { yield { type: 'error', message: unavailableReason() }; return; }
  // a Claude turn needs its model's listing (its thinking, its effort levels) and a model: the one nobody chose is the recommended
  if (providerOf(aiSettings.peek().model) === 'anthropic') {
    await ensureClaudeModels();
    if (!current()) return;
    if (!aiSettings.peek().model) { yield { type: 'error', message: t('ai.noClaudeModels', { command: companionStart(location.origin) }) }; return; }
  }
  // a proposal neither applied nor refused is dropped at the next message
  const dropped = runner.pending && !p.decisions.some((d) => d.id === runner.pending!.id) ? runner.pending : null;
  runner.clear();
  resetCritic();
  runner.wrotePlugins.clear();
  realWanted.clear();
  const notes = [
    ...p.decisions.map((d) => `Your proposal ${d.id} was ${d.status === 'accepted' ? 'applied' : 'rejected'} by the user.`),
    ...(dropped ? [`Your previous proposal "${dropped.label}" got no answer; it is dropped.`] : []),
  ];
  notes.push(...ranAlone.splice(0));
  // a message about some layers only (plan R6): told to the model, and its proposals kept to them
  runner.layerScope = null;
  if (p.layers?.length) {
    const c = p.doc.compositions[S.compId.peek()];
    const ids = p.layers.filter((id) => c?.layers[id]), names = ids.map((id) => c.layers[id].name ?? id);
    if (ids.length) {
      runner.layerScope = { scope: { comp: S.compId.peek(), layers: ids, names }, base: p.doc };
      notes.push(`This message is about ${names.map((n, i) => `"${n}" (${ids[i]})`).join(', ')} only, in the composition "${S.compId.peek()}": change ${ids.length > 1 ? 'these layers' : 'this layer'} alone, or add new layers; operations on other layers are refused.`);
      if (p.variants) notes.push(`Make three variants of ${ids.length > 1 ? 'each of these layers' : 'this layer'}, each a different take (another type treatment, colour, layout or motion), as new layers with the ids ${ids.map((id) => `${id}~v1, ${id}~v2 and ${id}~v3`).join('; ')}, at the same place and time; leave the original as it is. The editor shows them side by side and the user keeps one.`);
    }
  }
  // the person's taste, as kept on this device (plan R9)
  if (prefs.peek().learnTaste) notes.push(...tasteNotes(S.project.peek().id));
  for (const c of p.commands ?? []) notes.push(commandNote(c.cmd, c.input));
  notes.push(...describe(p.attachments ?? [], p.doc));
  // the interface's language is the user's: the answers, proposal titles and new layer names follow it
  notes.push(`The user's interface is in ${locale === 'fr' ? 'French' : 'English'}: reply in that language, including the titles of your proposals and the names of the layers you create.`);
  const images = await imageBlocks(p.attachments ?? []);
  if (!current()) return;
  // each agent of the companion keeps its own history (the session is the engine's): another one taking over the conversation reads what was said
  const model = aiSettings.peek().model, cacheTtl = aiSettings.peek().cacheTtl, effort = currentEffort(model), engine = engineOf(model);
  // a conversation saved before the engines holds Claude's session alone
  const kept = session.companion && !session.companion.includes(':') ? `claude:${session.companion}` : session.companion;
  const resumed = route === 'companion' && engine && kept?.startsWith(`${engine}:`) ? kept.slice(engine.length + 1) : undefined;
  const fresh = route === 'companion' ? !resumed : !session.server.messages.length;
  if (fresh) notes.unshift(...earlier());
  // the project's brief, when there is one, is given with the first message: the assistant follows it from the first word
  const readBrief = async () => (await api.readText(project.id, BRIEF_PATH).catch(() => null))?.text ?? undefined;
  const brief = await readBrief();
  if (!current()) return;
  // the moodboard, when explored/validated, guides visual direction and palette
  const readMoodboard = async () => {
    try { const parsed = parseMoodboard((await api.readText(project.id, MOODBOARD_PATH))?.text); return parsed ? moodboardText(parsed) : undefined; } catch { return undefined; }
  };
  const moodboard = await readMoodboard();
  if (!current()) return;
  // the film plan rides beside it: the kinds of picture, the scenes and the direction the assistant follows
  let plan: string | undefined;
  try { const parsed = parsePlan((await api.readText(project.id, FILM_PLAN_PATH))?.text); plan = parsed ? planText(parsed) : undefined; } catch { plan = undefined; }
  if (!current()) return;
  // the installed plugins, named once (enabled, not turned off here): the assistant searches them when the project's own vocabulary falls short
  const offHere = offIn(S.doc.peek());
  const mine = installed.peek().filter((x) => x.enabled && !offHere.includes(x.manifest.id)).map((x) => `${x.manifest.name}${x.manifest.description ? `: ${x.manifest.description}` : ''}`);
  // the packs that ship with the editor, each entry in a line by need: reachable without being in the project
  const packs = await shippedPacks();
  // the inputs of the editor's own tools the prompt names: the same for every project, they ride in the cached part
  const signatures = toolSignatures(S.registry.peek(), namedTools(reference));
  // the system prompt is the part that is the same for every project and every turn; the project's part goes with the message, when it changed
  const parts = systemParts(reference, brief, mine, assistantPackLines(packs), plan, signatures, startingPoints(project.id), moodboard), system = { fixed: parts.fixed, variable: '' };
  const told = fresh || session.given !== parts.variable ? parts.variable : '';
  session.given = parts.variable;
  const prompt = withProject(p.queued ? queuedPrompt(p.queued.map((m) => ({ text: m.text, ctx: m.context })), notes) : userPrompt(p.text, p.context, notes), told);
  const target = route === 'local' ? { url: localBase() } : route === 'remote' ? { url: `/api/llm/${encodeURIComponent(slotOf(model))}` } : undefined;
  // Claude by its model id; a command line by its own model name, none for its default
  const asked = engine === 'claude' ? model : modelName(model) === CLI_DEFAULT ? '' : modelName(model);
  /** one attempt; a later one goes on from the conversation (the companion's session, the server's messages) */
  const attempt = (again: string | null): AsyncGenerator<AiEvent> => {
    if (route === 'companion' && engine) {
      const sessionId = again === null ? resumed : session.companion?.startsWith(`${engine}:`) ? session.companion.slice(engine.length + 1) : undefined;
      // no session opened yet: the message is sent again whole
      const text = again === null || !sessionId ? prompt : again;
      return companionTurn(link(), { engine, prompt: text, system: joinSystem(system), model: asked, effort, sessionId, images: again === null ? images : [] }, runner, signal, (id) => { session.companion = `${engine}:${id}`; });
    }
    // a small model reads short instructions and gets a few tools (plan R11); Claude and the large models get all
    const lean = route !== 'server' && smallModel(modelName(model), aiSettings.peek().small ?? 'auto');
    const sys = lean ? SMALL_INSTRUCTIONS : system, only = lean ? SMALL_TOOLS : undefined;
    return session.server.turn(again ?? prompt, model, sys, runner, signal, again === null ? { images, target, effort, cacheTtl, only } : { target, effort, cacheTtl, only });
  };
  // what the project has spent before this turn, against its ceiling (plan R5): over it, the turn does not start
  turnSpend.tokens = 0; turnSpend.capped = false; turnSpend.warned = new Set();
  turnSpend.before = spent(journal(project.id)).tokens;
  for (const c of ceilings(0, turnSpend.before, prefs.peek())) {
    const values = { used: shortTokens(c.used), cap: shortTokens(c.cap) };
    turnSpend.warned.add(`${c.key}-${c.level}`);
    yield { type: 'item', item: { id: uid(), role: 'assistant', text: c.level === 'over' ? t('spend.projectOver', values) : t('spend.projectNear', values) } };
    if (c.level === 'over') { yield { type: 'done' }; return; }
  }
  // what the turn costs, told at its end
  const started = Date.now(), calls = runner.calls;
  const tally: Tally = { usage: NO_USAGE, seen: 0, reported: false };
  /** the tool calls of the scenes built apart: their own lines hold them, the director's does not */
  let apart = 0;
  if (!current()) return;
  // the turn, then its scenes built apart and their assembly; a stop ends it, and the usage line below still tells what was spent
  const work = async function* (): AsyncGenerator<AiEvent> {
    yield* resuming(attempt, signal, tally);
    if (!current() || turnSpend.capped) return;
    // a film planned this turn with scenes to build is built scene by scene, each in a fresh context, then assembled in this one
    if (aiSettings.peek().scenesApart === 'auto' && !signal.aborted && !turnSpend.capped) {
      const readPlan = async () => {
        const result = await api.readText(project.id, FILM_PLAN_PATH).catch(() => null);
        return current() ? parsePlan(result?.text) : null;
      };
      const planned = await readPlan();
      if (!current() || turnSpend.capped) return;
      // the plan must be this turn's: an old plan does not start a run on an unrelated message
      // keep short films (<= 30 s and <= 6 scenes) in one coherent context; split long films apart
      const liveDoc = runner.liveDoc();
      const todo = planned ? todoScenes(planned, liveDoc).run : [];
      const totalSeconds = planned ? planned.scenes.reduce((sum, sc) => sum + (sc.seconds || (sc.comp ? liveDoc.compositions[sc.comp]?.duration : 0) || 0), 0) : 0;
      if (planned && Date.parse(planned.updated) >= started && todo.length >= 3 && (todo.length > 6 || totalSeconds > 30)) {
        // the brief and the plan as the director left them: each scene reads them with its first message, under the same system prompt as every turn
        const briefNow = (await readBrief()) ?? brief;
        const moodboardNow = (await readMoodboard()) ?? moodboard;
        if (!current() || turnSpend.capped) return;
        const sceneParts = systemParts(reference, briefNow, mine, assistantPackLines(packs), planText(planned, { scene: true }), signatures, undefined, moodboardNow);
        const via = viaFor(route, model);
        // what each scene's turn used, for its own line and to leave out of the director's
        const sceneUse = new Map<string, { tools: number; images: number }>();
        const sceneTurn = (scenePrompt: string, scene: PlanScene) => (async function* (): AsyncGenerator<AiEvent> {
          if (!current() || turnSpend.capped) return;
          const own = new ServerSession(), mine2: Tally = { usage: NO_USAGE, seen: 0, reported: false }, before = runner.calls;
          let sid: string | undefined;
          runner.scope = { comp: scene.comp!, root: S.doc.peek().root, tokens: [] };
          try {
            yield* resuming((again) => freshTurn({ prompt: again && (route !== 'companion' || sid) ? again : withProject(scenePrompt, sceneParts.variable), system, tools: true, via, runner, signal, effort, cacheTtl, session: own, sessionId: again ? sid : undefined, onSession: (id) => { sid = id; } }), signal, mine2);
          } finally {
            runner.scope = null;
            sceneUse.set(scene.id, { tools: runner.calls - before, images: mine2.seen });
            apart += runner.calls - before;
          }
          yield { type: 'usage', usage: mine2.usage };
        })();
        const result = yield* runScenes({
          plan: planned, doc: () => runner.liveDoc(), turn: sceneTurn, read: readPlan,
          save: async (p) => {
            if (!current()) throw new Error('the project changed while the plan was being saved');
            await api.write(project.id, FILM_PLAN_PATH, JSON.stringify(p, null, 1));
            if (!current()) throw new Error('the project changed while the plan was being saved');
          },
          line: (scene, u, ms) => ({ ...u, tools: sceneUse.get(scene.id)?.tools ?? 0, images: sceneUse.get(scene.id)?.images ?? 0, ms, model, route: USAGE_ROUTE[route], scene: scene.name }),
          signal,
        });
        if (!current() || turnSpend.capped) return;
        // stopped by a failure that waits for the user (the account's limit): no assembly of a film with scenes missing,
        // the user is told what is left, built when they ask to go on
        if (!signal.aborted && result.stopped) yield { type: 'item', item: { id: uid(), role: 'assistant', text: t('studio.scenesStopped', { n: result.skipped.filter((s) => s.why.startsWith('not built')).length }) } };
        else if (!signal.aborted) {
          // the director assembles with the plan as the scenes left it, told only when it moved
          const after = systemParts(reference, briefNow, mine, assistantPackLines(packs), planText((await readPlan()) ?? planned), signatures, undefined, moodboardNow).variable;
          if (!current() || turnSpend.capped) return;
          const changed = after !== session.given ? after : '';
          session.given = after;
          yield* resuming(attempt, signal, tally, withProject(assemblyNote(result), changed));
        }
      }
    }
  };
  try { yield* work(); } catch (e) { if (!signal.aborted) throw e; } finally { runner.layerScope = null; }
  if (!sameFileProject(project)) return;
  const { usage, seen, reported } = tally;
  const harvest = harvestNote([...runner.wrotePlugins]);
  if (harvest) yield { type: 'item', item: { id: uid(), role: 'assistant', text: harvest } };
  const wanted = realNote([...realWanted]);
  if (wanted) yield { type: 'item', item: { id: uid(), role: 'assistant', text: wanted } };
  // the turn in the project's journal (plan R5): its tokens when the route told them, how long it took
  note(project.id, { at: Date.now(), kind: 'turn', provider: model, ms: Date.now() - started, ...(reported ? { tokens: tokensOf(usage) } : {}) });
  yield { type: 'item', item: { id: uid(), role: 'assistant', usage: { ...usage, tools: runner.calls - calls - apart, images: seen, ms: Date.now() - started, model, route: USAGE_ROUTE[route], ...(reported ? {} : { unknown: true as const }), ...(consultsOf() ? { consults: consultsOf() } : {}) } } };
  yield { type: 'done' };
}

/** what the turn under way has spent against the ceilings of the settings (plan R5): its tokens (its scenes built apart
 * included), the project's before it, the warnings already given, and whether a ceiling stopped it */
const turnSpend = { tokens: 0, before: 0, warned: new Set<string>(), capped: false };


/** what a turn has cost so far, and the pictures it looked at */
interface Tally { usage: Usage; seen: number; reported: boolean }

/**
 * A turn run until it ends, going on by itself after a failure that passes
 * (a busy server, a dropped connection) with the same notes and waits. Its usage
 * is added to `tally`; `first` is the message of the first attempt when it is not
 * the conversation's own (the assembly after the scenes).
 */
async function* resuming(attempt: (again: string | null) => AsyncGenerator<AiEvent>, signal: AbortSignal, tally: Tally, first: string | null = null): AsyncGenerator<AiEvent> {
  for (let n = 0, failure = ''; ; n++) {
    const again = n ? resumeNote(failure) : first;
    failure = '';
    try {
      for await (const ev of attempt(again)) {
        if (ev.type === 'usage') {
          tally.usage = addUsage(tally.usage, ev.usage); tally.reported = true;
          // a ceiling of the settings: said at 80 %, the turn stopped at 100 %
          turnSpend.tokens += tokensOf(ev.usage);
          for (const c of ceilings(turnSpend.tokens, turnSpend.before, prefs.peek())) {
            const said = `${c.key}-${c.level}`;
            if (turnSpend.warned.has(said)) continue;
            turnSpend.warned.add(said);
            const values = { used: shortTokens(c.used), cap: shortTokens(c.cap) };
            yield { type: 'item', item: { id: uid(), role: 'assistant', text: c.key === 'turn' ? (c.level === 'over' ? t('spend.turnOver', values) : t('spend.turnNear', values)) : (c.level === 'over' ? t('spend.projectOver', values) : t('spend.projectNear', values)) } };
            if (c.level === 'over') { turnSpend.capped = true; return; }
          }
          continue;
        }
        if (ev.type === 'item' && ev.item.image) tally.seen++;
        // an error the turn will get over is held back, told below with the wait
        if (ev.type === 'error' && resumable(ev.message, n)) failure = ev.message;
        else yield ev;
      }
    } catch (e) {
      if (signal.aborted || !resumable((e as Error).message, n)) throw e;
      failure = (e as Error).message;
    }
    if (!failure) break;
    const wait = RESUME_DELAYS[n];
    yield { type: 'item', item: { id: uid(), role: 'assistant', text: t('ai.resumeIn', { error: failure, s: wait, n: n + 1, max: RESUME_DELAYS.length }) } };
    await pause(wait * 1000, signal);
  }
}

/** the route of a turn as the usage line names it, so the bench can price it: the Messages API (server), the chat-format providers (chat), the companion, a local model */
const USAGE_ROUTE: Record<Route, TurnUsage['route']> = { server: 'server', remote: 'chat', companion: 'companion', local: 'local' };

/** the waits before each new attempt, in seconds: twice as long each time */
const RESUME_DELAYS = [2, 4, 8, 16, 32, 60];

/** whether the turn goes on by itself after this failure */
const resumable = (message: string, n: number) => aiSettings.peek().resume && n < RESUME_DELAYS.length && passes(message);

/** what the model reads when the turn goes on after a failure */
const resumeNote = (error: string) => `Your previous answer was cut by an error (${error}). Go on from where you stopped: what you already did is kept (your pending proposal, the files you wrote), do not do it again.`;

/** the user decided on the proposal: the tools see the applied document from now on */
export function decided(id: string) { if (runner.pending?.id === id) runner.clear(); }

export function stop() { if (aiRoute.peek() === 'companion') stopCompanion(link()); }

/** the conversation so far, as text, for a model that did not take part in it */
function earlier(): string[] {
  const said = chat.peek().slice(0, -1).filter((it) => it.text && !it.thinking).map((it) => `${it.role === 'user' ? 'User' : 'Assistant'}: ${it.text}`);
  if (!said.length) return [];
  let text = said.join('\n');
  if (text.length > 8000) text = `…${text.slice(-8000)}`;
  return [`Earlier messages of this conversation (with another model):\n${text}`];
}

// ── the providers' keys, connected from the settings ─────────
/** the server's answer again (keys, models), after a provider was connected or removed */
export async function providersChanged() {
  aiStatus.value = { ...aiStatus.peek(), server: null };
  aiModels.value = { ...aiModels.peek(), remote: {} };
  await refreshStatus(true);
}
export async function connectProvider(provider: KeyedProvider, key: string, fields?: Record<string, string>) { await api.setKey(provider, key, fields); await providersChanged(); }
export async function disconnectProvider(provider: KeyedProvider) { await api.removeKey(provider); await providersChanged(); }
export async function saveCustomProvider(id: string, c: { label: string; base: string; key?: string }) { await api.setCustom(id, c); await providersChanged(); }
export async function removeCustomProvider(id: string) { await api.removeCustom(id); await providersChanged(); }

/** what installs each command line the companion runs, and signs it in once */
export const CLI_SETUP: Record<'codex' | 'antigravity', { install: string; login: string }> = {
  codex: { install: 'npm install -g @openai/codex', login: 'codex login' },
  antigravity: {
    install: /Win/.test(navigator.userAgent) ? 'irm https://antigravity.google/cli/install.ps1 | iex' : 'curl -fsSL https://antigravity.google/cli/install.sh | bash',
    login: 'agy',
  },
};

/** why a command line of this computer (Codex, Antigravity) cannot answer, '' when it can */
export function cliUnavailable(model: string): string {
  const engine = engineOf(model), { companion, engines } = aiStatus.peek();
  if (!engine || engine === 'claude') return '';
  const cli = providerLabel(model);
  if (companion === 'checking') return t('ai.lookingForTheLocal');
  if (companion === 'unpaired') return t('ai.theLocalCompanionIs');
  if (companion !== 'ok') return t('ai.cliNeedsCompanion', { cli });
  return engines[engine] ? '' : t('ai.cliNotInstalled', { cli, ...CLI_SETUP[engine] });
}

export function unavailableReason(): string {
  const { companion, server, remote, local } = aiStatus.peek(), { prefer, model } = aiSettings.peek();
  const provider = providerOf(model);
  if (provider === 'local') return local === 'unknown' ? t('ai.lookingForLocalModels') : t('ai.noLocalModelServer', { url: aiSettings.peek().localUrl });
  if (engineOf(model) !== 'claude' && engineOf(model)) return cliUnavailable(model);
  if (provider !== 'anthropic') return remote[slotOf(model)] ? '' : t('ai.providerNotConnected', { provider: providerLabel(model) });
  if (companion === 'checking') return t('ai.lookingForTheLocal');
  if (prefer === 'companion' || (prefer === 'auto' && !server)) {
    if (companion === 'unpaired') return t('ai.theLocalCompanionIs');
    return t('ai.noAccessToClaude', { command: companionStart(location.origin) });
  }
  return t('ai.providerNotConnected', { provider: 'Anthropic' });
}
