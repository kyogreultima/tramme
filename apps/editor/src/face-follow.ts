// Following a face (plan F14.2): a wide shot cropped by its frame (a vertical or a square composition, or a
// panel of a split screen) keeps the face of the biggest person at the centre. The video's focal point is
// keyed from the people the « Find the people » tool saw (the same track the shorts follow, on the head
// rather than the middle), a drift too small to matter left out and every move eased, so the frame glides.

import { headOf, parentOf, pointer, staticValue, ToolError, type Op, type Subjects, type ToolType, type TrammeDoc } from '@tramme/core';
import { freshId } from './model.ts';
import { blurGround } from './publish.ts';
import { t } from './i18n/index.ts';
import { subjectsOf } from './shorts.ts';
import { FOLLOW_DEFAULTS, WHO, followKeys, subjectFits, subjectPath, type FollowOptions, type Who } from './subject-follow.ts';

const SMOOTH: [number, number, number, number] = [0.45, 0, 0.55, 1];
const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** how much of the picture its frame crops away, as a share of its width and of its height: [0, 0] when it shows it whole */
export function cropOf(fit: unknown, box: [number, number], picture: [number, number]): [number, number] {
  if (fit !== 'cover') return [0, 0];
  const k = Math.max(box[0] / picture[0], box[1] / picture[1]);
  return [Math.max(0, 1 - box[0] / (picture[0] * k)), Math.max(0, 1 - box[1] / (picture[1] * k))];
}

/** the focus keys that keep the subject in the frame, in the composition's time (the file's time read through the layer's start and in point) */
export function subjectFocusOps(doc: TrammeDoc, compId: string, id: string, subjects: Subjects, opts: FollowOptions = {}): { ops: Op[]; keys: number; path: ReturnType<typeof subjectPath> } {
  const c = doc.compositions[compId], l = c?.layers[id];
  if (!l || l.type !== 'video') throw new ToolError('needs-video', 'choose a video to follow a subject in');
  const start = Number(staticValue(l.props?.start) ?? 0), from = l.in ?? 0, to = l.out ?? c.duration;
  const path = subjectPath(subjects, start, start + (to - from), opts);
  const track = followKeys(path, opts);
  if (!track.length) return { ops: [], keys: 0, path };
  const keys = track.map(({ t: ft, v, hold }, i) => ({ t: r3(from + ft - start), v: [r3(v[0]), r3(v[1])], ...(hold ? { ease: 'hold' } : i < track.length - 1 ? { ease: SMOOTH } : {}) }));
  const value = keys.length === 1 ? keys[0].v : { $k: keys };
  return { ops: [{ op: l.props && 'focus' in l.props ? 'replace' : 'add', path: pointer('compositions', compId, 'layers', id, 'props', 'focus'), value }], keys: keys.length, path };
}

/** the focus keys that keep the face centred (plan F14.2): the biggest person's head, a small drift left out */
export function faceFocusOps(doc: TrammeDoc, compId: string, id: string, subjects: Subjects): { ops: Op[]; keys: number } {
  const { ops, keys } = subjectFocusOps(doc, compId, id, subjects, { who: 'biggest', on: 'face', cut: false });
  return { ops, keys };
}

/**
 * The clip shown whole over a blurred, muted copy of itself (plan N4), for a subject who doesn't fit in the
 * cropped frame: the copy just under it, filling the frame; the clip itself set to show the whole picture.
 */
export function wholeOverBlurOps(doc: TrammeDoc, compId: string, id: string): Op[] {
  const c = doc.compositions[compId], l = c.layers[id];
  const ground = freshId(c.layers, `${id}-ground`);
  const copy = structuredClone(l) as typeof l & { link?: string };
  delete copy.link; delete copy.markers;
  copy.name = `${l.name ?? id} · ${t('follow.ground')}`;
  copy.props = { ...copy.props, muted: true, fit: 'cover' };
  delete copy.props.focus;
  copy.effects = [...(copy.effects ?? []), ...blurGround(c.width, c.height)] as typeof copy.effects;
  const parent = parentOf(c, id), stack = parent ? c.layers[parent].children! : c.order;
  const container = parent ? pointer('compositions', compId, 'layers', parent, 'children') : pointer('compositions', compId, 'order');
  return [
    { op: 'add', path: pointer('compositions', compId, 'layers', ground), value: copy },
    { op: 'add', path: `${container}/${stack.indexOf(id)}`, value: ground },
    { op: l.props && 'fit' in l.props ? 'replace' : 'add', path: pointer('compositions', compId, 'layers', id, 'props', 'fit'), value: 'contain' },
  ];
}

interface Input { layer?: string }

