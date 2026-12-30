// The turns of the conversation, whatever shows them (the assistant panel of
// the atelier, the notes of the studio): a message goes with what it is about
// (the composition, the time, the selection; in the studio the scene and the
// point of the picture a note is pinned on), the events of the turn show as
// they come, the proposal is applied or refused (undoable like any edit), and
// the user is told when a long turn is over.

import { plainCommand } from '../plain-commands.ts';
import { prefs } from '../settings.ts';
import { learn } from '../taste.ts';
import { failureAction, failureKind, failureText, said, turnRunning } from './failure-text.ts';
import { keepVariantOps } from '../variants.ts';
import { signal } from '@preact/signals';
import type { AiEvent, ChatItem } from '../api.ts';
import { aiSettings, ask, chat, chatId, decided, runTool, saveChat, stop as stopAi } from './index.ts';
import { inputLine, type Called, type Command } from './commands.ts';
import { paused, uid } from './calls.ts';
import { opLine } from './tools.ts';
import { attaching, pending } from '../attachments.ts';
import { enqueue, flushQueue, held, queue, written, type Queued } from './queue.ts';
import { acceptProposal, commit, comp, propose, rejectProposal, S, select, toast, uiTime } from '../state.ts';
import { applyOps, type TrammeDoc } from '@tramme/core';
import { partKey, partOps, proposalParts, remainingOps, type ProposalPart } from '../proposal-parts.ts';
import { clip, layerName, timecode } from '../model.ts';
import { anchorPoint, marksOf, type Pin } from '../retouch.ts';
import { away, notify } from '../notify.ts';
import { turnBegins, turnEnds } from '../confirm.ts';
import { preview } from '../preview.ts';
import { t } from '../i18n/index.ts';
import { fileProject, sameFileProject } from '../files.ts';

/** a turn is under way */
export const running = signal(false);
/** the text item receiving words right now (no activity line under it meanwhile) */
export const streaming = signal<string | null>(null);
/** when the current turn started, for the activity line */
export const turnStart = signal(0);
/** a picture of the conversation shown large */
export const lightbox = signal<string | null>(null);
let controller: AbortController | null = null;
/** the end of a turn is being settled: a decision made by it does not send the queue yet */
let ending = false;
/** decisions on proposals not yet reported to the agent */
const decisions = new Map<string, string>();

/** what a studio note is about besides the time: the scene, the point of the picture and the layer under it */
export interface Anchor { scene?: { name: string; from: number; to: number }; pins?: Pin[]; /** the layers the message is about, alone (plan R6) */ layers?: string[]; /** it asks three variants of them (plan R6.2) */ variants?: boolean }

/** what the message is about; reactive when called during render */
export function contextLine(live = false): { text: string; data: Record<string, unknown> } {
  const c = live ? comp.value : comp.peek(), now = live ? uiTime.value : S.time.peek();
  const ids = (live ? S.selection.value : S.selection.peek()).filter((id) => c.layers[id]);
  const names = ids.map((id) => layerName(id, c.layers[id]));
  const text = `${names.length ? names.join(', ') : t('common.composition')} · ${timecode(now, c.fps)}`;
  return {
    text,
    data: {
      compId: S.compId.peek(), time: +now.toFixed(4), frame: Math.round(now * c.fps), fps: c.fps,
      selection: ids.map((id) => ({ id, name: c.layers[id].name ?? id, type: c.layers[id].type })),
    },
  };
}

function update(id: string, fn: (it: ChatItem) => ChatItem) {
  chat.value = chat.value.map((it) => (it.id === id ? fn(it) : it));
}

// The words of a turn arrive by the hundred each second: they are gathered and
// written to the conversation a few times a second, not one render per word.
const STREAM_FLUSH = 50;
const words = new Map<string, { text: string; thinking: string }>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

