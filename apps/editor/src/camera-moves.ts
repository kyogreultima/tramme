// Camera moves on a shot (plan F14.1): a slow zoom in or out, a punch-in at a moment, a hand-held shake,
// a pan in four directions, laid on a video or a picture layer over its whole time. Each is written on the
// layer's own scale and position (keys, or the wiggle modifier for the hand), from where the layer is, and
// sized so the picture always covers the frame: a pan first enlarges the picture by what it travels, a
// shake by what it moves and turns.

import { pointer, staticValue, ToolError, type Composition, type Layer, type Op, type ToolType, type TrammeDoc, type Vec2 } from '@tramme/core';
import { m, t } from './i18n/index.ts';

export const CAMERA_MOVES = ['slowZoomIn', 'slowZoomOut', 'impactZoom', 'handheld', 'panLeft', 'panRight', 'panUp', 'panDown'] as const;
export type CameraMove = (typeof CAMERA_MOVES)[number];

export const CAMERA_MOVE_NAMES: Record<CameraMove, string> = {
  slowZoomIn: m('cameraMoves.slowZoomIn'), slowZoomOut: m('cameraMoves.slowZoomOut'), impactZoom: m('cameraMoves.impactZoom'), handheld: m('cameraMoves.handheld'),
  panLeft: m('cameraMoves.panLeft'), panRight: m('cameraMoves.panRight'), panUp: m('cameraMoves.panUp'), panDown: m('cameraMoves.panDown'),
};

const r3 = (x: number) => Math.round(x * 1000) / 1000;
const SMOOTH: [number, number, number, number] = [0.45, 0, 0.55, 1], PUNCH: [number, number, number, number] = [0.16, 1, 0.3, 1];

/** the layers a camera move takes: a video or a picture */
export const movable = (l: Layer | undefined) => !!l && (l.type === 'video' || l.type === 'image');

/** how much larger than the frame a box drawn at this scale is, on each side, in pixels (negative: it does not cover) */
export function slack(c: Pick<Composition, 'width' | 'height'>, size: Vec2, scale: Vec2, position: Vec2): Vec2 {
  const w = Math.abs(size[0] * scale[0]), h = Math.abs(size[1] * scale[1]);
  return [Math.min(position[0] + w / 2 - c.width, w / 2 - position[0]), Math.min(position[1] + h / 2 - c.height, h / 2 - position[1])];
}

/**
 * A move's operations on one layer, from its present scale and position (the value at its in point when
 * keyed), over its time. `at`: the punch-in's moment; `amount`: how far a zoom or a pan goes (0.12: 12 %).
 */
