// The cover of a film (plan S14): the picture that stands for it where it is published, its thumbnail. Three instants
// of the film are offered, the best by how sharp the picture is, how large a face shows in it (the people found by the
// subjects tool) and how well it is lit, far enough apart to be three different choices; the one chosen opens in a
// composition of its own that names the film (`cover`), 1280 × 720, 9:16 or 1:1, with the frame filling it.

import { Evaluator, pointer, sampleAt, subjectsOn, type CheckType, type Op, type QualityIssue, type Registry, type TrammeDoc } from '@tramme/core';

/** the shapes a cover is made in: the thumbnail of a video page, a vertical story, a square post */
export const COVER_SHAPES = [
  { id: '16:9', width: 1280, height: 720 },
  { id: '9:16', width: 1080, height: 1920 },
  { id: '1:1', width: 1080, height: 1080 },
] as const;
export type CoverShape = (typeof COVER_SHAPES)[number]['id'];

/** how many instants are looked at, spread over the film past its first and last moments (a fade, a black) */
export const LOOKED = 24;
export function candidateTimes(duration: number, n = LOOKED): number[] {
  const from = duration * 0.06, to = duration * 0.94;
  return Array.from({ length: n }, (_, i) => +(from + ((to - from) * (i + 0.5)) / n).toFixed(3));
}