/** the words gathered so far, written to their items at once */
function flushWords() {
  if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
  if (!words.size) return;
  const batch = new Map(words);
  words.clear();
  chat.value = chat.value.map((it) => {
    const w = batch.get(it.id);
    if (!w) return it;
    return {
      ...it,
      ...(w.text ? { text: (it.text ?? '') + w.text } : {}),
      ...(w.thinking && it.thinking ? { thinking: { ...it.thinking, text: it.thinking.text + w.thinking } } : {}),
    };
  });
}

function gather(id: string, kind: 'text' | 'thinking', delta: string) {
  const w = words.get(id) ?? { text: '', thinking: '' };
  w[kind] += delta;
  words.set(id, w);
  flushTimer ??= setTimeout(flushWords, STREAM_FLUSH);
}

/** a message for the assistant; commands: the tools and workflows it names (/name), in the order written; anchor: the scene and point of a studio note */
export async function send(text: string, opts: { commands?: Called[]; anchor?: Anchor } = {}) {
  const atts = pending.peek(), { anchor } = opts, command = opts.commands?.length ? opts.commands : undefined;
  if ((!text.trim() && !atts.length) || attaching.peek()) return;
  // a turn runs: the message waits for its end (a command stays unavailable meanwhile)
  if (running.peek()) { if (!command) enqueue(text, anchor); return; }
  // a plain command the rules read is done at once, without the assistant (plan R12)
  if (!command && !atts.length && !anchor?.layers && plainNow(text)) return;
  // messages kept by a stop leave first, the new one with them
  if (queue.peek().length && !command) { await flushQueue({ text, anchor }); return; }
  await startTurn([written(text, anchor)], command);
}

/** a plain command done at once (plan R12): the message, the change as one step of undo, a line saying so */
export function plainNow(text: string): boolean {
  const made = plainCommand(text, S.doc.peek(), S.compId.peek(), S.selection.peek());
  if (!made) return false;
  const label = clip(text.trim(), 60);
  if (!commit(label, made.ops)) return false;
  if (made.select) select(made.select);
  chat.value = [...chat.value, { id: uid(), role: 'user', text, context: contextLine().text, at: S.time.peek() }, { id: uid(), role: 'assistant', text: t('plain.done') }];
  saveChat(chat.value).catch(() => {});
  return true;
}

/** one turn of the agent for these messages (one, or the queue's), each shown as written and sent with its own context */
export async function startTurn(messages: Queued[], commands?: Called[]) {
  held.value = false;
  chat.value = [...chat.value, ...messages.map((m): ChatItem => ({
    id: uid(), role: 'user', text: m.text, context: m.context, at: m.at,
    ...(m.anchor?.scene ? { scene: m.anchor.scene.name } : {}),
    ...(m.anchor?.pins?.length ? { pins: m.anchor.pins, pin: anchorPoint(m.anchor.pins[0]) } : {}),
    ...(m.attachments.length ? { attachments: m.attachments.map(({ path, name, kind, asset }) => ({ path, name, kind, asset })) } : {}),
  }))];
  const ds = [...decisions].map(([id, status]) => ({ id, status }));
  decisions.clear();
  // changes applied without the user: the turn works on its own, nothing is asked
  const auto = aiSettings.peek().apply !== 'off';
  // the marks are numbered across the whole turn: "mark 3" is one mark, whichever message it was drawn for
  let marked = 1;
  const contexts = messages.map(({ data, anchor }) => {
    const marks = marksOf(anchor?.pins ?? [], marked);
    marked += marks.length;
    return { ...data, autonomous: auto, ...(anchor?.scene ? { scene: anchor.scene } : {}), ...(marks.length ? { marks } : {}) };
  });
  // written now, so a page closed in the middle of the turn keeps the message and offers it again (plan R7)
  saveChat().catch(() => {});
  const ended = turnRunning(S.project.peek().id, chatId.peek() ?? '', messages.at(-1)!.text);
  const last = messages.length - 1, attachments = messages.flatMap((m) => m.attachments);
  const only = messages[last].anchor?.layers?.filter((id) => comp.peek().layers[id]);
  await consume((signal) => ask({
    text: messages[last].text, context: contexts[last], doc: S.doc.peek(), decisions: ds, attachments, ...(commands?.length ? { commands } : {}), ...(only?.length ? { layers: only, ...(messages[last].anchor?.variants ? { variants: true } : {}) } : {}),
    ...(messages.length > 1 ? { queued: messages.map((m, i) => ({ text: m.text, context: contexts[i] })) } : {}),
  }, signal), auto).finally(ended);
}

