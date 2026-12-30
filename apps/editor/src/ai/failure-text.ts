// When a turn of the assistant fails (plan R7): three sentences, what happened, what is kept, what to do, then the
// provider's own words. The kind is read from the message (a provider's, in any of its languages) or, for the
// editor's own stops, from the message it registered with `said`.

import { t } from '../i18n/index.ts';

export type FailureKind = 'key' | 'quota' | 'network' | 'down' | 'cut' | 'tool' | 'changed' | 'closed' | 'other';

/** the editor's own stops, by their message */
const own = new Map<string, { kind: FailureKind; values?: Record<string, string> }>();
/** a stop of the editor, kept with its kind so its message is told as it should be */
export function said(kind: FailureKind, message: string, values?: Record<string, string>): string {
  own.set(message, { kind, values });
  return message;
}

const KEY = /unauthori[sz]ed|forbidden|invalid.{0,20}(key|token|x-api)|api.?key|authenticat|permission denied|\b40[13]\b|clé (refusée|invalide|absente)/i;
const QUOTA = /quota|insufficient|billing|credit|usage limit|limit reached|hit your ([\w-]+ )?limit|exceeded your|subscription|upgrade|\b402\b|crédit|forfait/i;
const NETWORK = /network|failed to fetch|fetch failed|load failed|ECONN|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|socket|does not answer|ne répond pas|offline|hors ligne|connexion/i;
const DOWN = /\b(5\d\d|429)\b|overload|unavailable|busy|rate.?limit|too many requests|temporar|indisponible|surcharg/i;
const CUT = /cut off|length limit|coupée|stream|interrupted|interromp|incomplete/i;

export function failureKind(message: string): FailureKind {
  const mine = own.get(message);
  if (mine) return mine.kind;
  // a quota before a refused key: "insufficient credit" comes with a 401 or a 403 at some providers
  if (QUOTA.test(message)) return 'quota';
  if (KEY.test(message)) return 'key';
  if (NETWORK.test(message) || (typeof navigator !== 'undefined' && navigator.onLine === false)) return 'network';
  if (DOWN.test(message)) return 'down';
  if (CUT.test(message)) return 'cut';
  return 'other';
}

/** what is still there when it failed */
export interface Kept { proposal: boolean; queued: number }

/** the three sentences, then the message as it came */
export function failureText(message: string, kept: Kept): string {
  const kind = failureKind(message), values = own.get(message)?.values ?? {};
  const what = {
    key: t('failure.key'), quota: t('failure.quota'), network: t('failure.network'), down: t('failure.down'), cut: t('failure.cut'),
    tool: t('failure.tool', values), changed: t('failure.changed'), closed: t('failure.closed'), other: t('failure.other'),
  }[kind];
  const still = kind === 'closed' ? t('failure.keptMessage')
    : kept.proposal ? t('failure.keptProposal')
    : kept.queued ? t('failure.keptQueue', { n: kept.queued })
    : t('failure.keptFilm');
  const todo = {
    key: t('failure.doKey'), quota: t('failure.doQuota'), network: t('failure.doNetwork'), down: t('failure.doDown'), cut: t('failure.doCut'),
    tool: t('failure.doTool', values), changed: t('failure.doChanged'), closed: t('failure.doClosed'), other: t('failure.doOther'),
  }[kind];
  const detail = own.has(message) ? '' : `\n\n${t('failure.detail', { error: message })}`;
  return `${what} ${still} ${todo}${detail}`;
}

/** what the button under a failure does: send the message again, ask to go on, or nothing */
export function failureAction(kind: FailureKind): 'again' | 'goOn' | 'resume' | null {
  if (kind === 'cut') return 'goOn';
  if (kind === 'closed') return 'resume';
  if (kind === 'tool' || kind === 'changed') return null;
  return 'again';
}

// ── a turn cut by the page closing: the next opening offers it again ──
const TURN = 'tramme.turn';
interface Running { project: string; chat: string; text: string; at: number }
/** a turn begins: what to offer again if the page closes before it ends (refreshed while it runs) */
export function turnRunning(project: string, chat: string, text: string): () => void {
  const write = () => { try { localStorage.setItem(TURN, JSON.stringify({ project, chat, text, at: Date.now() } satisfies Running)); } catch { /* private mode */ } };
  write();
  const timer = setInterval(write, 5000);
  return () => { clearInterval(timer); try { localStorage.removeItem(TURN); } catch { /* private mode */ } };
}
/** the turn of this conversation cut by the page closing, if any: read once (another tab's running turn, refreshed in the last 15 s, is not one) */
export function cutByClosing(project: string, chat: string): string | null {
  try {
    const r = JSON.parse(localStorage.getItem(TURN) ?? 'null') as Running | null;
    if (!r || r.project !== project || r.chat !== chat || Date.now() - r.at < 15_000) return null;
    localStorage.removeItem(TURN);
    return r.text;
  } catch { return null; }
}
