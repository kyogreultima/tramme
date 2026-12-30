// A route brought in (plan P7.3): a GPX from a watch or a phone, a KML from a globe, a GeoJSON from anywhere, read
// into one shape the maps pack draws: its lines (longitude, latitude), its named points, its name. The file stays as it
// came beside the JSON it is read into, as a table does (plan P1).

export type TrackKind = 'gpx' | 'kml' | 'geojson' | 'osm';
export interface TrackPoint { name: string; lon: number; lat: number }
export interface TrackFile {
  format: 'tramme/track';
  name: string;
  lines: [number, number][][];
  points: TrackPoint[];
  /** the original beside it, in the project */
  source?: string;
}

/** the most points a line keeps: more is detail a map at any zoom of a video does not show */
export const TRACK_POINTS_MAX = 4000;
const Q = 1e5;
const q = (v: number) => Math.round(v * Q) / Q;
const valid = (lon: number, lat: number) => Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90;

/** a line thinned to the most it keeps, evenly, its ends kept; quantised to 1e-5° (about a metre) */
export function thinLine(pts: [number, number][], max = TRACK_POINTS_MAX): [number, number][] {
  const step = pts.length > max ? (pts.length - 1) / (max - 1) : 1;
  const out: [number, number][] = [];
  for (let i = 0; i < pts.length && out.length < max; i += step) { const p = pts[Math.round(i)]; out.push([q(p[0]), q(p[1])]); }
  const last = pts[pts.length - 1];
  if (last && (out[out.length - 1][0] !== q(last[0]) || out[out.length - 1][1] !== q(last[1]))) out[out.length - 1] = [q(last[0]), q(last[1])];
  return out;
}

const decodeXml = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim();
const tagText = (xml: string, tag: string) => { const m = new RegExp(`<(?:\\w+:)?${tag}\\b[^>]*>([\\s\\S]*?)</(?:\\w+:)?${tag}>`, 'i').exec(xml); return m ? decodeXml(m[1]) : ''; };
const attr = (tag: string, name: string) => { const m = new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, 'i').exec(tag); return m ? Number(m[1]) : NaN; };
const blocks = (xml: string, tag: string) => [...xml.matchAll(new RegExp(`<(?:\\w+:)?${tag}\\b[^>]*>([\\s\\S]*?)</(?:\\w+:)?${tag}>`, 'gi'))].map((m) => m[0]);

function readGpx(xml: string) {
  const lines: [number, number][][] = [];
  const pointsOf = (block: string, tag: string) => [...block.matchAll(new RegExp(`<(?:\\w+:)?${tag}\\b[^>]*>`, 'gi'))].map((m) => [attr(m[0], 'lon'), attr(m[0], 'lat')] as [number, number]).filter(([x, y]) => valid(x, y));
  for (const seg of blocks(xml, 'trkseg')) { const l = pointsOf(seg, 'trkpt'); if (l.length > 1) lines.push(l); }
  for (const rte of blocks(xml, 'rte')) { const l = pointsOf(rte, 'rtept'); if (l.length > 1) lines.push(l); }
  const points = blocks(xml, 'wpt').map((w) => ({ name: tagText(w, 'name'), lon: attr(w, 'lon'), lat: attr(w, 'lat') })).filter((p) => valid(p.lon, p.lat));
  const name = tagText(blocks(xml, 'trk')[0] ?? blocks(xml, 'rte')[0] ?? blocks(xml, 'metadata')[0] ?? '', 'name');
  return { lines, points, name };
}

