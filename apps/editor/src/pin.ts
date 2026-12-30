// Pinning a picture on four corners: a corner-pin effect on a layer, with the
// corners given (a screen on a monitor in the footage) or following another
// layer (a picture riding a card that turns), or followed on a screen filmed
// (plan N8.5: its four corners followed through the video). The render draws
// the layer alone and carries its box onto the corners in perspective (fx.pin).

import { pointer, ToolError, type Op, type ToolContext, type ToolType, type Vec2 } from '@tramme/core';
import { sampleQuads } from './isolated-quads.ts';
import { followScreen, parseCorners, videoLayer } from './tracking.ts';

interface Input { layer: string; corners?: [Vec2, Vec2, Vec2, Vec2]; onto?: string; screen?: string | unknown[]; video?: string; every?: number; from?: number; to?: number }

const CORNERS = ['tl', 'tr', 'br', 'bl'] as const;
/** a key every tenth of a second */
const STEP = 0.1;

const pin: ToolType<Input> = {
  name: 'pin', title: 'Pin on four corners', description: "pins a layer's picture on four corners in perspective (a corner-pin effect): the corners given, or those of another layer followed over time (a picture riding a card, a screen on a monitor)",
  input: {
    type: 'object',
    properties: {
      layer: { type: 'string', title: 'Layer', description: 'the layer to pin' },
      corners: { type: 'array', title: 'Corners', description: 'top left, top right, bottom right, bottom left, each [x, y] in composition pixels', items: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 }, minItems: 4, maxItems: 4 },
      onto: { type: 'string', title: 'Onto', description: "another layer to follow: the four corners are keyed from its quad (its position, scale, rotation and tilts) every tenth of a second" },
      screen: { type: ['string', 'array'], title: 'Screen', description: 'or a flat thing filmed (a screen, a sign, a page) to follow: its four corners in the video at the current time, clockwise from the top left, x, y pairs in % of the picture ("10, 20, 60, 18, 62, 70, 12, 72")' },
      video: { type: 'string', format: 'layer', layerType: 'video', title: 'Video', description: 'with screen: the video it is filmed in (the selected or only one by default)' },
      every: { type: 'number', minimum: 0.04, maximum: 1, title: 'Every (s)', description: 'with screen: time between two looks (0.1 s by default)' },
      from: { type: 'number', minimum: 0, title: 'From (s)', description: "with onto or screen: the start; the followed layer's in point by default" },
      to: { type: 'number', minimum: 0, title: 'To (s)', description: "with onto or screen: the end; its out point by default" },
    },
    required: ['layer'],
  },
  ai: {
    when: 'a picture or footage must sit on a surface that turns or is already in perspective: a screen on a monitor, a poster on a wall, an image riding a card; tilt a layer (rotationX, rotationY) when no surface is involved',
    avoid: 'pinning a layer onto itself; pins on everything: a pin is for a surface, not for style',
  },
  async run(a, ctx: ToolContext) {
    const comp = ctx.doc.compositions[ctx.compId], layer = comp.layers[a.layer];
    if (!layer) throw new ToolError('needs-layer', `${a.layer}: no such layer in the composition`);
    if (a.onto === a.layer) throw new Error(`${a.layer} cannot be pinned onto itself`);
    if (!a.corners && !a.onto && a.screen === undefined) throw new Error('say the corners (four points), the layer to follow (onto) or the screen filmed (screen)');
    let props: Record<string, unknown>;
    let said: string;
    if (a.corners) {
      props = Object.fromEntries(CORNERS.map((k, i) => [k, a.corners![i]]));
      said = 'on the four corners given';
    } else if (a.screen !== undefined) {
      // a screen filmed: its corners followed through the video (plan N8.5)
      const videoId = videoLayer(ctx, a.video), vl = comp.layers[videoId];
      const vin = vl.in ?? 0, vout = vl.out ?? comp.duration, from = Math.max(vin, a.from ?? vin), to = Math.min(vout, a.to ?? vout);
      if (ctx.time < from || ctx.time > to) throw new Error(`the current time (${ctx.time.toFixed(2)} s) is outside the span followed (${from} to ${to} s of "${videoId}"): put the playhead where the screen shows`);
      const { keys, share } = await followScreen(ctx, videoId, parseCorners(a.screen), { from, to, every: a.every ?? 0.1 });
      if (!keys.length) throw new Error('the corners were lost at once: give them where the screen shows clearly');
      props = Object.fromEntries(CORNERS.map((k, j) => [k, keys.length === 1 ? keys[0].quad[j] : { $k: keys.map((x) => ({ t: x.t, v: x.quad[j] })) }]));
      said = `on the screen followed in "${videoId}" (${keys.length} keys a corner, its corners held in ${share} % of the looks, from ${keys[0].t} to ${keys.at(-1)!.t} s)`;
    } else {
      const target = comp.layers[a.onto!];
      if (!target) throw new Error(`${a.onto}: no such layer in the composition`);
      const from = a.from ?? target.in ?? 0, to = Math.min(comp.duration, a.to ?? target.out ?? comp.duration);
      if (!(to > from)) throw new Error(`${a.onto}: nothing to follow between ${from} and ${to} s`);
      const n = Math.ceil((to - from) / STEP - 1e-9);
      const keys: Record<(typeof CORNERS)[number], { t: number; v: Vec2 }[]> = { tl: [], tr: [], br: [], bl: [] };
      const sampleTimes = Array.from({ length: n + 1 }, (_, i) => +Math.min(to - 1e-4, from + i * STEP).toFixed(4));
      const quads = await sampleQuads(ctx, a.onto!, sampleTimes);
      for (let i = 0; i <= n; i++) {
        // the last key lands on the end (the last step may be shorter)
        const t = sampleTimes[i], q = quads[i];
        CORNERS.forEach((k, j) => keys[k].push({ t: i === n ? +to.toFixed(4) : t, v: [+q[j][0].toFixed(2), +q[j][1].toFixed(2)] }));
      }
      props = Object.fromEntries(CORNERS.map((k) => [k, { $k: keys[k] }]));
      said = `following "${a.onto}" from ${from.toFixed(2)} s to ${to.toFixed(2)} s (${n + 1} keys a corner)`;
    }
    const had = layer.effects?.findIndex((e) => e.type === 'fx.pin') ?? -1;
    const fx = { id: 'pin', type: 'fx.pin', props };
    const base = pointer('compositions', ctx.compId, 'layers', a.layer, 'effects');
    const ops: Op[] = had >= 0
      ? [{ op: 'replace', path: pointer('compositions', ctx.compId, 'layers', a.layer, 'effects', String(had)), value: { ...layer.effects![had], props } }]
      : layer.effects ? [{ op: 'add', path: `${base}/-`, value: fx }] : [{ op: 'add', path: base, value: [fx] }];
    return { ops, label: `Pin ${a.layer}`, text: `"${a.layer}" is pinned ${said}: its picture is carried onto the corners in perspective. Look at a still to check the edges.` };
  },
};

export const PIN_TOOLS: ToolType[] = [pin as unknown as ToolType];
