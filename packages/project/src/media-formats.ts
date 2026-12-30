// The one table of the files a project takes as assets (plan C17): what each extension holds, the
// type it is served with, and whether it is already compressed. The project's rules (format.ts),
// its archive, the editor (import, home screen, assistant, menus), the local server and the
// desktop app all read it, so a format is never welcome in one place and refused in another.

export type FileFormatKind = 'image' | 'font' | 'audio' | 'video' | 'model' | 'module' | 'json' | 'lut' | 'document' | 'table' | 'track';

export interface FileFormat {
  kind: FileFormatKind;
  mime: string;
  /** already compressed: an archive stores it as it is */
  packed?: true;
}

export const ASSET_FORMATS: Readonly<Record<string, FileFormat>> = {
  png: { kind: 'image', mime: 'image/png', packed: true },
  jpg: { kind: 'image', mime: 'image/jpeg', packed: true },
  jpeg: { kind: 'image', mime: 'image/jpeg', packed: true },
  webp: { kind: 'image', mime: 'image/webp', packed: true },
  gif: { kind: 'image', mime: 'image/gif', packed: true },
  avif: { kind: 'image', mime: 'image/avif', packed: true },
  svg: { kind: 'image', mime: 'image/svg+xml' },
  ttf: { kind: 'font', mime: 'font/ttf' },
  otf: { kind: 'font', mime: 'font/otf' },
  woff: { kind: 'font', mime: 'font/woff', packed: true },
  woff2: { kind: 'font', mime: 'font/woff2', packed: true },
  wav: { kind: 'audio', mime: 'audio/wav', packed: true },
  mp3: { kind: 'audio', mime: 'audio/mpeg', packed: true },
  ogg: { kind: 'audio', mime: 'audio/ogg', packed: true },
  m4a: { kind: 'audio', mime: 'audio/mp4', packed: true },
  flac: { kind: 'audio', mime: 'audio/flac' },
  // read by the browser, or by the editor's player when it does not (plan N1)
  opus: { kind: 'audio', mime: 'audio/ogg', packed: true },
  oga: { kind: 'audio', mime: 'audio/ogg', packed: true },
  aac: { kind: 'audio', mime: 'audio/aac', packed: true },
  m4b: { kind: 'audio', mime: 'audio/mp4', packed: true },
  weba: { kind: 'audio', mime: 'audio/webm', packed: true },
  mp4: { kind: 'video', mime: 'video/mp4', packed: true },
  m4v: { kind: 'video', mime: 'video/mp4', packed: true },
  webm: { kind: 'video', mime: 'video/webm', packed: true },
  mov: { kind: 'video', mime: 'video/quicktime', packed: true },
  // read by the editor's own player (mediabunny), not by the browser's
  mkv: { kind: 'video', mime: 'video/x-matroska', packed: true },
  ts: { kind: 'video', mime: 'video/mp2t', packed: true },
  mts: { kind: 'video', mime: 'video/mp2t', packed: true },
  m2ts: { kind: 'video', mime: 'video/mp2t', packed: true },
  glb: { kind: 'model', mime: 'model/gltf-binary' },
  gltf: { kind: 'model', mime: 'model/gltf+json' },
  js: { kind: 'module', mime: 'text/javascript; charset=utf-8' },
  mjs: { kind: 'module', mime: 'text/javascript; charset=utf-8' },
  json: { kind: 'json', mime: 'application/json; charset=utf-8' },
  cube: { kind: 'lut', mime: 'text/plain; charset=utf-8' },
  pdf: { kind: 'document', mime: 'application/pdf' },
  md: { kind: 'document', mime: 'text/markdown; charset=utf-8' },
  markdown: { kind: 'document', mime: 'text/markdown; charset=utf-8' },
  // a table brought in (plan P1): kept as it came beside the JSON file it is read into
  csv: { kind: 'table', mime: 'text/csv; charset=utf-8' },
  tsv: { kind: 'table', mime: 'text/tab-separated-values; charset=utf-8' },
  xlsx: { kind: 'table', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', packed: true },
  ods: { kind: 'table', mime: 'application/vnd.oasis.opendocument.spreadsheet', packed: true },
  // a route brought in (plan P7.3): kept as it came beside the JSON file the maps pack draws
  gpx: { kind: 'track', mime: 'application/gpx+xml' },
  kml: { kind: 'track', mime: 'application/vnd.google-earth.kml+xml' },
  geojson: { kind: 'track', mime: 'application/geo+json' },
  // a street plan exported from OpenStreetMap (plan P7.5)
  osm: { kind: 'track', mime: 'application/vnd.openstreetmap.data+xml' },
};

/** videos and sounds no browser reads and the editor's player neither (AVI, WMV…): refused, with what to do instead */
export const VIDEO_ELSEWHERE: readonly string[] = ['ogv', 'avi', 'wmv', 'flv', 'mpg', 'mpeg', '3gp', 'vob'];
export const AUDIO_ELSEWHERE: readonly string[] = ['aif', 'aiff', 'wma', 'amr', 'ac3'];
/** pictures made into PNG as they come in (TIFF read by the editor, HEIC and BMP by the browser when it can, plan N1.4), and PSD, refused for now */
export const PICTURES_CONVERTED: readonly string[] = ['tif', 'tiff', 'heic', 'heif', 'bmp'];
export const PICTURES_ELSEWHERE: readonly string[] = ['psd'];

/** a file name's or a path's extension, lower case ('' when it has none) */
export const extensionOf = (name: string): string => {
  const base = name.split(/[\\/]/).pop() ?? '', dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
};

/** what a file holds, by its extension; undefined for a file a project does not take */
export const formatOf = (name: string): FileFormat | undefined => ASSET_FORMATS[extensionOf(name)];

/** the extensions of these kinds, in the table's order */
export const extensionsOf = (...kinds: FileFormatKind[]): string[] => Object.keys(ASSET_FORMATS).filter((e) => kinds.includes(ASSET_FORMATS[e].kind));

/** a sound or a video (the files sent in parts) */
export const isAudioOrVideo = (name: string): boolean => { const k = formatOf(name)?.kind; return k === 'audio' || k === 'video'; };

/** a file input's `accept` for these kinds: their types and extensions both (some systems name a type the browser does not know) */
export function acceptOf(...kinds: FileFormatKind[]): string {
  const exts = extensionsOf(...kinds);
  const types = new Set(exts.map((e) => ASSET_FORMATS[e].mime.split(';')[0]));
  for (const k of kinds) if (k === 'image' || k === 'audio' || k === 'video') types.add(`${k}/*`);
  return [...types, ...exts.map((e) => `.${e}`)].join(',');
}
