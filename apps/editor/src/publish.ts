// Publishing a film for where it is going: a preset names the size, the rate,
// the length at most, the format and the loudness a place wants; what stands
// between the film and the preset is listed, each with the change that fixes
// it. The file is the deliverable: nothing is posted from here.
//
// The size and the rate are the export's, never the document's (plan D1): a film
// of the place's proportions is rendered at its size and rate as it is; a film of
// other proportions gets a version of its own, a new composition that holds it
// (filling the frame, or whole over a blurred copy or a plate), the film itself
// left as it was.

import { signal } from '@preact/signals';
import { mixColor, pointer, type Composition, type Op, type TrammeDoc } from '@tramme/core';
import { DESTINATIONS, type Destination } from './destinations.ts';
import { freshId } from './model.ts';

/** a place a film is published to: its figures are in destinations.ts (plan D8) */
export type PublishPreset = Destination;

/** every place offered, from the data file */
export const PUBLISH_PRESETS: PublishPreset[] = DESTINATIONS;

const MINE = 'tramme.destinations';
/** the places the person saved on this device (plan D8) */
export const myDestinations = signal<PublishPreset[]>(readMine());
function readMine(): PublishPreset[] {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(MINE) ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter((d): d is PublishPreset => !!d && typeof d === 'object' && typeof d.id === 'string' && d.id.startsWith('mine-') && typeof d.width === 'number' && typeof d.fps === 'number') : [];
  } catch { return []; }
}
function writeMine(list: PublishPreset[]) {
  myDestinations.value = list;
  try { localStorage.setItem(MINE, JSON.stringify(list)); } catch { /* private mode: kept for this session */ }
}
/** a place of one's own: a name, the film's size and rate now, its format, a weight not to pass */
export function saveDestination(name: string, d: Omit<PublishPreset, 'id' | 'label' | 'group' | 'source'>): PublishPreset {
  const id = `mine-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || Date.now().toString(36)}`;
  const dest: PublishPreset = { ...d, id, label: name, group: 'video', source: { url: '', checked: new Date().toISOString().slice(0, 10) } };
  writeMine([...myDestinations.peek().filter((x) => x.id !== id), dest]);
  return dest;
}
export const forgetDestination = (id: string) => writeMine(myDestinations.peek().filter((x) => x.id !== id));
/** every place: the data file's, then one's own */
export const allDestinations = (): PublishPreset[] => [...PUBLISH_PRESETS, ...myDestinations.value];

/** a place's size and rate the film is rendered at, for the composition it was chosen on; null: the composition's own (the export menu reads it) */
export const expTarget = signal<{ scale: number; fps: number; width: number; height: number; compId: string; maxBytes?: number; mute?: boolean } | null>(null);

/** how a film of other proportions fills the place's frame: cropped to fill it, or whole over a blurred copy of itself, its colour, or a gradient of its colour */
export type ReframeMode = 'fill' | 'blur' | 'plate' | 'gradient';

export type PublishFix = 'trim' | 'reframe' | 'loudness' | 'vertical';

