// The message box, shared by the assistant panel of the atelier and the
// direction bar of the studio: words, files joined, and the / menu of the
// vocabulary's tools (run at once from their form) and workflows (sent with
// the message). What the message is about rides with it (the studio adds the
// scene and the point of the picture a note is pinned on).

import { plainCommand } from '../plain-commands.ts';
import { askingAbout } from './ask-layer.ts';
import { estimate, journal, shortLength, shortTokens } from '../spend.ts';
import type { ComponentChildren, RefObject } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { aiRoute } from '../ai/index.ts';
import { running, runCommand, send, stop, type Anchor } from '../ai/conversation.ts';
import { applyCommand, commandQuery, commandsIn, fieldsOf, inputOf, listCommands, matchCommands, parseCommand, piecesOf, ranked, ready, type Command, type Field } from '../ai/commands.ts';
import { refreshLibrary } from '../library.ts';
import { applyMention, assetMentions, describeAsset, expandMentions, matchMentions, mentionQuery, type Mentionable } from '../mentions.ts';
import { attachFiles, attaching, draft, pending, removePending } from '../attachments.ts';
import { commandUsed, prefs } from '../settings.ts';
import { S, toast } from '../state.ts';
import { FileChip } from './chat.tsx';
import { MicButton, writeInto } from './MicButton.tsx';
import { QueueList } from './QueueList.tsx';
import { BoxMenu, type MenuSide } from './BoxMenu.tsx';
import { Select, Toggle } from './controls.tsx';
import { Icon } from './icons.tsx';
import { t, tr } from '../i18n/index.ts';
import { acceptOf } from '@tramme/project';

/** what the file picker of a message accepts */
/** what a message can carry, by the one table of formats */
export const ATTACHABLE = acceptOf('image', 'audio', 'video', 'document', 'json', 'model');

/** files dropped or picked: joined to the next message */
export const join = (list: FileList | File[] | null | undefined) => { const f = Array.from(list ?? []); if (f.length) attachFiles(f); };

/** a query read at the caret, still the words it was read from (a box emptied or rewritten since drops it) */
const still = (text: string, q: { from: number; query: string } | null, sign: string) => (q && text.slice(q.from, q.from + 1 + q.query.length) === sign + q.query ? q : null);

/** the caret's place again after the words changed under it */
const caretAt = (area: RefObject<HTMLTextAreaElement | null>, at: number) => requestAnimationFrame(() => { const el = area.current; if (el) { el.focus(); el.setSelectionRange(at, at); } });

/**
 * The / menu of a box (the message box, the home's direction box): the
 * commands matching what is typed after a / at the caret (at the start or
 * after a space, so a message can name several), tools first then workflows
 * (the order the keys move in). `keyDown` says whether the key was the menu's;
 * `sync` reads the caret again after the user typed or moved it.
 */
export function useCommandMenu(area: RefObject<HTMLTextAreaElement | null>, text: string, setText: (v: string) => void, commands: Command[], onPick?: (c: Command) => void, prefer: MenuSide = 'above') {
  const [read, setQ] = useState<{ from: number; query: string } | null>(null);
  const [hi, setHi] = useState(0);
  const q = still(text, read, '/');
  const sync = () => { const el = area.current; setQ(el ? commandQuery(el.value, el.selectionStart ?? el.value.length) : null); setHi(0); };
  const found = q ? ranked(matchCommands(commands, q.query, tr), prefs.value.recentCommands, q.query).slice(0, 30) : [];
  const matches = [...found.filter((c) => c.kind === 'tool'), ...found.filter((c) => c.kind === 'prompt')];
  const open = matches.length > 0, at = Math.min(hi, matches.length - 1);
  const pick = (c: Command) => {
    if (!q) return;
    const r = applyCommand(text, q, c.name);
    setText(r.text); setQ(null); setHi(0);
    commandUsed(c.name); onPick?.(c);
    caretAt(area, r.caret);
  };
  const keyDown = (e: KeyboardEvent) => {
    if (!open) return false;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') setHi((i) => (i + (e.key === 'ArrowDown' ? 1 : matches.length - 1)) % matches.length);
    else if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') pick(matches[at]);
    else if (e.key === 'Escape') setQ(null);
    else return false;
    e.preventDefault();
    return true;
  };
  const view = open ? <CommandMenu list={matches} hi={at} prefer={prefer} onHover={setHi} onPick={pick} /> : null;
  return { open, view, keyDown, sync };
}

