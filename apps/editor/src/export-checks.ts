// What to look at before an export (plan D13), read when the export panel opens:
// the quality checks that matter for a delivery (text past the safe zone or under
// a platform's buttons, text hard to read), a layer with nothing to show, a film
// that ends on a frozen picture, a file the project names that is not there, a
// sound too loud, a silence. Said in one line, "2 points to look at", with each
// point and its moment; the export is never held back by them.

import { isRuns, plainText } from '@tramme/core';
import type { QualityIssue, Registry, ToolContext, TrammeDoc } from '@tramme/core';
import { t } from './i18n/index.ts';

export interface ExportPoint {
  /** what is wrong, for the person */
  text: string;
  /** when, seconds */
  t?: number;
  layers?: string[];
}

/** the picture checks a delivery needs; the others (pacing, motion) are for the work, not the export */
const PICTURE_CHECKS = new Set(['safe-zone', 'text-contrast', 'text-size']);
/** the sound's: too loud, a silence nobody planned */
const SOUND_SAYS = /peak|clips|LUFS|Silence/;

/** the file properties that are what a layer shows */
const MEDIA_PROP = /^(image|video|audio|sound|picture|clip|src|file|media)$/;

const said = (i: QualityIssue) => (i.say ? t(i.say.text, i.say.params) : i.message);

/** the layers with nothing to show: a picture, a film or a sound with no file chosen, a text with no words */
export function emptyLayers(doc: TrammeDoc, registry: Registry, compId: string): ExportPoint[] {
  const c = doc.compositions[compId], out: ExportPoint[] = [];
  for (const id of Object.keys(c.layers)) {
    const l = c.layers[id];
    if (l.visible === false || !registry.hasNode(l.type)) continue;
    const props = registry.node(l.type).props ?? {}, values = (l.props ?? {}) as Record<string, unknown>;
    type Prop = { type?: string; default?: unknown };
    const value = (k: string) => values[k] ?? (props[k] as Prop).default;
    // the layer's file, when it is what it shows (a picture, a film, a sound; not a font): none chosen, nothing to show
    const file = Object.keys(props).find((k) => (props[k] as Prop).type === 'asset' && MEDIA_PROP.test(k));
    const fileless = file !== undefined && value(file) == null;
    const wordless = ['text', 'string'].includes((props.text as Prop | undefined)?.type ?? '') && (typeof value('text') === 'string' || isRuns(value('text'))) && !plainText(value('text')).trim();
    if (fileless || wordless) out.push({ text: t('export.points.empty', { name: l.name || id }), t: l.in ?? 0, layers: [id] });
  }
  return out;
}

/** the issues of the checks, kept to those an export cares about; a still stretch that reaches the end is a frozen end */
export function pointsOf(issues: QualityIssue[], duration: number): ExportPoint[] {
  const out: ExportPoint[] = [];
  for (const i of issues) {
    if (i.check === 'stillness') {
      const to = Number(i.say?.params?.to), from = Number(i.say?.params?.from);
      if (Number.isFinite(to) && to >= duration - 0.05 && duration - from >= 1) out.push({ text: t('export.points.frozenEnd', { from: from.toFixed(2) }), t: from });
      continue;
    }
    if (i.severity !== 'warning') continue;
    if (PICTURE_CHECKS.has(i.check) || (i.check === 'sound' && SOUND_SAYS.test(i.say?.text ?? i.message))) out.push({ text: said(i), ...(i.t !== undefined ? { t: i.t } : {}), ...(i.layers ? { layers: i.layers } : {}) });
  }
  return out;
}

/** the files of the composition's assets that answer as missing (HEAD), by name */
export async function missingFiles(doc: TrammeDoc, url: (src: string) => string, fetcher: typeof fetch = fetch): Promise<ExportPoint[]> {
  const out: ExportPoint[] = [];
  const entries = Object.entries(doc.assets).filter(([, a]) => a.src && a.of === undefined).slice(0, 300);
  await Promise.all(entries.map(async ([, a]) => {
    const r = await fetcher(url(a.src), { method: 'HEAD', cache: 'no-store' }).catch(() => null);
    if (r && (r.status === 404 || r.status === 410)) out.push({ text: t('export.points.missing', { file: a.src.split('/').pop() || a.src }) });
  }));
  return out;
}

/**
 * Everything to look at before exporting this composition. `sound` gives the sound checks' issues
 * (the mix is made for them), `picture` the picture checks' (in the project's sandbox when it has one).
 */
export async function exportPoints(doc: TrammeDoc, registry: Registry, compId: string, a: { url: (src: string) => string; picture: () => Promise<QualityIssue[]>; sound: () => Promise<QualityIssue[]> }): Promise<ExportPoint[]> {
  const c = doc.compositions[compId];
  const [picture, sound, missing] = await Promise.all([a.picture().catch(() => []), a.sound().catch(() => []), missingFiles(doc, a.url).catch(() => [])]);
  return [...missing, ...emptyLayers(doc, registry, compId), ...pointsOf([...picture, ...sound], c.duration)];
}

/** the context the checks read, for a document of this page (its files where the project serves them) */
export function checkContext(doc: TrammeDoc, registry: Registry, compId: string, url: (src: string) => string, signal?: AbortSignal): ToolContext {
  return {
    doc, registry, compId, signal,
    assetUrl: (id: string) => { const asset = doc.assets[id]; if (!asset) throw new Error(`unknown asset: ${id}`); return url(asset.src); },
    readText: async () => { throw new Error('not read before an export'); },
    writeFile: async () => { throw new Error('nothing is written before an export'); },
  } as unknown as ToolContext;
}