const followFace: ToolType<Input> = {
  name: 'follow-face', title: 'Follow a face',
  description: 'keeps the face of the person filmed at the centre of a cropped frame (a wide video in a vertical or square film, or in a panel), by keying the video\'s focal point from the people found by the subjects tool',
  input: { type: 'object', properties: { layer: { type: 'string', title: 'Video', description: 'the selected video by default' } } },
  ai: { when: 'a wide interview or vlog shot put in a vertical or square frame, where the speaker would drift out of it; run the subjects tool on its file first', avoid: 'a video shown whole (nothing is cropped, so nothing moves)' },
  async run(a, ctx) {
    const c = ctx.doc.compositions[ctx.compId], id = a.layer ?? ctx.selection.find((x) => c.layers[x]?.type === 'video');
    const l = id ? c.layers[id] : undefined;
    if (!id || !l || l.type !== 'video') throw new ToolError('needs-video', 'follow-face: choose a video');
    const asset = String(staticValue(l.props?.video) ?? '');
    const subjects = await subjectsOf(ctx, asset);
    if (!subjects) return { text: `No one has been looked for in "${asset}" yet: run the subjects tool on it, then follow-face again.`, notice: t('faceFollow.findFirst') };
    const size = (staticValue(l.props?.size) as [number, number] | undefined) ?? [c.width, c.height];
    const [cw, ch] = cropOf(staticValue(l.props?.fit) ?? 'cover', size, [subjects.width || size[0], subjects.height || size[1]]);
    const { ops, keys } = faceFocusOps(ctx.doc, ctx.compId, id, subjects);
    if (!keys) return { text: `Nobody was found in "${asset}" over this clip: the frame stays where it is.`, notice: t('faceFollow.nobody') };
    return {
      ops, label: t('faceFollow.done'),
      text: `The frame follows the face in "${id}" with ${keys} key(s), eased.${cw < 0.01 && ch < 0.01 ? ' The video is shown whole in its frame, so nothing moves until it is cropped (a vertical or square film, or a narrower panel).' : ''}`,
    };
  },
};

interface SubjectInput { layer?: string; who?: Who; on?: 'face' | 'body'; deadZone?: number; maxSpeed?: number; cut?: boolean; whole?: 'blur' | 'off' }

/** « Follow the subject » on any clip (plan N4): the follow of the shorts, with its settings, for a wide shot in a cropped frame */
const followSubject: ToolType<SubjectInput> = {
  name: 'follow-subject', title: 'Follow the subject',
  description: 'keeps a person in view in a cropped frame (a wide video in a vertical or square film, or a panel) by keying the video\'s focal point, eased: whom to follow, their face or whole body, a dead zone, the fastest move, a clean cut when the subject changes, and the clip shown whole over a blurred copy when the subject does not fit',
  input: {
    type: 'object', properties: {
      layer: { type: 'string', title: 'Video', description: 'the selected video by default' },
      who: { enum: WHO, title: 'Whom', description: 'the biggest person (default), the one on the left, on the right or nearest the middle; then the same person is kept' },
      on: { enum: ['face', 'body'], title: 'Keep', description: 'their face (default) or their whole body at the centre' },
      deadZone: { type: 'number', minimum: 0, maximum: 0.3, title: 'Dead zone', description: 'how far the subject may move, as a share of the picture, before the frame follows (0.04 by default)' },
      maxSpeed: { type: 'number', minimum: 0, maximum: 5, title: 'Fastest move', description: 'the most the frame glides each second, as a share of the picture; 0 for no limit (default)' },
      cut: { type: 'boolean', title: 'Cut when the subject changes', description: 'a clean jump rather than a glide when the frame turns to someone else (true by default)' },
      whole: { enum: ['blur', 'off'], title: 'When they do not fit', description: 'blur (default): the clip shown whole over a blurred copy of itself; off: followed all the same' },
    },
  },
  ai: { when: 'a wide shot in a vertical or square frame or a panel, where a speaker would drift out of view; run the subjects tool on its file first', avoid: 'a video shown whole (nothing is cropped, so nothing moves)' },
  async run(a, ctx) {
    const c = ctx.doc.compositions[ctx.compId], id = a.layer ?? ctx.selection.find((x) => c.layers[x]?.type === 'video');
    const l = id ? c.layers[id] : undefined;
    if (!id || !l || l.type !== 'video') throw new ToolError('needs-video', 'follow-subject: choose a video');
    const asset = String(staticValue(l.props?.video) ?? '');
    const subjects = await subjectsOf(ctx, asset);
    if (!subjects) return { text: `No one has been looked for in "${asset}" yet: run the subjects tool on it, then follow-subject again.`, notice: t('faceFollow.findFirst') };
    const opts: FollowOptions = { who: a.who, on: a.on, deadZone: a.deadZone, maxSpeed: a.maxSpeed, cut: a.cut };
    const size = (staticValue(l.props?.size) as [number, number] | undefined) ?? [c.width, c.height];
    const crop = cropOf(staticValue(l.props?.fit) ?? 'cover', size, [subjects.width || size[0], subjects.height || size[1]]);
    const { ops, keys, path } = subjectFocusOps(ctx.doc, ctx.compId, id, subjects, opts);
    if (!keys) return { text: `Nobody was found in "${asset}" over this clip: the frame stays where it is.`, notice: t('faceFollow.nobody') };
    if ((a.whole ?? 'blur') === 'blur' && !subjectFits(path, crop)) {
      return { ops: wholeOverBlurOps(ctx.doc, ctx.compId, id), label: t('follow.whole'), text: `The subject of "${id}" is too big for its cropped frame: the clip is shown whole over a blurred copy of itself instead of being followed.`, notice: t('follow.wholeSaid') };
    }
    const cuts = path.filter((p) => p.changed).length;
    return {
      ops, label: t('follow.done'),
      text: `The frame follows ${a.who ?? FOLLOW_DEFAULTS.who} in "${id}" with ${keys} key(s)${cuts && (a.cut ?? true) ? `, cutting ${cuts} time(s) where the subject changes` : ''}.${crop[0] < 0.01 && crop[1] < 0.01 ? ' The video is shown whole in its frame, so nothing moves until it is cropped.' : ''}`,
    };
  },
};

export const FACE_FOLLOW_TOOLS: ToolType[] = [followFace as unknown as ToolType, followSubject as unknown as ToolType];
