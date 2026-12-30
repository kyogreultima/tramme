// The person's taste (plan R9): what they keep and what they refuse of the assistant's proposals (typefaces,
// colours, entrances and transitions, the pace of the motions) and the words they never want written, for them and
// for each project. Kept on this device only (localStorage), read and changed in the settings, erased in one press,
// and given to the assistant in a few lines.

import { signal } from '@preact/signals';
import type { Op, TrammeDoc } from '@tramme/core';

export type TasteKind = 'font' | 'colour' | 'motion' | 'pace' | 'word';
export interface TasteEntry { kind: TasteKind; value: string; kept: number; refused: number; at: string }
/** everything kept: the person's taste, and each project's own */
export interface Taste { person: TasteEntry[]; projects: Record<string, TasteEntry[]> }

const KEY = 'tramme.taste';
const MOST = 60;
const read = (): Taste => {
  try { const t = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Taste | null; if (t && Array.isArray(t.person)) return { person: t.person, projects: t.projects ?? {} }; } catch { /* unreadable: begin again */ }
  return { person: [], projects: {} };
};
/** the taste as kept, for the settings to show */
export const taste = signal<Taste>(typeof localStorage === 'undefined' ? { person: [], projects: {} } : read());
const write = (next: Taste) => {
  taste.value = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode: kept for this page */ }
};

/** what a proposal brings of taste: its typefaces, its colours, its motions, how fast they go */
export function tasteOf(ops: Op[], doc: TrammeDoc): { kind: TasteKind; value: string }[] {
  const out = new Map<string, { kind: TasteKind; value: string }>();
  const add = (kind: TasteKind, value: string) => { if (value) out.set(`${kind}|${value}`, { kind, value }); };
  const walk = (v: unknown, key = '') => {
    if (typeof v === 'string') {
      if ((key === 'font' || key === 'fontFamily' || key === 'family') && v) add('font', doc.assets[v]?.family ?? (doc.assets[v] as { name?: string } | undefined)?.name ?? v);
      if (/^(color|fill|stroke|background|ink|tint)$/i.test(key) && /^#[0-9a-f]{3,8}$/i.test(v)) add('colour', v.toLowerCase());
      return;
    }
    if (Array.isArray(v)) { v.forEach((x) => walk(x, key)); return; }
    if (!v || typeof v !== 'object') return;
    const o = v as Record<string, unknown>;
    if (o.type === 'motion' && typeof o.kind === 'string') {
      add('motion', `${o.role ?? 'in'}:${o.kind}`);
      if (typeof o.duration === 'number') add('pace', o.duration < 0.35 ? 'quick' : o.duration > 0.9 ? 'slow' : 'measured');
    }
    if (typeof o.transition === 'string') add('motion', `transition:${o.transition}`);
    for (const [k, x] of Object.entries(o)) walk(x, k);
  };
  for (const op of ops) if ('value' in op) walk((op as { value: unknown }).value, op.path.split('/').at(-1) ?? '');
  return [...out.values()];
}

function counted(list: TasteEntry[], found: { kind: TasteKind; value: string }[], kept: boolean, at: string): TasteEntry[] {
  const next = list.map((e) => ({ ...e }));
  for (const f of found) {
    const e = next.find((x) => x.kind === f.kind && x.value === f.value);
    if (e) { e[kept ? 'kept' : 'refused']++; e.at = at; }
    else next.push({ ...f, kept: kept ? 1 : 0, refused: kept ? 0 : 1, at });
  }
  // the words kept first; then the most recent
  return next.sort((a, b) => Number(b.kind === 'word') - Number(a.kind === 'word') || b.at.localeCompare(a.at)).slice(0, MOST);
}

/** a proposal kept or refused: what it brought counts for the person and for the project */
export function learn(project: string, ops: Op[], doc: TrammeDoc, kept: boolean, at = new Date().toISOString()) {
  const found = tasteOf(ops, doc);
  if (!found.length) return;
  const t = read();
  write({ person: counted(t.person, found, kept, at), projects: { ...t.projects, [project]: counted(t.projects[project] ?? [], found, kept, at) } });
}

/** a word the assistant never writes, for the person or for a project */
export function forbidWord(word: string, project?: string) {
  const w = word.trim();
  if (!w) return;
  const t = read(), at = new Date().toISOString();
  const entry: TasteEntry = { kind: 'word', value: w, kept: 0, refused: 1, at };
  const put = (list: TasteEntry[]) => [entry, ...list.filter((e) => !(e.kind === 'word' && e.value.toLowerCase() === w.toLowerCase()))].slice(0, MOST);
  write(project ? { ...t, projects: { ...t.projects, [project]: put(t.projects[project] ?? []) } } : { ...t, person: put(t.person) });
}

/** one entry forgotten, for the person (no project) or for a project */
export function forget(kind: TasteKind, value: string, project?: string) {
  const t = read(), keep = (list: TasteEntry[]) => list.filter((e) => !(e.kind === kind && e.value === value));
  write(project ? { ...t, projects: { ...t.projects, [project]: keep(t.projects[project] ?? []) } } : { ...t, person: keep(t.person) });
}

/** everything erased: the person's taste and every project's, or one project's */
export function eraseTaste(project?: string) {
  const t = read();
  if (project) { const { [project]: _gone, ...rest } = t.projects; write({ ...t, projects: rest }); }
  else write({ person: [], projects: {} });
}

const NAMES: Record<Exclude<TasteKind, 'word'>, string> = { font: 'typefaces', colour: 'colours', motion: 'motions', pace: 'pace' };
/** what leans one way: kept twice or more and more often than refused, or refused more often than kept */
function leaning(list: TasteEntry[]) {
  const kept = list.filter((e) => e.kind !== 'word' && e.kept >= 2 && e.kept > e.refused);
  const refused = list.filter((e) => e.kind !== 'word' && e.refused >= 1 && e.refused > e.kept);
  const by = (l: TasteEntry[]) => (Object.keys(NAMES) as (keyof typeof NAMES)[]).map((k) => [k, l.filter((e) => e.kind === k).sort((a, b) => b.kept + b.refused - a.kept - a.refused).slice(0, 4).map((e) => e.value)] as const).filter(([, v]) => v.length);
  return { kept: by(kept), refused: by(refused), words: list.filter((e) => e.kind === 'word').map((e) => e.value) };
}

/** the taste for the assistant, in a few lines (nothing when nothing leans yet) */
export function tasteNotes(project: string, t: Taste = read()): string[] {
  const lines: string[] = [];
  const say = (who: string, list: TasteEntry[]) => {
    const l = leaning(list);
    if (l.kept.length) lines.push(`${who} usually keeps: ${l.kept.map(([k, v]) => `${NAMES[k]} ${v.join(', ')}`).join('; ')}.`);
    if (l.refused.length) lines.push(`${who} has refused: ${l.refused.map(([k, v]) => `${NAMES[k]} ${v.join(', ')}`).join('; ')}: avoid them unless asked.`);
    if (l.words.length) lines.push(`${who === 'The user' ? 'Never write' : 'In this project, never write'}: ${l.words.map((w) => `"${w}"`).join(', ')}.`);
  };
  say('The user', t.person);
  say('In this project, the user', t.projects[project] ?? []);
  return lines.length ? ['Taste (kept on this device from what the user kept and refused; a guide, not a rule over what they ask):', ...lines] : [];
}
