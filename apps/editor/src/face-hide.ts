// Hiding faces (plan N6): « Hide the faces » of a video, every one or every one but one. The people found by the
// subjects tool are followed from look to look; each gets a mask on a copy of the clip laid over it, pixelated or
// blurred, the mask keyed on their head made larger, and held a little before they are first seen and after they
// are last seen (a detector misses the frames where someone enters). The one spared gets a mask of their own, off,
// so the check knows them. Privacy first: the masks cover more than the face, and the check « faces-uncovered »
// says at which moment a face found is not under one.

import { headOf, isSubjects, pictureRect, pointer, sampleKeyframes, staticValue, ToolError, type CheckType, type Op, type QualityIssue, type Rect, type Subjects, type ToolType, type TrammeDoc, type Vec2 } from '@tramme/core';
import { t } from './i18n/index.ts';
import { freshId, siblingsOf } from './model.ts';
import { subjectsOf } from './shorts.ts';
import { WHO, peopleTracks, pickTrack, type Who } from './subject-follow.ts';

/** the id of the effect that marks a clip's copy hiding faces */
export const HIDE_EFFECT = 'hide-faces';
/** a head's box made this much larger each way, to cover hair, ears and a turn of the head */
const GROW = 1.6;
const r2 = (x: number) => Math.round(x * 100) / 100;

type Box = Subjects['frames'][number]['boxes'][number];
interface Placing { size: [number, number]; fit: string; focus: unknown; picture: [number, number] }

const focusAt = (focus: unknown, t: number): number[] => {
  if (focus && typeof focus === 'object' && '$k' in (focus as object)) return sampleKeyframes('vec2', (focus as { $k: never[] }).$k, t, {}) as number[];
  return (Array.isArray(focus) ? focus : [0.5, 0.5]) as number[];
};

/** a head's box (0..1 of the picture), grown, in the layer's own space at composition time t */
function headIn(box: Box, at: number, p: Placing): Rect {
  const h = headOf(box), r = pictureRect(p.fit, p.size[0], p.size[1], p.picture[0], p.picture[1], focusAt(p.focus, at));
  const w = h.w * GROW, hh = h.h * GROW, cx = h.x + h.w / 2, cy = h.y + h.h / 2;
  return { x: r.x + (cx - w / 2) * r.w, y: r.y + (cy - hh / 2) * r.h, w: w * r.w, h: hh * r.h };
}

/** an ellipse around a box, as eight points of a polygon drawn outside it (it covers the ellipse whole) */
function ovalPath(b: Rect): { v: Vec2[]; closed: true } {
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2, k = 1 / Math.cos(Math.PI / 8);
  return { v: Array.from({ length: 8 }, (_, i) => [r2(cx + (b.w / 2) * k * Math.cos((i * Math.PI) / 4)), r2(cy + (b.h / 2) * k * Math.sin((i * Math.PI) / 4))] as Vec2), closed: true };
}

/** whether a point lies inside a polygon */
function inside(pt: Vec2, poly: Vec2[]): boolean {
  let yes = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) yes = !yes;
  }
  return yes;
}

/** how the clip is placed: its frame, fit, focal point and the picture's size */
function placingOf(doc: TrammeDoc, compId: string, id: string, subjects: Pick<Subjects, 'width' | 'height'>): Placing {
  const c = doc.compositions[compId], l = c.layers[id];
  const size = (staticValue(l.props?.size) as [number, number] | undefined) ?? [c.width, c.height];
  return { size, fit: String(staticValue(l.props?.fit) ?? 'cover'), focus: l.props?.focus, picture: [subjects.width || size[0], subjects.height || size[1]] };
}

/** the clip's clock: composition time of a moment of its file (a steady speed) */
const clockOf = (doc: TrammeDoc, compId: string, id: string) => {
  const c = doc.compositions[compId], l = c.layers[id];
  const start = Number(staticValue(l.props?.start) ?? 0) || 0, rate = Number(staticValue(l.props?.rate) ?? 1) || 1, lin = l.in ?? 0, lout = l.out ?? c.duration;
  return { lin, lout, at: (ft: number) => lin + (ft - start) / rate, file: (ct: number) => start + (ct - lin) * rate };
};

/**
 * The masks that hide each person of a clip (plan N6), but `spare` (one of them, or none): each keyed on their head,
 * on from `extend` seconds before they are seen to as long after, off in the gaps longer than that.
 */
