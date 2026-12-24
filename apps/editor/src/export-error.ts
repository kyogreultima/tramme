// An export that stopped, said so that one knows what to do (plan D12): which
// layer, at what moment, and which of three causes — a file the project names
// is missing, a file the browser cannot decode, or the layer's own error — with
// the way out of each (go to that moment, export without that layer). A report
// can be copied for help: the app's version, the browser, the export's choices
// and the message, with the project's own names (layers, files) left out.

import type { TrammeDoc } from '@tramme/core';
import { t } from './i18n/index.ts';
import type { FailedLayer } from './webexport.ts';

export type ExportCause = 'missing' | 'decode' | 'layer' | 'other';

export interface ExportProblem {
  cause: ExportCause;
  /** what happened and what to do, for the person */
  text: string;
  /** the layer it came from, when known: to go to it, or export without it */
  layer?: FailedLayer;
  /** the moment to go to, seconds */
  time?: number;
  /** the file the project names, when one is the cause */
  asset?: { id: string; src: string };
  /** the engine's own words */
  raw: string;
}

const MISSING = /HTTP 404|HTTP 410|not found|no such file|ENOENT|NotFoundError|unknown asset/i;
const DECODE = /decod|codec|no video track|no audio track|EncodingError|unsupported|not supported|invalid data|corrupt|has no size/i;
const ASSET = /asset "([^"]+)" \(([^)]*)\): ([^\n]*)/;

/** the layers of the document that use an asset, the first one drawn first */
function layersUsing(doc: TrammeDoc, assetId: string): FailedLayer[] {
  const out: FailedLayer[] = [];
  for (const [compId, comp] of Object.entries(doc.compositions)) {
    for (const id of comp.order) {
      const layer = comp.layers[id];
      if (layer && JSON.stringify(layer.props ?? {}).includes(`"${assetId}"`)) out.push({ id, name: layer.name ?? id, compId, t: layer.in ?? 0, reason: '', asset: assetId });
    }
  }
  return out;
}

/** what a report never holds: the project's document, its names, where it lives */
const PRIVATE = new Set(['doc', 'registry', 'picked', 'project', 'projectId', 'where', 'base', 'label', 'skip']);

const causeOf = (message: string): ExportCause => (MISSING.test(message) ? 'missing' : DECODE.test(message) ? 'decode' : 'layer');

/** what an export's failure means, from what it threw */
export function explainExportError(e: unknown, doc?: TrammeDoc): ExportProblem {
  const raw = (e as Error)?.message ?? String(e);
  const failed = (e as { layer?: FailedLayer })?.layer;
  const asset = ASSET.exec(failed?.reason ?? raw);
  const assetPart = asset ? { id: asset[1], src: asset[2] } : undefined;
  const file = assetPart ? assetPart.src.split(/[\\/]/).pop() || assetPart.id : '';
  // a layer that failed: its own words decide the cause (a file it reads may be the reason)
  if (failed) {
    const cause = causeOf(failed.reason), name = failed.name || failed.id, time = failed.t.toFixed(2);
    const text = cause === 'missing' ? t('export.problem.missingInLayer', { layer: name, time, file: file || name })
      : cause === 'decode' ? t('export.problem.decodeInLayer', { layer: name, time, file: file || name })
      : t('export.problem.layer', { layer: name, time, cause: failed.reason });
    return { cause, text, layer: cause !== 'layer' && assetPart ? { ...failed, asset: assetPart.id } : failed, time: failed.t, ...(assetPart ? { asset: assetPart } : {}), raw };
  }
  // a file the project names, refused while the export opened
  if (assetPart) {
    const cause = causeOf(asset![3]) === 'layer' ? 'other' : causeOf(asset![3]);
    const layer = doc ? layersUsing(doc, assetPart.id)[0] : undefined;
    const where = layer ? t('export.problem.usedBy', { layer: layer.name || layer.id, time: layer.t.toFixed(2) }) : '';
    const text = cause === 'missing' ? t('export.problem.missing', { file, where })
      : cause === 'decode' ? t('export.problem.decode', { file, where })
      : t('export.problem.file', { file, cause: asset![3], where });
    return { cause, text: text.trim(), ...(layer ? { layer, time: layer.t } : {}), asset: assetPart, raw };
  }
  if (DECODE.test(raw) && /video|audio|image|picture/i.test(raw)) return { cause: 'decode', text: raw, raw };
  return { cause: 'other', text: raw, raw };
}

/**
 * The report to copy for help: version, browser, the export's choices and the message. The project's
 * own names (its layers, its files) are replaced, and no part of the document goes in.
 */
export function exportReport(problem: ExportProblem, choices: Record<string, unknown>, env: { version: string; userAgent: string; language?: string }): string {
  let message = problem.raw;
  const hide = (s: string | undefined, as: string) => { if (s) message = message.split(s).join(as); };
  hide(problem.asset?.src, '<file>');
  hide(problem.asset?.id, '<asset>');
  hide(problem.layer?.name, '<layer>');
  hide(problem.layer?.id, '<layer>');
  // what the export was asked: plain values only (never the document, a file handle or a function)
  const kept = Object.fromEntries(Object.entries(choices).filter(([k]) => !PRIVATE.has(k)).filter(([, v]) => v === null || ['string', 'number', 'boolean'].includes(typeof v) || (typeof v === 'object' && !Array.isArray(v) && v !== null && Object.values(v).every((x) => x === undefined || ['string', 'number', 'boolean'].includes(typeof x)))));
  return [
    `Tramme ${env.version}`,
    `Browser: ${env.userAgent}${env.language ? ` (${env.language})` : ''}`,
    `Cause: ${problem.cause}${problem.time !== undefined ? ` at ${problem.time.toFixed(2)} s` : ''}`,
    `Choices: ${JSON.stringify(kept)}`,
    `Message: ${message}`,
  ].join('\n');
}