/** a tool of the / menu run at once, without the assistant */
export async function runCommand(cmd: Command, input: Record<string, unknown>, said?: string) {
  if (running.peek()) return;
  const line = inputLine(input);
  // `said`: what the editor does on its own, in a plain sentence, instead of the command line the user would type
  chat.value = [...chat.value, { id: uid(), role: 'user', text: said ?? `/${cmd.name}${line ? ` · ${line}` : ''}`, context: contextLine().text, at: S.time.peek() }];
  await consume((signal) => runTool(cmd.name, input, signal), false);
}

/** a failed turn told in three sentences (plan R7), with the message it was answering for a press to send again */
function failedItem(error: string, from: number): ChatItem {
  const kind = failureKind(error), action = failureAction(kind);
  const asked = chat.peek().slice(0, from + 1).findLast((it) => it.role === 'user' && it.text)?.text;
  const again = action === 'goOn' ? t('failure.goOnText') : action ? asked : undefined;
  const p = S.proposal.peek();
  return { id: uid(), role: 'assistant', text: failureText(error, { proposal: p?.status === 'pending', queued: queue.peek().length }), failure: { kind, ...(again ? { again } : {}) } };
}

/** shows the events of a turn (the assistant's, or a tool run alone) as they come, then saves the conversation */
export async function consume(start: (signal: AbortSignal) => AsyncGenerator<AiEvent>, auto: boolean) {
  const project = fileProject();
  running.value = true;
  turnBegins(auto);
  turnStart.value = Date.now();
  streaming.value = null;
  controller = new AbortController();
  const turnController = controller;
  const cancelIfChanged = () => {
    if (!sameFileProject(project) && !turnController.signal.aborted) { turnController.abort(); stopAi(); }
  };
  const offProject = S.project.subscribe(cancelIfChanged), offDocUrl = S.docUrl.subscribe(cancelIfChanged);
  const from = chat.peek().length, signal = turnController.signal;
  let error = '';
  try {
    for await (const ev of start(signal)) {
      if (!sameFileProject(project)) { cancelIfChanged(); break; }
      if (ev.type === 'text') { gather(ev.id, 'text', ev.delta); streaming.value = ev.id; continue; }
      if (ev.type === 'thinking') { gather(ev.id, 'thinking', ev.delta); continue; }
      // any other event comes after the words gathered before it
      flushWords();
      if (ev.type === 'item') { chat.value = [...chat.value, ev.item]; streaming.value = ev.item.text !== undefined ? ev.item.id : null; }
      else if (ev.type === 'thinking-done') update(ev.id, (it) => ({ ...it, thinking: it.thinking && { ...it.thinking, done: true, ms: Date.now() - (it.thinking.start ?? Date.now()) } }));
      else if (ev.type === 'tool-done') update(ev.id, (it) => ({ ...it, tool: it.tool && { ...it.tool, done: true, error: ev.error, detail: ev.detail, progress: undefined, ms: Date.now() - (it.tool.start ?? Date.now()) } }));
      else if (ev.type === 'tool-progress') update(ev.id, (it) => ({ ...it, tool: it.tool && { ...it.tool, progress: ev.progress } }));
      else if (ev.type === 'proposal') {
        propose({ id: ev.id, label: ev.label, ops: ev.ops });
        const card = { id: ev.id, label: ev.label, count: ev.ops.length, status: 'pending' as const, lines: ev.ops.slice(0, 40).map(opLine) };
        // the agent refines its proposal: the card updates in place
        if (chat.value.some((it) => it.proposal?.id === ev.id)) chat.value = chat.value.map((it) => (it.proposal?.id === ev.id ? { ...it, proposal: card } : it));
        else chat.value = [...chat.value, { id: uid(), role: 'assistant', proposal: card }];
        // apply everything, as it comes: the document moves while the assistant works
        if (aiSettings.peek().apply === 'all') decide(true);
      } else if (ev.type === 'proposal-clear') {
        if (S.proposal.peek()?.id === ev.id) S.proposal.value = null;
        chat.value = chat.value.filter((it) => it.proposal?.id !== ev.id);
      } else if (ev.type === 'reload') {
        preview.reload(ev.assets).catch((e) => toast(t('assistant.pluginError', { error: (e as Error).message }), 'error'));
      } else if (ev.type === 'error') { error = ev.message; chat.value = [...chat.value, failedItem(error, from)]; }
    }
  } catch (e) {
    if (sameFileProject(project) && (e as Error).name !== 'AbortError') { error = (e as Error).message; chat.value = [...chat.value, failedItem(error, from)]; }
  } finally {
    offProject(); offDocUrl();
    if (!sameFileProject(project)) {
      if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
      words.clear();
      turnEnds();
      running.value = false;
      streaming.value = null;
      controller = null;
      paused.value = false;
      return;
    }
    flushWords();
    turnEnds();
    running.value = false;
    streaming.value = null;
    controller = null;
    paused.value = false;
    chat.value = chat.value.map((it) => (it.tool && !it.tool.done ? { ...it, tool: { ...it.tool, done: true, ms: Date.now() - (it.tool.start ?? Date.now()) } }
      : it.thinking && !it.thinking.done ? { ...it, thinking: { ...it.thinking, done: true, ms: Date.now() - (it.thinking.start ?? Date.now()) } } : it));
    // stopped by the user: nothing applied, nothing to tell
    ending = true;
    try { if (!signal.aborted) finished(from, error, Date.now() - turnStart.peek()); } finally { ending = false; }
    // a stop or a failure keeps the queue; otherwise it leaves unless a proposal waits for its decision
    held.value = signal.aborted || !!error;
    saveChat(chat.value).catch(() => {});
    if (!held.peek() && S.proposal.peek()?.status !== 'pending') flushQueue().catch(() => {});
  }
}

