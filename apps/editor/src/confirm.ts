// A question the user answers before something happens (a generation that
// costs money, a transcription the assistant needs): asked in the conversation while the assistant works, in a
// dialog otherwise; the caller waits for the answer. When the assistant works
// on its own (its changes applied without the user), nothing is asked: each
// paid generation counts against the allowance of its turn (Sound settings),
// so a turn left alone never stops on a question.

import { signal } from '@preact/signals';
import type { Reading } from '@tramme/core';
import type { MoodboardDirection, MoodboardReference } from './moodboard.ts';
import { prefs } from './settings.ts';
import { estimate, journal, note, shortLength, spent, type SpendKind } from './spend.ts';
import { ToolError } from '@tramme/core';
import { t } from './i18n/index.ts';

export interface Question {
  title: string;
  text: string;
  yes: string;
  resolve: (yes: boolean) => void;
  /** asked during a turn of the assistant: shown in the conversation */
  inChat: boolean;
  /** a choice among pictures (the takes of a generation): each one picked by its index, none by the cancel */
  choices?: { url: string; label: string }[];
  choose?: (index: number) => void;
  /** the reading of a reference, shown as an outline the user corrects: a still per scene, the user's assets for the slots */
  outline?: { reading: Reading; stills: string[]; assets: { id: string; name: string }[] };
  /** the outline as the user leaves it, accepted */
  keep?: (reading: Reading) => void;
  /** moodboard directions presented to the user before building */
  moodboard?: { directions: MoodboardDirection[]; sourceReferences?: MoodboardReference[] };
  /** the validated moodboard direction (or null to explore others) plus optional user notes */
  pickMoodboard?: (result: { chosen: string | null; notes: string }) => void;
}

/** the question shown, if any */
export const question = signal<Question | null>(null);
/** conversations on screen that show the questions of a turn (otherwise the dialog does) */
export const chatShown = signal(0);

/** the turn of the assistant running, if any; auto when its changes apply without the user */
let turn: { auto: boolean; paid: number } | null = null;

export function turnBegins(auto: boolean) { turn = { auto, paid: 0 }; }
/** the turn is over: a question still open is answered no */
export function turnEnds() {
  turn = null;
  if (question.peek()?.inChat) answer(false);
}

/** the assistant works on its own this turn: nobody is there to answer */
export const alone = () => !!turn?.auto;

/** asks; a question still open is answered no */
export function confirmWith(title: string, text: string, yes: string): Promise<boolean> {
  return new Promise((resolve) => {
    question.peek()?.resolve(false);
    question.value = { title, text, yes, resolve, inChat: !!turn };
  });
}

/** asks the user before the assistant starts something only they decide (a transcription); a turn left alone is never asked: no */
export async function askUser(title: string, text: string, yes: string): Promise<boolean> {
  return !turn?.auto && confirmWith(title, text, yes);
}

/**
 * The user picks one picture among several (the takes of a generation):
 * its index, or null when they keep none. A turn left alone is never asked:
 * null, and the caller hands the choice to the assistant.
 */
export function chooseAmong(title: string, text: string, choices: { url: string; label: string }[]): Promise<number | null> {
  if (turn?.auto) return Promise.resolve(null);
  return new Promise((resolve) => {
    question.peek()?.resolve(false);
    question.value = {
      title, text, yes: '', choices, inChat: !!turn,
      resolve: () => resolve(null),
      choose: (i) => { question.value = null; resolve(i); },
    };
  });
}

/**
 * The reading of a reference shown as an outline: the reading as the user
 * corrects and accepts it, or null when they decline. A turn left alone is
 * never asked: the reading as it is.
 */
export function askReading(reading: Reading, stills: string[], assets: { id: string; name: string }[]): Promise<Reading | null> {
  if (turn?.auto) return Promise.resolve(reading);
  return new Promise((resolve) => {
    question.peek()?.resolve(false);
    question.value = {
      title: '', text: '', yes: '', inChat: !!turn, outline: { reading, stills, assets },
      resolve: () => resolve(null),
      keep: (r) => { question.value = null; resolve(r); },
    };
  });
}

/**
 * Presents 1-3 moodboard directions to the user for interactive validation
 * before building. Returns null when the assistant runs unattended (`alone()`).
 */
export function askMoodboard(directions: MoodboardDirection[], sourceReferences?: MoodboardReference[]): Promise<{ chosen: string | null; notes: string } | null> {
  if (turn?.auto) return Promise.resolve(null);
  return new Promise((resolve) => {
    question.peek()?.resolve(false);
    question.value = {
      title: '', text: '', yes: '', inChat: !!turn,
      moodboard: { directions, ...(sourceReferences?.length ? { sourceReferences } : {}) },
      resolve: () => resolve(null),
      pickMoodboard: (result) => { question.value = null; resolve(result); },
    };
  });
}

/** the picture picked in the question shown */
export function choose(index: number) {
  question.peek()?.choose?.(index);
}

export function answer(yes: boolean) {
  const q = question.peek();
  question.value = null;
  q?.resolve(yes);
}

/**
 * A generation that costs money (`count` of them: the takes of a picture):
 * allowed by the turn's allowance when the assistant works on its own, by the
 * user's yes otherwise (unless the settings say not to ask). Throws when it is
 * not, saying what to do instead.
 */
/** the project the journal notes the generations of (main.tsx gives it: the project open) */
let projectOf = (): string => '';
export function spendProject(f: () => string) { projectOf = f; }

export async function payFor(title: string, text: string, yes: string, instead: string, count = 1, kind?: SpendKind): Promise<(provider: string) => void> {
  const spend = kind ? { kind, projectId: projectOf() } : null;
  const p = prefs.peek();
  // when it is made, it is noted in the project's journal (plan R5): its kind, the provider, how long it took
  const started = Date.now();
  const made = (provider: string) => { if (spend?.projectId) note(spend.projectId, { at: Date.now(), kind: spend.kind, provider, count, ms: Date.now() - started }); };
  // the project's ceiling of paid generations (plan R5): over it nothing is made, near it the question says so
  const used = spend?.projectId ? spent(journal(spend.projectId)).paid : 0;
  if (p.capProjectPaid > 0 && used + count > p.capProjectPaid) throw new ToolError('paid-cap', `this project's ceiling of ${p.capProjectPaid} paid generations is reached (${used} made; Assistant settings): ${instead}, or ask the user to raise it`, { max: p.capProjectPaid, used });
  if (turn?.auto) {
    if (turn.paid + count > p.paidPerTurn) throw new Error(`the allowance of ${p.paidPerTurn} paid generations for this turn is used up (Sound settings): ${instead}, and tell the user what is left to make`);
    turn.paid += count;
    return made;
  }
  // what one usually takes in this project, from its past ones
  const e = spend?.projectId ? estimate(journal(spend.projectId), spend.kind) : null;
  const usually = e?.ms ? `\n\n${t('spend.usually', { from: shortLength(e.ms[0]), to: shortLength(e.ms[1]), n: e.n })}` : '';
  const near = p.capProjectPaid > 0 && used + count >= p.capProjectPaid * 0.8 ? `\n\n${t('spend.paidNear', { used: used + count, cap: p.capProjectPaid })}` : '';
  if ((p.confirmPaid || near) && !await confirmWith(title, text + usually + near, yes)) throw new Error(`the user declined (it costs money): ask before trying again, or ${instead}`);
  return made;
}
