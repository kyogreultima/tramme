// Markers as the timeline handles them (plan L8): their colour, their length, their name and their note; the clip's own
// markers (which follow it); the list of every marker, searched, sent out as text or CSV, and markers taken from a CSV.

import { pointer, type Composition, type Layer, type Marker, type Op } from '@tramme/core';
import { parseCsv } from '../../../plugins/charts.js';
import { csvField } from './film-texts.ts';
import { freshId, timecode } from './model.ts';

/** the colours a marker can take, in the order the menu shows them */
export const MARKER_COLOURS = ['#FF4F79', '#F59E0B', '#FACC15', '#22C55E', '#2EC4B6', '#3B82F6', '#8B5CF6', '#A1A1AA'] as const;

/** a marker where the list shows it: in the composition's time, with the clip it belongs to (if any) */
export interface MarkerRow extends Marker { at: number; layer?: string }

/** every marker of the composition, its own and the clips', in time order */
export function markerRows(c: Composition): MarkerRow[] {
  const rows: MarkerRow[] = (c.markers ?? []).map((m) => ({ ...m, at: m.t }));
  for (const [id, l] of Object.entries(c.layers) as [string, Layer][]) for (const m of l.markers ?? []) rows.push({ ...m, at: +((l.in ?? 0) + m.t).toFixed(4), layer: id });
  return rows.sort((a, b) => a.at - b.at);
}

/** where a marker is written: the composition's list, or its clip's */
function markerPlace(c: Composition, compId: string, id: string, layer?: string): { path: string; index: number; marker: Marker } | null {
  const list = layer ? c.layers[layer]?.markers : c.markers, index = list?.findIndex((m) => m.id === id) ?? -1;
  if (!list || index < 0) return null;
  return { path: layer ? pointer('compositions', compId, 'layers', layer, 'markers', index) : pointer('compositions', compId, 'markers', index), index, marker: list[index] };
}

/** one marker changed: each field given set, each given as undefined (or '') taken away */
export function setMarkerOps(c: Composition, compId: string, id: string, patch: Partial<Omit<Marker, 'id'>>, layer?: string): Op[] {
  const at = markerPlace(c, compId, id, layer);
  if (!at) return [];
  const next: Record<string, unknown> = { ...at.marker };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined || v === '' || (k === 'duration' && typeof v === 'number' && v <= 0)) delete next[k];
    else next[k] = typeof v === 'number' ? +v.toFixed(4) : v;
  }
  return [{ op: 'replace', path: at.path, value: next }];
}

/** a marker taken away, from the composition or its clip */
export function removeMarkerOps(c: Composition, compId: string, id: string, layer?: string): Op[] {
  const at = markerPlace(c, compId, id, layer);
  if (!at) return [];
  const list = (layer ? c.layers[layer].markers : c.markers)!;
  return list.length === 1 ? [{ op: 'remove', path: layer ? pointer('compositions', compId, 'layers', layer, 'markers') : pointer('compositions', compId, 'markers') }] : [{ op: 'remove', path: at.path }];
}

/** a marker on the clip at `at` (the composition's time), kept from its start so it follows the clip; null outside the clip */
export function addClipMarkerOps(c: Composition, compId: string, layer: string, at: number, label: string): Op[] {
  const l = c.layers[layer];
  if (!l) return [];
  const from = l.in ?? 0, to = l.out ?? c.duration;
  if (at < from || at > to) return [];
  const taken = Object.fromEntries(markerRows(c).map((m) => [m.id, 1]));
  const marker: Marker = { id: freshId(taken, 'marker'), t: +(at - from).toFixed(4), label };
  const list = [...(l.markers ?? []), marker].sort((a, b) => a.t - b.t);
  return [{ op: l.markers ? 'replace' : 'add', path: pointer('compositions', compId, 'layers', layer, 'markers'), value: list }];
}

/** the markers whose name, note or kind holds every word of `query` (any case) */
export function findMarkers(rows: readonly MarkerRow[], query: string): MarkerRow[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [...rows];
  return rows.filter((m) => { const hay = `${m.label ?? ''} ${m.note ?? ''} ${m.kind ?? ''}`.toLowerCase(); return words.every((w) => hay.includes(w)); });
}