/**
 * The @ menu of a box: the things that can be tagged (the project's assets,
 * the files of a new film) matching what follows an @ at the caret. `keyDown`
 * says whether the key was the menu's; `sync` reads the caret again after the
 * user typed or moved it.
 */
export function useMentionMenu(area: RefObject<HTMLTextAreaElement | null>, text: string, setText: (v: string) => void, list: Mentionable[], prefer: MenuSide = 'above') {
  const [read, setQ] = useState<{ from: number; query: string } | null>(null);
  const [hi, setHi] = useState(0);
  const q = still(text, read, '@');
  const sync = () => { const el = area.current; setQ(el ? mentionQuery(el.value, el.selectionStart ?? el.value.length) : null); setHi(0); };
  const matches = q ? matchMentions(list, q.query).slice(0, 30) : [];
  const open = matches.length > 0, at = Math.min(hi, matches.length - 1);
  const pick = (m: Mentionable) => {
    if (!q) return;
    const r = applyMention(text, q, m.token);
    setText(r.text); setQ(null);
    caretAt(area, r.caret);
  };
  const keyDown = (e: KeyboardEvent) => {
    if (!open) return false;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') setHi((i) => (i + (e.key === 'ArrowDown' ? 1 : matches.length - 1)) % matches.length);
    else if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') pick(matches[at]);
    else if (e.key === 'Escape') setQ(null);
    else return false;
    e.preventDefault();
    return true;
  };
  const view = open ? (
    <BoxMenu hi={at} prefer={prefer} class="mention-menu">
      <div class="command-list" role="listbox">
        <div class="command-section">{t('assistant.mentions')}</div>
        {matches.map((m, i) => (
          <button key={m.token} role="option" aria-selected={i === at} class={`command-row${i === at ? ' on' : ''}`} onMouseDown={(e) => { e.preventDefault(); pick(m); }} onMouseEnter={() => setHi(i)}>
            <span class="command-icon"><Icon name={m.kind === 'image' ? 'image' : m.kind === 'video' ? 'film' : m.kind === 'audio' ? 'audio' : 'doc'} /></span>
            <span class="command-text"><span class="command-line"><span class="command-title">{m.label}</span><span class="command-name tag">@{m.token}</span></span></span>
          </button>
        ))}
      </div>
    </BoxMenu>
  ) : null;
  return { open, view, keyDown, sync };
}

/** what places a glyph: the layer takes every one of them from the field, so its words fall exactly under the caret */
const TYPE = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontStretch', 'fontVariant', 'fontFeatureSettings', 'fontVariationSettings', 'fontKerning', 'fontOpticalSizing', 'textRendering', 'letterSpacing', 'wordSpacing', 'textTransform', 'textIndent', 'lineHeight', 'tabSize', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderLeftWidth'] as const;

/**
 * A box's words drawn again under it, the /commands and @tags it knows in
 * their colours (a command in the accent, a tag in another): while something
 * is marked, the field's own text is clear and the layer's words are the ones
 * read, the caret and the selection staying the field's. The layer takes the
 * field's typography, padding and width, and follows its scroll.
 */
export function MarkedField({ area, text, isCommand, isTag, children }: { area: RefObject<HTMLTextAreaElement | null>; text: string; isCommand: (name: string) => boolean; isTag: (token: string) => boolean; children: ComponentChildren }) {
  const back = useRef<HTMLDivElement>(null);
  const pieces = piecesOf(text, isCommand, isTag), marked = pieces.some((p) => p.kind);
  useLayoutEffect(() => {
    const el = area.current, b = back.current;
    if (!el || !b) return;
    const cs = getComputedStyle(el);
    for (const k of TYPE) (b.style as unknown as Record<string, string>)[k] = (cs as unknown as Record<string, string>)[k];
    b.style.width = `${el.clientWidth + parseFloat(cs.borderLeftWidth)}px`;
    b.style.height = `${el.offsetHeight}px`;
    b.scrollTop = el.scrollTop;
  });
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const follow = () => { if (back.current) back.current.scrollTop = el.scrollTop; };
    el.addEventListener('scroll', follow, { passive: true });
    return () => el.removeEventListener('scroll', follow);
  }, []);
  return (
    <div class={`marked-field${marked ? ' on' : ''}`}>
      {marked && <div class="marked" ref={back} aria-hidden="true">{pieces.map((p, i) => (p.kind ? <mark key={i} class={`tok-${p.kind}`}>{p.text}</mark> : p.text))}{'\n'}</div>}
      {children}
    </div>
  );
}