/** the luma of a picture's pixels, 0..1 */
function luma(img: ImageData): Float32Array {
  const out = new Float32Array(img.width * img.height), d = img.data;
  for (let i = 0; i < out.length; i++) out[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255;
  return out;
}

/** how sharp a picture is: the spread of its Laplacian (a blurred or a flat picture has little) */
export function sharpness(img: ImageData): number {
  const { width: w, height: h } = img, y = luma(img);
  let sum = 0, sq = 0, n = 0;
  for (let r = 1; r < h - 1; r++) for (let c = 1; c < w - 1; c++) {
    const i = r * w + c, l = 4 * y[i] - y[i - 1] - y[i + 1] - y[i - w] - y[i + w];
    sum += l; sq += l * l; n++;
  }
  if (!n) return 0;
  const mean = sum / n;
  return sq / n - mean * mean;
}

/** how well a picture is lit, 0..1: its middle brightness neither dark nor burnt, and some contrast */
export function lighting(img: ImageData): number {
  const y = luma(img);
  let sum = 0, sq = 0;
  for (const v of y) { sum += v; sq += v * v; }
  const mean = sum / y.length, spread = Math.sqrt(Math.max(0, sq / y.length - mean * mean));
  const level = 1 - Math.min(1, Math.abs(mean - 0.5) / 0.4);
  return Math.max(0, Math.min(1, 0.6 * level + 0.4 * Math.min(1, spread / 0.25)));
}

/** the largest face seen at t, as a share of the frame scaled to 0..1 (a head a twelfth of the frame or more counts fully); null: nobody was looked for */
export function faceAt(doc: TrammeDoc, reg: Registry, compId: string, t: number, data: (id: string) => unknown): number | null {
  const c = doc.compositions[compId];
  const s = sampleAt(new Evaluator(doc, reg, { data }), compId, t);
  let looked = false, best = 0;
  for (const p of s.layers) {
    if (p.node.type !== 'video' && p.node.type !== 'image') continue;
    const asset = String(p.props[p.node.type] ?? '');
    if (!data(`subjects-${asset}`.slice(0, 64))) continue;
    looked = true;
    for (const one of subjectsOn(p, t, data)) best = Math.max(best, (one.head.w * one.head.h) / (c.width * c.height));
  }
  return looked ? Math.min(1, best * 12) : null;
}

export interface Candidate { t: number; sharp: number; light: number; face: number | null; score: number }

/** each instant's score: sharpness (as a share of the sharpest one), a face when people were looked for, the light */
export function scoreCandidates(read: { t: number; sharp: number; light: number; face: number | null }[]): Candidate[] {
  const top = Math.max(1e-9, ...read.map((r) => r.sharp)), faces = read.some((r) => r.face !== null);
  return read.map((r) => {
    const sharp = r.sharp / top;
    const score = faces ? 0.5 * sharp + 0.35 * (r.face ?? 0) + 0.15 * r.light : 0.75 * sharp + 0.25 * r.light;
    return { ...r, score: +score.toFixed(4) };
  });
}

/** the three best, each at least a sixth of the film from the others (fewer when the film is too short for three) */
export function pickThree(candidates: Candidate[], duration: number, n = 3): Candidate[] {
  const gap = duration / 6, out: Candidate[] = [];
  for (const c of [...candidates].sort((a, b) => b.score - a.score)) {
    if (out.every((o) => Math.abs(o.t - c.t) >= gap)) out.push(c);
    if (out.length === n) break;
  }
  return out.sort((a, b) => a.t - b.t);
}

/**
 * The cover's composition: the frame chosen (an image asset of the project) filling it, named after the film, the film it
 * stands for in `cover`; one second long, a still. Returns the operations and the new composition's id.
 */
export function coverOps(doc: TrammeDoc, film: string, shape: CoverShape, image: { id: string; src: string; name: string }): { ops: Op[]; id: string } {
  const f = doc.compositions[film], s = COVER_SHAPES.find((x) => x.id === shape)!;
  let id = `${film}-cover`.slice(0, 60), k = 2;
  while (doc.compositions[id]) id = `${film}-cover-${k++}`.slice(0, 64);
  const ops: Op[] = [];
  if (!doc.assets[image.id]) ops.push({ op: 'add', path: pointer('assets', image.id), value: { type: 'image', src: image.src, name: image.name } });
  ops.push({
    op: 'add', path: pointer('compositions', id), value: {
      name: `${f.name} · cover`, width: s.width, height: s.height, fps: f.fps, duration: 1, cover: film,
      layers: { frame: { type: 'image', name: 'Frame', props: { image: image.id, size: [s.width, s.height], fit: 'cover' }, transform: { position: [s.width / 2, s.height / 2] } } },
      order: ['frame'],
    },
  });
  return { ops, id };
}

/** the most a thumbnail's file may weigh: the platforms take a JPEG or PNG of 2 MB at most (plan S14.4) */
export const COVER_MOST_BYTES = 2_000_000;
/** the narrowest a thumbnail may be made to fit that weight: the platforms ask for 640 px at least */
export const COVER_LEAST_WIDTH = 640;

/** how wide a thumbnail is seen beside other videos (a platform's list of suggestions), in CSS pixels (plan S14.3) */
export const SEEN_WIDTH = 168;
/** the least height of a text's letters at that width (px) to be read */
export const SEEN_LEAST = 7;
/** the least type size, in the cover's own pixels, read at the width it is seen at */
export const legibleSize = (width: number) => Math.ceil((SEEN_LEAST / 0.7) * (width / SEEN_WIDTH));
/** more words than this on a thumbnail are not read at a glance */
export const SEEN_WORDS = 7;

/** the texts of a cover too small to read at the width it is seen at, or too long to read at a glance */
export function smallText(doc: TrammeDoc, compId: string): { layer: string; name: string; seen: number; words: number; why: 'small' | 'long' }[] {
  const c = doc.compositions[compId], out: { layer: string; name: string; seen: number; words: number; why: 'small' | 'long' }[] = [];
  if (!c) return out;
  const k = SEEN_WIDTH / c.width;
  for (const id of c.order) {
    const l = c.layers[id];
    if (l?.type !== 'text' || l.visible === false) continue;
    const size = l.props?.size, scale = l.transform?.scale, text = String(l.props?.text ?? '');
    if (typeof size !== 'number') continue;
    const s = Array.isArray(scale) && typeof scale[1] === 'number' ? Math.abs(scale[1]) : typeof scale === 'number' ? Math.abs(scale) : 1;
    // a capital is about seven tenths of the type's size
    const seen = +(size * s * k * 0.7).toFixed(1), words = text.split(/\s+/).filter(Boolean).length, name = l.name ?? id;
    if (seen < SEEN_LEAST) out.push({ layer: id, name, seen, words, why: 'small' });
    else if (words > SEEN_WORDS) out.push({ layer: id, name, seen, words, why: 'long' });
  }
  return out;
}

/** the check of a cover's words at the size it is seen at (the quality report, export and the assistant read it) */
export const coverSmallText: CheckType = {
  name: 'cover-small-text', title: 'Thumbnail text too small', description: 'a word on a thumbnail too small to read at 168 px wide, or too many words to read at a glance',
  texts: ['"{name}" is {px} px tall on a 168 px wide thumbnail: too small to read', '"{name}" has {n} words: a thumbnail is read in a glance'],
  run({ doc, compId, comp }) {
    if (!comp.cover) return [];
    return smallText(doc, compId).map((x): QualityIssue => x.why === 'small'
      ? { check: 'cover-small-text', severity: 'warning', layers: [x.layer], rank: SEEN_LEAST - x.seen, message: `"${x.name}" is ${x.seen} px tall on a ${SEEN_WIDTH} px wide thumbnail: too small to read`, say: { text: '"{name}" is {px} px tall on a 168 px wide thumbnail: too small to read', params: { name: x.name, px: x.seen } } }
      : { check: 'cover-small-text', severity: 'warning', layers: [x.layer], rank: x.words, message: `"${x.name}" has ${x.words} words: a thumbnail is read in a glance`, say: { text: '"{name}" has {n} words: a thumbnail is read in a glance', params: { name: x.name, n: x.words } } });
  },
};
