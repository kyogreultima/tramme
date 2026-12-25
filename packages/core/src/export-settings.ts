// The settings an export carries from one place to another (plan D20): the
// editor's panel asks the online render for a film with them, the Worker keeps
// them with the job, the renderer hands them to the command line as its
// flags. One reading of them, here, so the three agree on what is taken and
// what is not.

import { exportSizeOf, isExportLevel, type ExportLevel } from './export-levels.ts';

/** what the online render (the command line in its container) makes */
export const CLOUD_FORMATS = ['mp4', 'webm', 'mov', 'gif', 'png'] as const;
export type CloudFormat = typeof CLOUD_FORMATS[number];

/** a film asked of the online render: its kind, quality, size, rate, part, and its background left out */
export interface CloudSettings {
  format?: CloudFormat;
  level?: ExportLevel;
  /** 720p, 4k, 50%… (exportSizeOf) */
  size?: string;
  fps?: number;
  /** the part rendered, in seconds of the composition */
  from?: number;
  to?: number;
  /** the composition's background left out (a WebM, a MOV, a GIF, PNG pictures keep the transparency) */
  transparent?: boolean;
}

const isFormat = (v: unknown): v is CloudFormat => typeof v === 'string' && (CLOUD_FORMATS as readonly string[]).includes(v);
/** a size exportSizeOf reads (checked on a 1920 × 1080 composition) */
const isSize = (v: unknown): v is string => typeof v === 'string' && v.length <= 12 && !!exportSizeOf(1920, 1080, v);
const time = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 86_400 ? v : undefined);

/** the formats whose files keep a transparent background */
export const keepsTransparency = (format: CloudFormat = 'mp4') => format === 'webm' || format === 'mov' || format === 'gif' || format === 'png';

/** settings read from a request, an argument or a query: what is valid kept, what is not left out */
export function readCloudSettings(v: unknown): CloudSettings {
  if (!v || typeof v !== 'object') return {};
  const o = v as Record<string, unknown>, s: CloudSettings = {};
  if (isFormat(o.format)) s.format = o.format;
  if (isExportLevel(o.level)) s.level = o.level;
  if (isSize(o.size)) s.size = o.size;
  if (typeof o.fps === 'number' && o.fps >= 1 && o.fps <= 120) s.fps = o.fps;
  const from = time(o.from), to = time(o.to);
  if (from !== undefined && (to === undefined || to > from)) s.from = from;
  if (to !== undefined && to > (from ?? 0)) s.to = to;
  if (o.transparent === true && keepsTransparency(s.format)) s.transparent = true;
  return s;
}

/** the settings as a query's values (the Worker to the renderer) */
export function cloudQuery(s: CloudSettings): Record<string, string> {
  const q: Record<string, string> = {};
  for (const k of ['format', 'level', 'size', 'fps', 'from', 'to'] as const) if (s[k] !== undefined) q[k] = String(s[k]);
  if (s.transparent) q.transparent = '1';
  return q;
}

/** the settings read back from a query */
export function cloudFromQuery(q: URLSearchParams): CloudSettings {
  const n = (k: string) => (q.has(k) ? Number(q.get(k)) : undefined);
  return readCloudSettings({ format: q.get('format') ?? undefined, level: q.get('level') ?? undefined, size: q.get('size') ?? undefined, fps: n('fps'), from: n('from'), to: n('to'), transparent: q.get('transparent') === '1' });
}

/** the command line's flags for the settings (tramme render) */
export function cloudArgs(s: CloudSettings): string[] {
  return [
    '--format', s.format ?? 'mp4',
    ...(s.level ? ['--quality', s.level] : []),
    ...(s.size ? ['--size', s.size] : []),
    ...(s.fps ? ['--fps', String(s.fps)] : []),
    ...(s.from !== undefined ? ['--from', String(s.from)] : []),
    ...(s.to !== undefined ? ['--to', String(s.to)] : []),
    ...(s.transparent ? ['--transparent'] : []),
  ];
}

/** the file the online render hands back for a format: PNG pictures come as a zip */
export function cloudFile(format: CloudFormat = 'mp4'): { ext: string; mime: string } {
  switch (format) {
    case 'webm': return { ext: 'webm', mime: 'video/webm' };
    case 'mov': return { ext: 'mov', mime: 'video/quicktime' };
    case 'gif': return { ext: 'gif', mime: 'image/gif' };
    case 'png': return { ext: 'png.zip', mime: 'application/zip' };
    default: return { ext: 'mp4', mime: 'video/mp4' };
  }
}

/** the document with a composition's background left out (a copy; the document itself is left as it is) */
export function transparentDoc<D extends { compositions: Record<string, { background?: unknown }> }>(doc: D, compId: string): D {
  const c = doc.compositions[compId];
  if (!c?.background) return doc;
  return { ...doc, compositions: { ...doc.compositions, [compId]: { ...c, background: null } } };
}