function readKml(xml: string) {
  const lines: [number, number][][] = [], points: TrackPoint[] = [];
  const coords = (text: string) => text.trim().split(/\s+/).map((c) => c.split(',').map(Number)).map(([x, y]) => [x, y] as [number, number]).filter(([x, y]) => valid(x, y));
  for (const pm of blocks(xml, 'Placemark')) {
    const name = tagText(pm, 'name');
    for (const ls of [...blocks(pm, 'LineString'), ...blocks(pm, 'LinearRing')]) { const l = coords(tagText(ls, 'coordinates')); if (l.length > 1) lines.push(l); }
    // a track from a GPS logger: one coordinate to a tag, its parts separated by spaces
    for (const tr of blocks(pm, 'Track')) {
      const l = [...tr.matchAll(/<(?:\w+:)?coord\b[^>]*>([\s\S]*?)<\/(?:\w+:)?coord>/gi)].map((m) => m[1].trim().split(/\s+/).map(Number)).map(([x, y]) => [x, y] as [number, number]).filter(([x, y]) => valid(x, y));
      if (l.length > 1) lines.push(l);
    }
    for (const pt of blocks(pm, 'Point')) { const c = coords(tagText(pt, 'coordinates'))[0]; if (c) points.push({ name, lon: c[0], lat: c[1] }); }
  }
  return { lines, points, name: tagText(blocks(xml, 'Document')[0] ?? xml, 'name') };
}

function readGeoJson(text: string) {
  const lines: [number, number][][] = [], points: TrackPoint[] = [];
  const doc = JSON.parse(text);
  const line = (c: unknown) => { const l = (Array.isArray(c) ? c : []).map((p: number[]) => [Number(p?.[0]), Number(p?.[1])] as [number, number]).filter(([x, y]) => valid(x, y)); if (l.length > 1) lines.push(l); };
  const walk = (g: { type?: string; coordinates?: unknown; geometries?: unknown[] } | null, name: string): void => {
    if (!g) return;
    const type = String(g.type ?? '');
    if (type === 'LineString') line(g.coordinates);
    else if (type === 'MultiLineString' || type === 'Polygon') for (const c of (g.coordinates as unknown[]) ?? []) line(c);
    else if (type === 'MultiPolygon') for (const poly of (g.coordinates as unknown[][]) ?? []) for (const c of poly ?? []) line(c);
    else if (type === 'Point') { const [x, y] = (g.coordinates as number[]) ?? []; if (valid(x, y)) points.push({ name, lon: x, lat: y }); }
    else if (type === 'MultiPoint') { for (const [x, y] of (g.coordinates as number[][]) ?? []) if (valid(x, y)) points.push({ name, lon: x, lat: y }); }
    else if (type === 'GeometryCollection') for (const x of g.geometries ?? []) walk(x as never, name);
  };
  const feature = (f: { geometry?: unknown; properties?: Record<string, unknown> }) => walk(f.geometry as never, String(f.properties?.name ?? f.properties?.title ?? ''));
  if (doc?.type === 'FeatureCollection') for (const f of doc.features ?? []) feature(f);
  else if (doc?.type === 'Feature') feature(doc);
  else walk(doc, '');
  return { lines, points, name: String(doc?.name ?? doc?.properties?.name ?? '') };
}

/** the kind of route a file holds, by its extension; null for any other file */
export function trackKind(name: string): TrackKind | null {
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase();
  return ext === 'gpx' ? 'gpx' : ext === 'kml' ? 'kml' : ext === 'geojson' ? 'geojson' : ext === 'osm' ? 'osm' : null;
}

/** a route file read into its lines and points, thinned to what a map shows; an error when it holds no line and no point */
export function readTrack(text: string, kind: Exclude<TrackKind, 'osm'>, fallbackName = ''): TrackFile {
  const read = kind === 'gpx' ? readGpx(text) : kind === 'kml' ? readKml(text) : readGeoJson(text);
  if (!read.lines.length && !read.points.length) throw new Error('no route and no point in this file');
  return {
    format: 'tramme/track',
    name: read.name || fallbackName,
    lines: read.lines.map((l) => thinLine(l)),
    points: read.points.map((p) => ({ name: p.name, lon: q(p.lon), lat: q(p.lat) })),
  };
}

