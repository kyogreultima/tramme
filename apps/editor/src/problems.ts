// The problems of the film, at hand while editing (plan R2): the quality checks of packages/core (text too small,
// past the safe zone, hard to read, too brief, hidden, overlapping…) read again in the background once the editing
// stops, never while the film plays or a hand is on the picture, and said in the person's words. "Ignore here" is kept
// with the project (meta.ignoredProblems), so the same problem stays quiet for whoever opens it.

import { effect, signal } from '@preact/signals';
import type { Op, QualityIssue, ToolContext, TrammeDoc } from '@tramme/core';
import type { ExportPoint } from './export-checks.ts';
import { t } from './i18n/index.ts';
import { S } from './state.ts';

export interface Problem {
  /** what it is, the same from one reading to the next while the problem stays: its check, its layers, its kind of words */
  key: string;
  check: string;
  /** for the person */
  text: string;
  /** when (s) */
  t?: number;
  layers?: string[];
  /** worse first within a check */
  rank: number;
}

/** what the project keeps quiet */
const IGNORED = 'ignoredProblems';

export const problemKey = (i: Pick<QualityIssue, 'check' | 'layers' | 'say' | 'message'>) => `${i.check}|${[...(i.layers ?? [])].sort().join(',')}|${i.say?.text ?? i.message}`;

export const ignoredOf = (doc: TrammeDoc): string[] => { const v = doc.meta[IGNORED]; return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []; };

/** the problem kept quiet in this project (one step of undo) */
export function ignoreOps(doc: TrammeDoc, key: string): Op[] {
  const had = doc.meta[IGNORED] !== undefined, list = ignoredOf(doc);
  return list.includes(key) ? [] : [{ op: had ? 'replace' : 'add', path: `/meta/${IGNORED}`, value: [...list, key] }];
}

/** every problem of the project shown again */
export const showAllOps = (doc: TrammeDoc): Op[] => (doc.meta[IGNORED] === undefined ? [] : [{ op: 'remove', path: `/meta/${IGNORED}` }]);

/** the issues worth a person's eye (the warnings), in their words, the ones kept quiet left out, the worst first by moment */
export function problemsOf(issues: QualityIssue[], ignored: string[] = []): Problem[] {
  const quiet = new Set(ignored), seen = new Set<string>(), out: Problem[] = [];
  for (const i of issues) {
    if (i.severity !== 'warning') continue;
    const key = problemKey(i);
    if (quiet.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push({ key, check: i.check, text: i.say ? t(i.say.text, i.say.params) : i.message, rank: i.rank ?? 0, ...(i.t !== undefined ? { t: i.t } : {}), ...(i.layers?.length ? { layers: i.layers } : {}) });
  }
  return out.sort((a, b) => (a.t ?? 0) - (b.t ?? 0) || b.rank - a.rank);
}

/** an export's own point as a problem of the list (no check reads it again, so no fix) */
const asProblem = (p: ExportPoint): Problem => ({ key: `export|${[...(p.layers ?? [])].sort().join(',')}|${p.text}`, check: 'export', text: p.text, rank: 0, ...(p.t !== undefined ? { t: p.t } : {}), ...(p.layers?.length ? { layers: p.layers } : {}) });

/** the problems and the export's own points in one list, each once, the ignored ones left out */
export function exportList(found: Problem[], points: ExportPoint[], ignored: string[]): Problem[] {
  const said = new Set(found.map((p) => p.text)), quiet = new Set(ignored);
  return [...found, ...points.filter((p) => !said.has(p.text)).map(asProblem).filter((p) => !quiet.has(p.key))];
}

/** the problems of the composition shown, for the document as it stands; null before the first reading */
export const problems = signal<Problem[] | null>(null);
/** the layers they name: the layer list's "with a problem" filter */
export const problemLayers = signal<Set<string>>(new Set());

/** how long the editing has to rest before the film is read again (ms) */
export const REST = 1200;

let started = false, held = 0;

/**
 * Reads the problems again after each change, once the editing has rested: not while the film plays nor while
 * a button is held on the picture or the timeline, and in the browser's idle time. `read` is the checks (by default
 * those of the project's sandbox when it has one, with the analyses the preview has loaded).
 */
export function startProblems(read?: (doc: TrammeDoc, compId: string) => Promise<QualityIssue[]>) {
  if (started) return;
  started = true;
  addEventListener('pointerdown', () => { held++; }, true);
  const up = () => { held = Math.max(0, held - 1); };
  addEventListener('pointerup', up, true);
  addEventListener('pointercancel', up, true);
  const checks = read ?? (async (doc, compId) => {
    const [{ qualityChecksOf }, { assetData }, { emptyLayers }] = await Promise.all([import('./isolated-checks.ts'), import('./preview.ts'), import('./export-checks.ts')]);
    const ctx = { doc, registry: S.registry.peek(), compId, time: 0, selection: [] } as unknown as ToolContext;
    const found = await qualityChecksOf(ctx, compId, assetData);
    // a layer with nothing to show (D13) is a problem too, said the same way
    const empty = emptyLayers(doc, S.registry.peek(), compId).map((p): QualityIssue => ({ check: 'empty-layer', severity: 'warning', message: p.text, ...(p.t !== undefined ? { t: p.t } : {}), ...(p.layers ? { layers: p.layers } : {}) }));
    return [...found, ...empty];
  });
  let timer: ReturnType<typeof setTimeout> | undefined, run = 0;
  effect(() => {
    const doc = S.doc.value, compId = S.compId.value;
    void S.version.value;
    if (!doc || !compId || !doc.compositions[compId]) return;
    const mine = ++run;
    clearTimeout(timer);
    const attempt = () => {
      if (mine !== run) return;
      // the film plays or a hand is on it: later
      if (S.playing.peek() || held > 0) { timer = setTimeout(attempt, REST); return; }
      const go = async () => {
        if (mine !== run) return;
        try {
          const issues = await checks(doc, compId);
          if (mine !== run) return;
          const list = problemsOf(issues, ignoredOf(S.doc.peek()));
          problems.value = list;
          problemLayers.value = new Set(list.flatMap((p) => p.layers ?? []));
        } catch { if (mine === run) { problems.value = []; problemLayers.value = new Set(); } }
      };
      const idle = (globalThis as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
      if (idle) idle(() => void go(), { timeout: 2000 }); else void go();
    };
    timer = setTimeout(attempt, REST);
  });
}

/** for the tests: the module as it was before startProblems */
export function resetProblems() { started = false; held = 0; problems.value = null; problemLayers.value = new Set(); }