/** a turn longer than this is told even when the user stayed in the editor */
const LONG_TURN = 15_000;

/**
 * The turn is over: its proposal applied when the user chose so, then the
 * user told (a notification in the background, a message after a long turn,
 * always when something was applied without them).
 */
function finished(from: number, error: string, ms: number) {
  const { notify: tell, apply } = aiSettings.peek();
  const turn = chat.peek().slice(from);
  const p = S.proposal.peek();
  const proposal = p?.status === 'pending' && turn.some((it) => it.proposal?.id === p.id) ? p : null;
  const applied = !error && !!proposal && apply === 'turn' && decide(true);
  const said = turn.filter((it) => it.role === 'assistant' && it.text).at(-1)?.text?.replace(/\s+/g, ' ').trim();
  const body = error ? t('assistant.doneError', { error })
    : applied ? t('assistant.doneApplied', { label: proposal!.label })
    : proposal ? t('assistant.doneProposal', { label: proposal.label })
    : said ? clip(said, 140) : t('assistant.doneReply');
  if (tell && (away() || ms >= LONG_TURN)) notify(t('assistant.doneTitle', { name: S.project.peek().name }), body, error ? 'error' : 'info');
  else if (applied) toast(body);
}

/** stops the turn under way */
export function stop() {
  paused.value = false;
  stopAi();
  controller?.abort();
}

/** pauses the turn under way before its next tool, or lets it go on */
export function togglePause() {
  if (running.peek()) paused.value = !paused.peek();
}

/**
 * The user (or the automatic application) applies or refuses the proposal:
 * the cards follow, the decision is told to the agent. False when it could
 * not be applied.
 */