// ── streets (plan P7.5) ──────────────────────────────────────
/** what a street plan draws, by kind: roads by their size, paths, rails, rivers; and areas of water, green and buildings */
export type StreetKind = 'major' | 'mid' | 'minor' | 'path' | 'rail' | 'river' | 'water' | 'green' | 'building';
export interface StreetsFile {
  format: 'tramme/streets';
  name: string;
  /** west, south, east, north */
  bounds: [number, number, number, number];
  /** the lines and areas of each kind, as longitude-latitude points */
  ways: Partial<Record<StreetKind, [number, number][][]>>;
  /** what OpenStreetMap's licence (ODbL) asks to be written wherever its data is shown */
  attribution: string;
  source?: string;
}
export const OSM_ATTRIBUTION = '© OpenStreetMap contributors';

const HIGHWAY: Record<string, StreetKind> = {
  motorway: 'major', trunk: 'major', primary: 'major', motorway_link: 'major', trunk_link: 'major', primary_link: 'major',
  secondary: 'mid', tertiary: 'mid', secondary_link: 'mid', tertiary_link: 'mid',
  residential: 'minor', unclassified: 'minor', living_street: 'minor', service: 'minor', road: 'minor',
  footway: 'path', path: 'path', cycleway: 'path', pedestrian: 'path', steps: 'path', track: 'path', bridleway: 'path',
};
/** a way's kind by its tags, null for one a street plan leaves out (a boundary, a power line) */
export function streetKind(tags: Record<string, string>): StreetKind | null {
  if (tags.building) return 'building';
  if (tags.natural === 'water' || tags.waterway === 'riverbank' || tags.landuse === 'reservoir' || tags.landuse === 'basin') return 'water';
  if (tags.waterway === 'river' || tags.waterway === 'stream' || tags.waterway === 'canal') return 'river';
  if (tags.leisure === 'park' || tags.leisure === 'garden' || tags.landuse === 'grass' || tags.landuse === 'forest' || tags.natural === 'wood' || tags.landuse === 'cemetery') return 'green';
  if (tags.railway === 'rail' || tags.railway === 'light_rail' || tags.railway === 'tram' || tags.railway === 'subway') return 'rail';
  return tags.highway ? HIGHWAY[tags.highway] ?? null : null;
}

/** an OpenStreetMap export (.osm, from the site's Export button) read into the ways a street plan draws */
export function readStreets(xml: string, fallbackName = ''): StreetsFile {
  const nodes = new Map<string, [number, number]>();
  for (const m of xml.matchAll(/<node\b([^>]*?)\/?>/g)) {
    const id = /\bid\s*=\s*["']([^"']+)["']/.exec(m[1])?.[1], lon = attr(m[1], 'lon'), lat = attr(m[1], 'lat');
    if (id && valid(lon, lat)) nodes.set(id, [q(lon), q(lat)]);
  }
  const ways: Partial<Record<StreetKind, [number, number][][]>> = {};
  for (const m of xml.matchAll(/<way\b[^>]*>([\s\S]*?)<\/way>/g)) {
    const tags: Record<string, string> = {};
    for (const t of m[1].matchAll(/<tag\b[^>]*\bk\s*=\s*["']([^"']*)["'][^>]*\bv\s*=\s*["']([^"']*)["'][^>]*\/?>/g)) tags[decodeXml(t[1])] = decodeXml(t[2]);
    const kind = streetKind(tags);
    if (!kind) continue;
    const pts = [...m[1].matchAll(/<nd\b[^>]*\bref\s*=\s*["']([^"']+)["']/g)].map((n) => nodes.get(n[1])).filter((p): p is [number, number] => !!p);
    if (pts.length > 1) (ways[kind] ??= []).push(pts);
  }
  if (!Object.keys(ways).length) throw new Error('no street, water or building in this file');
  const b = /<bounds\b([^>]*)\/?>/.exec(xml)?.[1];
  const all = Object.values(ways).flat(2) as [number, number][];
  const bounds: [number, number, number, number] = b && valid(attr(b, 'minlon'), attr(b, 'minlat'))
    ? [attr(b, 'minlon'), attr(b, 'minlat'), attr(b, 'maxlon'), attr(b, 'maxlat')]
    : [Math.min(...all.map((p) => p[0])), Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[0])), Math.max(...all.map((p) => p[1]))];
  return { format: 'tramme/streets', name: fallbackName, bounds, ways, attribution: OSM_ATTRIBUTION };
}