export interface PublishIssue {
  /** what is wrong: the length, the proportions, the loudness */
  code: 'long' | 'aspect' | 'loudness';
  /** the change that fixes it; `vertical` is the assistant's (a version recomposed for 9:16), `reframe` a version of the place's proportions, the others are operations */
  fix?: PublishFix;
  params: Record<string, string | number | null>;
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
/** proportions the way they are said: 16:9, 9:16, 1:1, or 1.43:1 for the rest */
export function ratioLabel(w: number, h: number): string {
  const g = gcd(w, h), a = w / g, b = h / g;
  return a <= 32 && b <= 32 ? `${a}:${b}` : `${(w / h).toFixed(2)}:1`;
}

/** the place's frame for this film: its own height, or the film's proportions at its width */
const frameOf = (c: Composition, p: PublishPreset) => ({ width: p.width, height: p.height ?? Math.round((p.width * c.height) / c.width / 2) * 2 });
const sameShape = (c: Composition, p: PublishPreset) => { const f = frameOf(c, p); return Math.abs(c.width / c.height - f.width / f.height) / (f.width / f.height) <= 0.02; };

/** what stands between the film and the preset, in the order a person would fix it; the size and the rate are the export's (exportTargetOf) */
export function presetIssues(c: Composition, p: PublishPreset): PublishIssue[] {
  const out: PublishIssue[] = [];
  if (p.maxSeconds !== undefined && c.duration > p.maxSeconds + 1e-6) out.push({ code: 'long', fix: 'trim', params: { seconds: +c.duration.toFixed(2), max: p.maxSeconds } });
  if (!sameShape(c, p)) {
    const f = frameOf(c, p);
    out.push({ code: 'aspect', fix: 'reframe', params: { from: ratioLabel(c.width, c.height), to: ratioLabel(f.width, f.height) } });
  }
  const aim = c.sound?.loudness === undefined || c.sound.loudness === null ? null : Number(c.sound.loudness);
  if (p.loudness !== null && aim !== p.loudness) out.push({ code: 'loudness', fix: 'loudness', params: { from: aim, to: p.loudness } });
  return out;
}

/** a portrait place for a landscape film: the assistant can recompose it, beside the reframed version */
export const canRecompose = (c: Composition, p: PublishPreset) => !!p.height && p.height > p.width && c.width > c.height;

/**
 * How the export renders the film for the place (its proportions being the place's): at the place's
 * size, as a scale of the composition, and at its rate; the document is not touched. Null when the
 * proportions differ (a version is made first: reframeOps).
 */
export function exportTargetOf(c: Composition, p: PublishPreset): { scale: number; fps: number; width: number; height: number; maxBytes?: number; mute?: boolean; format: PublishPreset['format'] } | null {
  if (!sameShape(c, p)) return null;
  const f = frameOf(c, p);
  return { scale: f.width / c.width, fps: p.fps, ...f, format: p.format, ...(p.maxBytes ? { maxBytes: p.maxBytes } : {}), ...(p.loudness === null && p.format !== 'gif' ? { mute: true } : {}) };
}

/** the operations of a fix that changes the document: the length, the loudness aimed at */
export function fixOps(c: Composition, compId: string, p: PublishPreset, fix: PublishFix): Op[] {
  const at = (key: string) => pointer('compositions', compId, key);
  switch (fix) {
    case 'trim': return p.maxSeconds === undefined ? [] : [{ op: 'replace', path: at('duration'), value: p.maxSeconds }];
    case 'loudness': return p.loudness === null ? [] : [{ op: 'add', path: at('sound'), value: { ...(c.sound ?? {}), loudness: p.loudness } }];
    default: return [];
  }
}

/** the effects of a blurred, muted copy shown behind a picture shown whole in a frame of W × H (plans D1, N4) */
export const blurGround = (W: number, H: number) => [{ id: 'blur', type: 'fx.blur', props: { radius: Math.round(Math.min(W, H) * 0.04) } }, { id: 'dim', type: 'fx.color', props: { brightness: 0.7, saturation: 0.9 } }];

/**
 * A version of the film for a frame of other proportions (plan D1): a new composition "<name> · 1:1"
 * that holds the film, centred, scaled to fill the frame (cropped) or to show it whole, over a
 * blurred, muted copy of it, over its own colour or over a gradient of it. The film itself is left as it is.
 */
export function reframeOps(doc: TrammeDoc, compId: string, frame: { width: number; height: number }, mode: ReframeMode, name: string): { ops: Op[]; compId: string } {
  const c = doc.compositions[compId], { width: W, height: H } = frame;
  const fill = Math.max(W / c.width, H / c.height), whole = Math.min(W / c.width, H / c.height);
  const id = freshId(doc.compositions, `${compId}-${ratioLabel(W, H).replace(/[^0-9a-z]+/gi, 'x')}`);
  const at = [W / 2, H / 2];
  const film = { type: 'comp', name: c.name, transform: { position: at, scale: [+(mode === 'fill' ? fill : whole).toFixed(4), +(mode === 'fill' ? fill : whole).toFixed(4)] }, props: { comp: compId } };
  const layers: Record<string, unknown> = { film };
  const order = ['film'];
  if (mode === 'blur') {
    layers.ground = {
      type: 'comp', name: `${c.name} · ground`, transform: { position: at, scale: [+(fill * 1.08).toFixed(4), +(fill * 1.08).toFixed(4)] }, props: { comp: compId, muted: true },
      effects: blurGround(W, H),
    };
    order.unshift('ground');
  }
  if (mode === 'gradient') {
    // the film's colour, lit at the top and deepened at the bottom
    const bg = typeof c.background === 'string' && /^#[0-9a-f]{6}$/i.test(c.background) ? c.background : '#1E2A38';
    layers.ground = { type: 'shape.rect', name: 'Gradient', transform: { position: at }, props: { size: [W, H], fill: { type: 'linear', from: [0, -H / 2], to: [0, H / 2], stops: [[0, mixColor(bg, '#FFFFFF', 0.18)], [1, mixColor(bg, '#000000', 0.55)]] } } };
    order.unshift('ground');
  }
  const value = { name: `${c.name} · ${ratioLabel(W, H)}`, width: W, height: H, fps: c.fps, duration: c.duration, background: mode === 'plate' ? c.background ?? '#000000' : '#000000', layers, order, ...(c.sound ? { sound: structuredClone(c.sound) } : {}) };
  return { ops: [{ op: 'add', path: pointer('compositions', id), value }], compId: id };
}