export function faceMasks(doc: TrammeDoc, compId: string, id: string, subjects: Subjects, opts: { spare?: Who | 'none'; extend?: number } = {}) {
  const ext = Math.max(0, opts.extend ?? 0.5), clock = clockOf(doc, compId, id), place = placingOf(doc, compId, id, subjects);
  const tracks = peopleTracks(subjects, clock.file(clock.lin), clock.file(clock.lout));
  const spared = opts.spare && opts.spare !== 'none' ? pickTrack(tracks, opts.spare) : -1;
  const masks = tracks.map((tr, i) => {
    const seen = tr.map((f) => ({ t: clock.at(f.t), box: f.box })).filter((f) => f.t >= clock.lin - 1e-6 && f.t < clock.lout);
    const path = seen.map((f) => ({ t: +f.t.toFixed(3), v: ovalPath(headIn(f.box, f.t, place)) }));
    if (!path.length) return null;
    // before the first look and after the last, the head held where it was seen
    const first = Math.max(clock.lin, seen[0].t - ext), last = Math.min(clock.lout, seen[seen.length - 1].t + ext);
    if (first < path[0].t - 1e-3) path.unshift({ t: +first.toFixed(3), v: path[0].v });
    if (last > path[path.length - 1].t + 1e-3) path.push({ t: +last.toFixed(3), v: path[path.length - 1].v });
    const on: { t: number; v: number; ease: 'hold' }[] = [];
    if (first > clock.lin + 1e-3) on.push({ t: clock.lin, v: 0, ease: 'hold' });
    on.push({ t: +first.toFixed(3), v: 1, ease: 'hold' });
    for (let k = 1; k < seen.length; k++) {
      const a = seen[k - 1].t, b = seen[k].t;
      if (b - a > 2 * ext + 0.5) on.push({ t: +(a + ext).toFixed(3), v: 0, ease: 'hold' }, { t: +(b - ext).toFixed(3), v: 1, ease: 'hold' });
    }
    if (last < clock.lout - 1e-3) on.push({ t: +last.toFixed(3), v: 0, ease: 'hold' });
    const props = { path: path.length === 1 ? path[0].v : { $k: path }, feather: 4, ...(on.length > 1 ? { opacity: { $k: on } } : {}) };
    return i === spared ? { id: `spared-${i + 1}`, enabled: false, props } : { id: `face-${i + 1}`, props };
  }).filter((m): m is NonNullable<typeof m> => !!m);
  return { masks, people: tracks.length, spared: spared >= 0 };
}

/**
 * The copy of the clip that hides the faces, just over it (plan N6): muted, its masks on the heads, pixelated or
 * blurred; made again in place when it is there already.
 */
export function hideFacesOps(doc: TrammeDoc, compId: string, id: string, subjects: Subjects, opts: { spare?: Who | 'none'; extend?: number; style?: 'pixelate' | 'blur' } = {}): { ops: Op[]; copy: string; hidden: number; people: number } {
  const c = doc.compositions[compId], l = c.layers[id];
  if (!l || l.type !== 'video') throw new ToolError('needs-video', 'choose a video to hide its faces');
  const { masks, people } = faceMasks(doc, compId, id, subjects, opts);
  const short = Math.min(...placingOf(doc, compId, id, subjects).size);
  const effect = opts.style === 'blur'
    ? { id: HIDE_EFFECT, type: 'fx.blur', props: { radius: Math.round(short * 0.035) } }
    : { id: HIDE_EFFECT, type: 'fx.pixelate', props: { size: Math.max(8, Math.round(short / 45)), shape: 'square' } };
  const was = Object.keys(c.layers).find((x) => x !== id && c.layers[x].effects?.some((e) => e.id === HIDE_EFFECT) && c.layers[x].props?.video === l.props?.video && (c.layers[x].in ?? 0) === (l.in ?? 0));
  const copy = was ?? freshId(c.layers, `${id}-faces`);
  const value = structuredClone(l) as typeof l;
  delete value.link; delete value.markers; delete value.masks;
  value.name = t('hideFaces.copyName', { name: l.name ?? id });
  value.props = { ...value.props, muted: true };
  value.effects = [effect] as typeof value.effects;
  value.masks = masks as unknown as typeof value.masks;
  const ops: Op[] = [{ op: was ? 'replace' : 'add', path: pointer('compositions', compId, 'layers', copy), value }];
  if (!was) {
    const { path, list } = siblingsOf(c, id), at = list.indexOf(id) + 1;
    ops.push({ op: 'replace', path: pointer('compositions', compId, ...path), value: [...list.slice(0, at), copy, ...list.slice(at)] });
  }
  return { ops, copy, hidden: masks.filter((m) => !('enabled' in m)).length, people };
}

interface Input { layer?: string; spare?: Who | 'none'; extend?: number; style?: 'pixelate' | 'blur' }