export function cameraMoveOps(doc: TrammeDoc, compId: string, id: string, move: CameraMove, o: { at?: number; amount?: number } = {}): Op[] {
  const c = doc.compositions[compId], l = c?.layers[id];
  if (!c || !movable(l)) throw new ToolError('needs-picture', 'choose a video or a picture to move');
  const first = (p: unknown) => { const v = staticValue(p); return Array.isArray(v) ? v : (p as { $k?: { v: unknown }[] })?.$k?.[0]?.v; };
  const s0 = ((first(l!.transform?.scale) as Vec2 | undefined) ?? [1, 1]).map(Number) as Vec2;
  const p0 = ((first(l!.transform?.position) as Vec2 | undefined) ?? [c.width / 2, c.height / 2]).map(Number) as Vec2;
  const size = ((staticValue(l!.props?.size) as Vec2 | undefined) ?? [c.width, c.height]).map(Number) as Vec2;
  const from = l!.in ?? 0, to = l!.out ?? c.duration, a = Math.max(0.02, Math.min(0.5, o.amount ?? 0.12));
  // the picture covering the frame at its own scale: a move adds to the margin it already has
  const [sx, sy] = slack(c, size, s0, p0), base = Math.max(0, -sx / (Math.abs(size[0] * s0[0]) / 2), -sy / (Math.abs(size[1] * s0[1]) / 2));
  const S = (k: number): Vec2 => [r3(s0[0] * (1 + base) * k), r3(s0[1] * (1 + base) * k)];
  const set = (prop: 'scale' | 'position' | 'rotation', value: unknown): Op => ({ op: l!.transform && prop in l!.transform ? 'replace' : 'add', path: pointer('compositions', compId, 'layers', id, 'transform', prop), value });
  const keys = (rows: [number, unknown, unknown?][]) => ({ $k: rows.map(([tt, v, ease]) => ({ t: r3(tt), v, ...(ease ? { ease } : {}) })) });
  const ops: Op[] = l!.transform ? [] : [{ op: 'add', path: pointer('compositions', compId, 'layers', id, 'transform'), value: {} }];
  if (move === 'slowZoomIn' || move === 'slowZoomOut') {
    const [k0, k1] = move === 'slowZoomIn' ? [1, 1 + a] : [1 + a, 1];
    ops.push(set('scale', keys([[from, S(k0), SMOOTH], [to, S(k1)]])), set('position', p0));
  } else if (move === 'impactZoom') {
    const at = Math.max(from, Math.min(to - 0.4, o.at ?? from + (to - from) / 3)), hit = 1 + a * 2.4;
    ops.push(set('scale', keys([...(at > from + 1e-3 ? [[from, S(1)] as [number, unknown]] : []), [at, S(1), PUNCH], [at + 0.09, S(hit), SMOOTH], [at + 0.4, S(1 + a * 1.6)]])), set('position', p0));
  } else if (move === 'handheld') {
    // the shake: a slow wander of the position and the turn, the picture enlarged so its edges never show
    const u = Math.min(c.width, c.height), amp = r3(u * 0.007), k = 1 + Math.max(0.05, (amp * 3) / Math.min(size[0] * s0[0], size[1] * s0[1]) * 2 + 0.03);
    ops.push(set('scale', S(k)), set('position', { $v: p0, $mod: [{ type: 'wiggle', freq: 0.9, amp, octaves: 2, seed: 7 }] }), set('rotation', { $v: Number(staticValue(l!.transform?.rotation) ?? 0), $mod: [{ type: 'wiggle', freq: 0.6, amp: 0.35, octaves: 1, seed: 11 }] }));
  } else {
    // a pan: enlarged by the way it travels, from one side of what it may show to the other
    const k = 1 + a, sl = slack(c, size, S(k), p0), along = move === 'panLeft' || move === 'panRight' ? 0 : 1, go = (move === 'panLeft' || move === 'panUp' ? -1 : 1) * Math.max(0, sl[along] - 1);
    const at = (d: number): Vec2 => (along === 0 ? [r3(p0[0] + d), p0[1]] : [p0[0], r3(p0[1] + d)]);
    // panning left shows what is on the right: the picture moves the other way
    ops.push(set('scale', S(k)), set('position', keys([[from, at(go), SMOOTH], [to, at(-go)]])));
  }
  return ops;
}

interface Input { move?: CameraMove; layers?: string[]; at?: number; amount?: number }

const cameraMove: ToolType<Input> = {
  name: 'camera-move', title: 'Camera move',
  description: 'moves the shot as a camera would, over the whole clip: slow zoom in or out, a punch-in at a moment, a hand-held shake, a pan left, right, up or down; on the chosen videos or pictures, the picture kept covering the frame',
  input: {
    type: 'object',
    properties: {
      move: { enum: [...CAMERA_MOVES], title: 'Move' },
      layers: { type: 'array', items: { type: 'string' }, title: 'Layers', description: 'videos or pictures; the selection by default' },
      at: { type: 'number', minimum: 0, title: 'At (s)', description: 'the punch-in\'s moment (a third of the clip by default)' },
      amount: { type: 'number', minimum: 0.02, maximum: 0.5, title: 'Amount', description: 'how far a zoom or a pan goes: 0.12 is 12 % (by default)' },
    },
    required: ['move'],
  },
  ai: { when: 'still pictures or static shots that need life (a slow zoom), a beat that needs weight (a punch-in on the hit), a calm shot made urgent (hand-held), a wide picture explored (a pan)', avoid: 'a move on every shot; a punch-in and a shake on the same clip; a move on footage that already moves a lot' },
  run(a, ctx) {
    const ids = (a.layers?.length ? a.layers : ctx.selection).filter((id) => movable(ctx.doc.compositions[ctx.compId]?.layers[id]));
    if (!ids.length) throw new ToolError('needs-picture', 'camera-move: choose a video or a picture');
    const move = a.move ?? 'slowZoomIn', ops = ids.flatMap((id) => cameraMoveOps(ctx.doc, ctx.compId, id, move, { at: a.at ?? ctx.time, amount: a.amount }));
    return { ops, label: t(CAMERA_MOVE_NAMES[move]), text: `${move} on ${ids.join(', ')}, over each clip's time; the picture is enlarged where the move needs it so the frame stays covered. Look at a strip of frames to judge the pace.` };
  },
};

export const CAMERA_MOVE_TOOLS: ToolType[] = [cameraMove as unknown as ToolType];