/** the commands matching what follows the /, tools first then workflows (the order the keys move in) */
function CommandMenu({ list, hi, prefer, onHover, onPick }: { list: Command[]; hi: number; prefer: MenuSide; onHover: (i: number) => void; onPick: (c: Command) => void }) {
  const row = (c: Command, i: number) => (
    <button key={c.name} role="option" aria-selected={i === hi} class={`command-row${i === hi ? ' on' : ''}`}
      onMouseDown={(e) => { e.preventDefault(); onPick(c); }} onMouseEnter={() => onHover(i)}>
      <span class="command-icon"><Icon name={c.kind === 'tool' ? 'wand' : 'chat'} /></span>
      <span class="command-text">
        <span class="command-line"><span class="command-title">{tr(c.title)}</span><span class="command-name">/{c.name}</span></span>
        <span class="command-desc">{tr(c.description)}</span>
      </span>
      {c.from !== 'tramme' && <span class="command-from" title={c.from}>{c.from}</span>}
    </button>
  );
  const tools = list.filter((c) => c.kind === 'tool').length;
  return (
    <BoxMenu hi={hi} prefer={prefer}>
      <div class="command-list" role="listbox">
        {tools > 0 && <div class="command-section">{t('assistant.tools')}</div>}
        {list.slice(0, tools).map((c, i) => row(c, i))}
        {tools < list.length && <div class="command-section">{t('assistant.workflows')}</div>}
        {list.slice(tools).map((c, i) => row(c, tools + i))}
      </div>
      <div class="command-keys"><span><kbd>↑</kbd><kbd>↓</kbd> {t('assistant.keysMove')}</span><span><kbd>↵</kbd> {t('assistant.keysPick')}</span><span><kbd>Esc</kbd> {t('assistant.keysClose')}</span></div>
    </BoxMenu>
  );
}

/** a field of a tool's form */
function CommandField({ f, value, onChange }: { f: Field; value: unknown; onChange: (v: unknown) => void }) {
  const shown = value ?? f.default;
  let control;
  if (f.kind === 'boolean') control = <Toggle on={!!shown} onChange={onChange} />;
  else if (f.options) control = <Select value={shown === undefined ? '' : String(shown)} options={[...(f.required ? [] : [['', '—'] as [string, string]]), ...f.options.map(([v, l]) => [v, f.kind === 'enum' || f.kind === 'kit' ? tr(l) : l] as [string, string])]} onChange={(v) => onChange(v || undefined)} />;
  else {
    const num = f.kind === 'number' || f.kind === 'integer';
    control = (
      <div class={`field${num ? ' num' : ''}`}>
        <input value={shown === undefined ? '' : String(shown)} inputMode={num ? 'decimal' : undefined} spellcheck={false} placeholder={f.required ? undefined : t('assistant.auto')}
          onInput={(e) => onChange((e.target as HTMLInputElement).value)} />
      </div>
    );
  }
  return <label class="command-field" title={f.description ? tr(f.description) : undefined}><span class="lbl">{tr(f.label)}{f.required ? ' *' : ''}</span>{control}</label>;
}

/** the command written in the message box: its form (tools) or what it does (workflows) */
function CommandCard({ cmd, fields, values, onChange, onRun, canRun, busy }: { cmd: Command; fields: Field[]; values: Record<string, unknown>; onChange: (k: string, v: unknown) => void; onRun: () => void; canRun: boolean; busy: boolean }) {
  return (
    <div class="command-card">
      <div class="command-head"><Icon name={cmd.kind === 'tool' ? 'wand' : 'chat'} /><b>{tr(cmd.title)}</b><span class="faint">{tr(cmd.description)}</span></div>
      {fields.length > 0 && <div class="command-fields">{fields.map((f) => <CommandField key={f.key} f={f} value={values[f.key]} onChange={(v) => onChange(f.key, v)} />)}</div>}
      <div class="command-actions">
        <span class="faint">{cmd.kind === 'tool' ? t('assistant.commandHint') : t('assistant.workflowHint')}</span>
        {cmd.kind === 'tool' && <button class="btn sm primary" disabled={!canRun || busy} onClick={onRun}><Icon name="check" />{t('assistant.run')}</button>}
      </div>
    </div>
  );
}