const hideFaces: ToolType<Input> = {
  name: 'hide-faces', title: 'Hide the faces',
  description: 'hides the faces of a video, every one or every one but one, for privacy: a copy of the clip over it, pixelated or blurred, its masks following each head (made larger) from the people found by the subjects tool, held a little before and after they are seen',
  input: {
    type: 'object', properties: {
      layer: { type: 'string', title: 'Video', description: 'the selected video by default' },
      spare: { enum: ['none', ...WHO], title: 'Leave one', description: 'none (default): every face hidden; or the one left showing: the biggest person, the one on the left, on the right or in the middle' },
      extend: { type: 'number', minimum: 0, maximum: 3, title: 'Held (s)', description: 'how long each mask stays before a face is first seen and after it is last seen (0.5 s by default)' },
      style: { enum: ['pixelate', 'blur'], title: 'Style', description: 'pixelate (default) or blur' },
    },
  },
  ai: { when: 'the user asks to hide or blur faces, bystanders or a person filmed (privacy); run the subjects tool on the file first', avoid: 'hiding faces unasked' },
  async run(a, ctx) {
    const c = ctx.doc.compositions[ctx.compId], id = a.layer ?? ctx.selection.find((x) => c.layers[x]?.type === 'video');
    const l = id ? c.layers[id] : undefined;
    if (!id || !l || l.type !== 'video') throw new ToolError('needs-video', 'hide-faces: choose a video');
    const asset = String(staticValue(l.props?.video) ?? '');
    const subjects = await subjectsOf(ctx, asset);
    if (!subjects) return { text: `No one has been looked for in "${asset}" yet: run the subjects tool on it, then hide-faces again.`, notice: t('faceFollow.findFirst') };
    const { ops, copy, hidden, people } = hideFacesOps(ctx.doc, ctx.compId, id, subjects, a);
    if (!people) return { text: `Nobody was found in "${asset}" over this clip: no face to hide.`, notice: t('faceFollow.nobody') };
    return {
      ops, label: t('hideFaces.done'), notice: t('hideFaces.said', { n: hidden }),
      text: `${hidden} face(s) of "${id}" hidden in the copy "${copy}" laid over it (${a.style ?? 'pixelate'}), each mask held ${a.extend ?? 0.5} s before and after the face is seen${hidden < people ? ', one person left showing' : ''}. The faces-uncovered check says where a face found is not under a mask.`,
    };
  },
};

export const HIDE_FACE_TOOLS: ToolType[] = [hideFaces as unknown as ToolType];

/** the check (plan N6): a face the subjects tool found, at a moment of a clip whose faces are hidden, under no mask */
export const facesUncovered: CheckType = {
  name: 'faces-uncovered', title: 'A face left showing', description: 'a face found by the subjects tool not under a mask of the copy hiding the faces of its clip',
  texts: ['A face shows in "{name}" at {t} s'],
  run({ doc, compId, comp, data }) {
    const out: QualityIssue[] = [];
    for (const [id, l] of Object.entries(comp.layers)) {
      if (l.type !== 'video' || !l.effects?.some((e) => e.id === HIDE_EFFECT)) continue;
      const s = data(`subjects-${String(l.props?.video ?? '')}`.slice(0, 64));
      if (!isSubjects(s)) continue;
      const clock = clockOf(doc, compId, id), place = placingOf(doc, compId, id, s);
      const maskAt = (props: Record<string, unknown> | undefined, at: number) => {
        const p = props?.path, o = props?.opacity;
        const path = (p && typeof p === 'object' && '$k' in p ? sampleKeyframes('path', (p as { $k: never[] }).$k, at, {}) : p) as { v: Vec2[] } | undefined;
        const opacity = o && typeof o === 'object' && '$k' in o ? Number(sampleKeyframes('number', (o as { $k: never[] }).$k, at, {})) : Number(o ?? 1);
        return { v: path?.v ?? [], opacity };
      };
      for (const f of s.frames) {
        const at = clock.at(f.t);
        if (at < clock.lin || at >= clock.lout) continue;
        const masks = (l.masks ?? []).map((m) => ({ off: m.enabled === false, ...maskAt(m.props, at) }));
        const miss = f.boxes.filter((b) => b.label === 'person').find((b) => {
          const h = headOf(b), r = pictureRect(place.fit, place.size[0], place.size[1], place.picture[0], place.picture[1], focusAt(place.focus, at));
          const pts: Vec2[] = [[h.x + h.w / 2, h.y + h.h / 2], [h.x, h.y], [h.x + h.w, h.y], [h.x, h.y + h.h], [h.x + h.w, h.y + h.h]].map(([x, y]) => [r.x + x * r.w, r.y + y * r.h] as Vec2);
          // the one spared: their own mask, off
          if (masks.some((m) => m.off && inside(pts[0], m.v))) return false;
          return !masks.some((m) => !m.off && m.opacity >= 0.5 && pts.every((p) => inside(p, m.v)));
        });
        if (miss) {
          const name = l.name ?? id;
          out.push({ check: 'faces-uncovered', severity: 'warning', t: +at.toFixed(2), layers: [id], message: `A face shows in "${name}" at ${at.toFixed(2)} s: no mask covers it. Hide the faces again, or widen the mask there.`, say: { text: 'A face shows in "{name}" at {t} s', params: { name, t: at.toFixed(2) } } });
          break;
        }
      }
    }
    return out;
  },
};
