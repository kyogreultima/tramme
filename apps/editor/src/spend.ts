// What the assistant and the paid generations spend (plan R5): each turn and each paid generation noted in the
// project's journal (this browser's storage, by project), by day and by provider; and, before a message or a
// generation, the range the project's own past gives (the middle half of its last ones), nothing invented when there
// is no past yet. Spending is counted in what the providers count: tokens for the assistant, generations (and the
// seconds of a clip) for the rest; the price of each is the provider's, with the user's own key or account.

import type { Usage } from '@tramme/assistant';

export type SpendKind = 'turn' | 'voice' | 'sfx' | 'music' | 'image' | 'clip';
export interface SpendEntry {
  /** when (ms since 1970) */
  at: number;
  kind: SpendKind;
  /** the model of a turn, the provider of a generation ('' when not known) */
  provider: string;
  /** the tokens of a turn */
  tokens?: number;
  /** the generations made (the takes of a picture, the seconds of a clip count as asked) */
  count?: number;
  /** how long it took (ms) */
  ms?: number;
}

/** the most entries a project's journal keeps (the oldest go) */
export const MOST = 2000;
const KEY = (projectId: string) => `tramme.spend.${projectId}`;

export const tokensOf = (u: Pick<Usage, 'input' | 'output' | 'cacheRead' | 'cacheWrite'>) => u.input + u.output + u.cacheRead + u.cacheWrite;

/** the project's journal, oldest first */
export function journal(projectId: string, store: Pick<Storage, 'getItem'> = localStorage): SpendEntry[] {
  try {
    const v = JSON.parse(store.getItem(KEY(projectId)) ?? '[]');
    return Array.isArray(v) ? v.filter((e): e is SpendEntry => !!e && typeof e.at === 'number' && typeof e.kind === 'string') : [];
  } catch { return []; }
}

/** one more entry in the project's journal */
export function note(projectId: string, e: SpendEntry, store: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
  if (!projectId) return;
  const list = [...journal(projectId, store), e].slice(-MOST);
  try { store.setItem(KEY(projectId), JSON.stringify(list)); } catch { /* full or private: not kept */ }
}

/** the value at a share of a sorted list */
const at = (sorted: number[], q: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))))];

export interface Estimate {
  /** the tokens of a turn: low and high */
  tokens?: [number, number];
  /** how long: low and high (ms) */
  ms?: [number, number];
  /** the past entries it comes from */
  n: number;
}

/** what one more of a kind is likely to take, from the project's last ones (at least two): the middle half of the last twenty */
export function estimate(list: SpendEntry[], kind: SpendKind): Estimate | null {
  const last = list.filter((e) => e.kind === kind).slice(-20);
  if (last.length < 2) return null;
  const range = (xs: number[]): [number, number] | undefined => {
    const s = xs.filter((x) => Number.isFinite(x) && x > 0).sort((a, b) => a - b);
    return s.length >= 2 ? [at(s, 0.25), at(s, 0.75)] : undefined;
  };
  const tokens = range(last.map((e) => e.tokens ?? NaN)), ms = range(last.map((e) => e.ms ?? NaN));
  if (!tokens && !ms) return null;
  return { n: last.length, ...(tokens ? { tokens } : {}), ...(ms ? { ms } : {}) };
}

/** the journal summed by day (local), provider and kind, newest day first */
export interface SpendRow { day: string; provider: string; kind: SpendKind; tokens: number; count: number; ms: number }
export function byDay(list: SpendEntry[]): SpendRow[] {
  const rows = new Map<string, SpendRow>();
  for (const e of list) {
    const d = new Date(e.at), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const k = `${day}|${e.provider}|${e.kind}`, r = rows.get(k) ?? { day, provider: e.provider, kind: e.kind, tokens: 0, count: 0, ms: 0 };
    r.tokens += e.tokens ?? 0; r.count += e.count ?? (e.kind === 'turn' ? 1 : 0); r.ms += e.ms ?? 0;
    rows.set(k, r);
  }
  return [...rows.values()].sort((a, b) => (a.day === b.day ? a.provider.localeCompare(b.provider) || a.kind.localeCompare(b.kind) : a.day < b.day ? 1 : -1));
}

/** what the project has spent so far: its tokens, and its paid generations */
export function spent(list: SpendEntry[]): { tokens: number; paid: number } {
  return list.reduce((a, e) => ({ tokens: a.tokens + (e.tokens ?? 0), paid: a.paid + (e.kind === 'turn' ? 0 : e.count ?? 1) }), { tokens: 0, paid: 0 });
}

/** a short amount of tokens: 850, 12 k, 1.4 M */
export const shortTokens = (n: number) => (n < 1000 ? String(Math.round(n)) : n < 1e6 ? `${Math.round(n / 1000)} k` : `${(n / 1e6).toFixed(1)} M`);
/** a short length: 40 s, 2 min */
export const shortLength = (ms: number) => (ms < 60_000 ? `${Math.max(1, Math.round(ms / 1000))} s` : `${Math.round(ms / 60_000)} min`);

/** the ceilings the turn has reached: a warning at 80 %, the stop at 100 % (0 in the settings: no ceiling) */
export function ceilings(tokens: number, before: number, p: { capTurnTokens: number; capProjectTokens: number }): { key: string; level: 'near' | 'over'; used: number; cap: number }[] {
  const out: { key: string; level: 'near' | 'over'; used: number; cap: number }[] = [];
  const check = (key: string, used: number, cap: number) => { if (cap > 0 && used >= cap * 0.8) out.push({ key, level: used >= cap ? 'over' : 'near', used, cap }); };
  check('turn', tokens, p.capTurnTokens);
  check('project', before + tokens, p.capProjectTokens);
  return out;
}
