// Following a face (plan F14.2): a wide shot cropped by its frame (a vertical or a square composition, or a
// panel of a split screen) keeps the face of the biggest person at the centre. The video's focal point is
// keyed from the people the « Find the people » tool saw (the same track the shorts follow, on the head
// rather than the middle), a drift too small to matter left out and every move eased, so the frame glides.

import { pointer, staticValue, type Op, type Subjects, type ToolType, type TrammeDoc } from '@tramme/core';
import { t } from './i18n/index.ts';
import { focusTrack, subjectsOf } from './shorts.ts';

const SMOOTH: [number, number, number, number] = [0.45, 0, 0.55, 1];
const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** how much of the picture its frame crops away, as a share of its width and of its height: [0, 0] when it shows it whole */
export function cropOf(fit: unknown, box: [number, number], picture: [number, number]): [number, number] {
  if (fit !== 'cover') return [0, 0];
  const k = Math.max(box[0] / picture[0], box[1] / picture[1]);
  return [Math.max(0, 1 - box[0] / (picture[0] * k)), Math.max(0, 1 - box[1] / (picture[1] * k))];
}

/** the focus keys that keep the face centred, in the composition's time (the file's time read through the layer's start and in point) */
export function faceFocusOps(doc: TrammeDoc, compId: string, id: string, subjects: Subjects): { ops: Op[]; keys: number } {
  const c = doc.compositions[compId], l = c?.layers[id];
  if (!l || l.type !== 'video') throw new Error('choose a video to follow a face in');
  const start = Number(staticValue(l.props?.start) ?? 0), from = l.in ?? 0, to = l.out ?? c.duration;
  const track = focusTrack(subjects, start, start + (to - from), 'face');
  if (!track.length) return { ops: [], keys: 0 };
  const keys = track.map(({ t: ft, v }, i) => ({ t: r3(from + ft - start), v: [r3(v[0]), r3(v[1])], ...(i < track.length - 1 ? { ease: SMOOTH } : {}) }));
  const value = keys.length === 1 ? keys[0].v : { $k: keys };
  return { ops: [{ op: l.props && 'focus' in l.props ? 'replace' : 'add', path: pointer('compositions', compId, 'layers', id, 'props', 'focus'), value }], keys: keys.length };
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
    if (!id || !l || l.type !== 'video') throw new Error('follow-face: choose a video');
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

export const FACE_FOLLOW_TOOLS: ToolType[] = [followFace as unknown as ToolType];