export interface ComposerProps {
  placeholder: string;
  /** what a message is sent about besides the time and selection (the studio: the scene, the pinned point) */
  anchor?: () => Anchor | undefined;
  /** buttons after the attach button (the studio's pin) */
  tools?: ComponentChildren;
  /** what the message is about, at the bar's middle */
  context?: ComponentChildren;
  /** after a message left, or a tool ran */
  onSent?: () => void;
  /** the studio's list of retouches: the words become an item (true when taken), what waits, and the way to send it all */
  list?: { count: number; onAdd: (text: string, voice: boolean) => boolean; onSendAll: () => void };
  /** the box, for those who focus it from outside */
  area?: RefObject<HTMLTextAreaElement | null>;
  /** the tour's name for the box */
  tour?: string;
}

/** what a message is likely to take, from the project's last turns (plan R5): nothing before there are two */
function TurnEstimate() {
  void running.value;
  const e = estimate(journal(S.project.value?.id ?? ''), 'turn');
  if (!e) return null;
  const parts = [e.tokens && t('spend.tokens', { from: shortTokens(e.tokens[0]), to: shortTokens(e.tokens[1]) }), e.ms && t('spend.length', { from: shortLength(e.ms[0]), to: shortLength(e.ms[1]) })].filter(Boolean);
  return <div class="composer-estimate faint" data-turn-estimate title={t('spend.fromTurns', { n: e.n })}>{t('spend.turnUsually', { what: parts.join(' · '), n: e.n })}</div>;
}