export function decide(accept: boolean): boolean {
  const p = S.proposal.peek();
  if (!p) return false;
  // what is left of a proposal taken in part: the rest accepted completes it, the rest refused keeps what was taken
  const before = S.doc.peek();
  const ok = accept ? acceptProposal() : (rejectProposal(), true);
  // what was kept or refused counts for the person's taste (plan R9)
  if (ok && prefs.peek().learnTaste && p.ops.length) learn(S.project.peek().id, p.ops, before, accept);
  if (!ok) {
    // the film changed during the turn and the proposal no longer applies as it is (plan R7)
    let applies = true;
    try { applyOps(S.doc.peek(), p.ops); } catch { applies = false; }
    if (!applies && !chat.peek().at(-1)?.failure) {
      const message = said('changed', t('failure.changed'));
      chat.value = [...chat.value, { id: uid(), role: 'assistant', text: failureText(message, { proposal: true, queued: queue.peek().length }), failure: { kind: 'changed' } }];
    }
    return false;
  }
  settled(p.id, accept || p.taken ? 'accepted' : 'rejected');
  return true;
}

/** the proposal decided: the cards follow, the decision is told to the agent, the queue goes on */
function settled(id: string, status: 'accepted' | 'rejected') {
  const p = S.proposal.peek();
  if (p?.id === id && p.status === 'pending') S.proposal.value = { ...p, status };
  decisions.set(id, status);
  decided(id);
  chat.value = chat.value.map((it) => (it.proposal?.id === id ? { ...it, proposal: { ...it.proposal, status } } : it));
  saveChat(chat.value).catch(() => {});
  // the queue was waiting for this decision
  if (!ending && !running.peek() && !held.peek() && queue.peek().length) flushQueue().catch(() => {});
}

/** one of the variants a proposal makes of a layer kept in its place, the others left (plan R6.2): one step of undo */
export function keepVariant(of: string, vid: string): boolean {
  const p = S.proposal.peek();
  if (!p || p.status !== 'pending') return false;
  const doc = S.doc.peek(), compId = S.compId.peek();
  let proposed: TrammeDoc;
  try { proposed = applyOps(doc, p.ops).doc; } catch { return false; }
  const ops = keepVariantOps(doc, p.target ?? proposed, compId, of, vid, p.ops);
  if (!ops.length || !commit(`${p.label} · ${t('variants.kept', { n: vid.split('~v')[1] })}`, ops, `ai:${p.id}`)) return false;
  S.proposal.value = { ...p, ops: [], taken: true };
  settled(p.id, 'accepted');
  return true;
}

/**
 * One part of the proposal decided (plan R3): taken into the film (one step of undo), left out, or taken alone
 * with the rest left. The proposal shows what is still open; once nothing is, it is decided: accepted when a part
 * was taken, refused otherwise. False when the part could not be taken.
 */
export function decidePart(part: ProposalPart, how: 'take' | 'leave' | 'only'): boolean {
  const p = S.proposal.peek();
  if (!p || p.status !== 'pending') return false;
  const doc = S.doc.peek(), compId = S.compId.peek();
  let proposed: TrammeDoc;
  try { proposed = applyOps(doc, p.ops).doc; } catch { return false; }
  const target = p.target ?? proposed, parts = proposalParts(doc, proposed, compId, p.ops);
  let taken = !!p.taken;
  if (how !== 'leave') {
    const ops = partOps(doc, target, compId, part, p.ops);
    if (!ops.length || !commit(`${p.label} · ${part.id === null ? t('proposalParts.rest') : part.name}`, ops, `ai:${p.id}`)) return false;
    taken = true;
  }
  const open = how === 'only' ? [] : parts.filter((x) => partKey(x) !== partKey(part));
  const left = remainingOps(S.doc.peek(), target, compId, open, p.ops);
  if (!left.length) { S.proposal.value = { ...p, ops: [], target, taken }; settled(p.id, taken ? 'accepted' : 'rejected'); }
  else S.proposal.value = { ...p, ops: left, target, taken };
  return true;
}