/** the markers as plain text, one a line: its timecode, its name, its note */
export function markersText(rows: readonly MarkerRow[], fps: number): string {
  return `${rows.map((m) => [timecode(m.at, fps), m.label ?? m.id, m.note ? `· ${m.note}` : ''].filter(Boolean).join(' ')).join('\n')}\n`;
}

const HEAD = ['time', 'duration', 'label', 'kind', 'color', 'note', 'layer'];
/** the markers as a CSV: time and duration in seconds, then name, kind, colour, note and the clip it belongs to */
export function markersCsv(rows: readonly MarkerRow[]): string {
  const lines = [HEAD, ...rows.map((m) => [m.at.toFixed(3), m.duration ? m.duration.toFixed(3) : '', m.label ?? '', m.kind ?? '', m.color ?? '', m.note ?? '', m.layer ?? ''])];
  return `${lines.map((r) => r.map(csvField).join(',')).join('\n')}\n`;
}

/** a time as a CSV may hold it: seconds, or a timecode (hh:mm:ss:ff, mm:ss, hh:mm:ss.sss) */
export function readTime(s: string, fps: number): number | null {
  const v = s.trim();
  if (!v) return null;
  if (/^-?\d+(\.\d+)?$/.test(v.replace(',', '.'))) return Number(v.replace(',', '.'));
  const parts = v.split(':');
  if (parts.length < 2 || parts.length > 4 || parts.some((p) => !/^\d+(\.\d+)?$/.test(p))) return null;
  const n = parts.map(Number), frames = parts.length === 4 ? n.pop()! / fps : 0;
  return n.reduce((acc, x) => acc * 60 + x, 0) + frames;
}

/** markers read from a CSV (a header row naming time and label, or rows of time then label): the composition's markers after them, sorted; the rows read */
export function markersFromCsv(c: Composition, compId: string, csv: string): { ops: Op[]; added: number; skipped: number } {
  const rows = (parseCsv(csv) as string[][]).filter((r) => r.some((x) => String(x).trim()));
  if (!rows.length) return { ops: [], added: 0, skipped: 0 };
  const head = rows[0].map((x) => String(x).trim().toLowerCase());
  const named = head.some((h) => ['time', 'start', 'timecode', 'temps', 't'].includes(h));
  const col = (names: string[], fallback: number) => { const i = head.findIndex((h) => names.includes(h)); return named ? i : fallback; };
  const ti = col(['time', 'start', 'timecode', 'temps', 't'], 0), li = col(['label', 'name', 'nom', 'marker'], 1), di = col(['duration', 'durée'], -1);
  const ki = col(['kind', 'type'], -1), ci = col(['color', 'colour', 'couleur'], -1), ni = col(['note', 'comment', 'description'], -1);
  const taken: Record<string, 1> = Object.fromEntries(markerRows(c).map((m) => [m.id, 1] as const)), added: Marker[] = [];
  let skipped = 0;
  for (const r of named ? rows.slice(1) : rows) {
    const cell = (i: number) => (i >= 0 ? String(r[i] ?? '').trim() : '');
    const t = readTime(cell(ti), c.fps);
    if (t === null || t < 0 || t > c.duration) { skipped++; continue; }
    const id = freshId(taken, 'marker'); taken[id] = 1;
    const m: Marker = { id, t: +t.toFixed(4) };
    if (cell(li)) m.label = cell(li);
    const d = readTime(cell(di), c.fps); if (d && d > 0) m.duration = +d.toFixed(4);
    if (cell(ki)) m.kind = cell(ki);
    if (/^#[0-9a-f]{6}$/i.test(cell(ci))) m.color = cell(ci).toUpperCase();
    if (cell(ni)) m.note = cell(ni);
    added.push(m);
  }
  if (!added.length) return { ops: [], added: 0, skipped };
  return { ops: [{ op: c.markers ? 'replace' : 'add', path: pointer('compositions', compId, 'markers'), value: [...(c.markers ?? []), ...added].sort((a, b) => a.t - b.t) }], added: added.length, skipped };
}