export function Composer({ placeholder, anchor, tools, context, onSent, area: given, tour, list }: ComposerProps) {
  const [text, setText] = useState('');
  const own = useRef<HTMLTextAreaElement>(null);
  const area = given ?? own;
  const files = useRef<HTMLInputElement>(null);
  // the words were spoken: the list notes it
  const spoke = useRef(false);
  const busy = running.value, available = aiRoute.value !== null;
  useEffect(() => { const el = area.current; if (el) { el.style.height = 'auto'; el.style.height = `${Math.min(180, el.scrollHeight)}px`; } }, [text]);
  // words prepared for the user (a project made from sources: the analysis; a direction to complete)
  const prepared = draft.value;
  useEffect(() => { if (prepared) { setText(prepared); draft.value = ''; requestAnimationFrame(() => { const el = area.current; if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }); } }, [prepared]);
  // the / menu: the tools and workflows of the vocabulary (the editor's and the project's plugins)
  const reg = S.registry.value;
  const commands = useMemo(() => listCommands(reg), [reg]);
  const [form, setForm] = useState<{ name: string; values: Record<string, unknown> }>({ name: '', values: {} });
  const commandMenu = useCommandMenu(area, text, setText, commands, (c) => setForm({ name: c.name, values: {} })), menu = commandMenu.open;
  // the @ menu: the project's assets, tagged in the words
  const assets = S.doc.value;
  const mentionList = useMemo(() => assetMentions(assets), [assets]);
  const mention = useMentionMenu(area, text, setText, mentionList);
  // the library's plugins, fresh for its pickers whenever the menu opens
  useEffect(() => { if (menu) refreshLibrary(); }, [menu]);
  // every command the words name; one alone at the start keeps its form (a tool runs from it at once)
  const named = menu ? [] : commandsIn(text, commands);
  const parsed = named.length === 1 ? parseCommand(text, commands) : null;
  const cmd = parsed?.cmd ?? null;
  const values = cmd && form.name === cmd.name ? form.values : {};
  const fields = cmd?.kind === 'tool' ? fieldsOf(cmd.input, S.doc.value, S.compId.value, reg, S.selection.value) : [];
  const input = inputOf(fields, values);
  const direct = cmd?.kind === 'tool' && !parsed!.rest && ready(fields, input);
  const run = () => { if (!cmd || !direct || busy) return; setText(''); commandUsed(cmd.name); runCommand(cmd, input); onSent?.(); };
  const submit = () => {
    const v = text.trim();
    if (!v && !pending.peek().length) return;
    // a command is not queued: it waits for the end of the turn, in the box
    if (busy && named.length) return;
    if (direct) { run(); return; }
    if (cmd?.kind === 'tool' && !parsed!.rest) { toast(t('assistant.fillRequired')); return; }
    if (/^\/[\w.-]+$/.test(v) && !named.length) { toast(t('assistant.noCommand')); return; }
    // with no assistant, a plain command the rules read still goes (plan R12)
    if (!available && !(named.length === 0 && plainCommand(v, S.doc.peek(), S.compId.peek(), S.selection.peek()))) return;
    setText('');
    // a command typed whole and sent counts as used, as one picked from the menu
    for (const c of named) commandUsed(c.name);
    // "Other request…" on a layer (plan R6): the message is about that layer alone
    const about = askingAbout.peek();
    askingAbout.value = null;
    send(expandMentions(v, describeAsset(S.doc.peek())), { commands: named.map((c) => (c === cmd ? { cmd: c, input } : { cmd: c })), anchor: about ? { ...anchor?.(), layers: about.layers } : anchor?.() });
    onSent?.();
  };
  const isCommand = (name: string) => commands.some((c) => c.name === name);
  const isTag = (token: string) => !!describeAsset(assets)(token);
  const keyDown = (e: KeyboardEvent) => {
    if (commandMenu.keyDown(e) || mention.keyDown(e)) return;
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); }
  };
  return (
    <div class="composer-wrap">
      {commandMenu.view}
      {mention.view}
      <QueueList />
      <div class="composer" data-tour={tour}>
        {cmd && <CommandCard cmd={cmd} fields={fields} values={values} busy={busy} canRun={direct} onRun={run}
          onChange={(k, v) => setForm({ name: cmd.name, values: { ...values, [k]: v } })} />}
        {(pending.value.length > 0 || attaching.value > 0) && (
          <div class="pending-files">
            {pending.value.map((a) => <FileChip key={a.path} a={a} onRemove={() => removePending(a.path)} />)}
            {attaching.value > 0 && <span class="file-chip"><Icon name="spinner" /><span class="file-name">{t('assistant.uploading')}</span></span>}
          </div>
        )}
        {askingAbout.value && (
          <div class="asking-about" data-asking-about>
            <span>{t('askLayer.about', { names: askingAbout.value.names.join(', ') })}</span>
            <button class="icon-btn xs" title={t('askLayer.aboutAll')} aria-label={t('askLayer.aboutAll')} onClick={() => { askingAbout.value = null; }}><Icon name="x" size={12} /></button>
          </div>
        )}
        <MarkedField area={area} text={text} isCommand={isCommand} isTag={isTag}>
          <textarea ref={area} rows={1} value={text}
            onPaste={(e) => { const imgs = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/')); if (imgs.length) { e.preventDefault(); join(imgs); } }}
            placeholder={available ? placeholder : t('assistant.unavailableSlash')}
            aria-autocomplete="list"
            onInput={(e) => { setText((e.target as HTMLTextAreaElement).value); commandMenu.sync(); mention.sync(); }}
            onClick={() => { commandMenu.sync(); mention.sync(); }}
            onKeyDown={keyDown} />
        </MarkedField>
        {text.trim() && !text.trimStart().startsWith('/') && <TurnEstimate />}
        <div class="bar">
          <button class="icon-btn sm" title={t('assistant.attachImagesSoundsOr')} disabled={!available} onClick={() => files.current?.click()}><Icon name="attach" /></button>
          <input ref={files} type="file" multiple hidden accept={ATTACHABLE} onChange={(e) => { join((e.target as HTMLInputElement).files); (e.target as HTMLInputElement).value = ''; }} />
          <MicButton onText={(add) => { spoke.current = true; writeInto(area.current, setText, add); }} />
          {tools}
          <div class="grow">{context}</div>
          {list && <button class="icon-btn sm add-retouch" title={t('studio.addToList')} disabled={!available} onClick={() => { if (list.onAdd(text, spoke.current)) { setText(''); spoke.current = false; } }}><Icon name="plus" /></button>}
          {list && list.count > 0 && <button class="btn sm primary send-all" title={t('studio.sendAllHint')} onClick={() => { if (text.trim() && list.onAdd(text, spoke.current)) { setText(''); spoke.current = false; } list.onSendAll(); }}><Icon name="send" />{t('studio.sendAll', { n: list.count + (text.trim() ? 1 : 0) })}</button>}
          {busy && <button class="send stop" title={t('assistant.stop')} onClick={stop}><Icon name="stop" /></button>}
          <button class="send" title={t('assistant.sendEnter')} disabled={(!text.trim() && !pending.value.length) || attaching.value > 0 || (!available && !direct) || (busy && named.length > 0)} onClick={submit}><Icon name="send" /></button>
        </div>
      </div>
    </div>
  );
}
