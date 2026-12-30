// The black bars of a video taken away (plan N16.4): a film in 2.39:1 inside a 16:9 file, a phone's 4:3 inside a
// wide frame. The bars are read on eight of its pictures (rows and columns dark in every one), then the picture is
// enlarged just enough for what is inside them to fill the layer, the layer keeping its place and its outline.

import { ALL_FORMATS, Input, UrlSource } from 'mediabunny';
import { blackBars, pointer, staticValue, ToolError, type Bars, type Layer, type Op, type ToolType, type TrammeDoc, type Vec2 } from '@tramme/core';
import { fetchVideoRange } from '@tramme/render';
import { t } from './i18n/index.ts';
import { readLooks } from './tracking.ts';
import { noPicture } from './tool-errors.ts';

const shifted = (v: unknown, d: Vec2): unknown => {
  if (Array.isArray(v)) return [+(Number(v[0]) + d[0]).toFixed(2), +(Number(v[1]) + d[1]).toFixed(2)];
  if (v && typeof v === 'object' && Array.isArray((v as { $k?: unknown[] }).$k)) return { ...(v as object), $k: (v as { $k: { v: unknown }[] }).$k.map((k) => ({ ...k, v: shifted(k.v, d) })) };
  return v;
};

/**
 * The layer's picture enlarged so what lies inside the bars fills its frame: its size grown, its place moved so the
 * inside sits where the frame was, and a mask the size of the frame keeping its outline. A turned layer is left as it is.
 */
export function barsOps(doc: TrammeDoc, compId: string, id: string, bars: Bars): Op[] {
  const l = doc.compositions[compId]?.layers[id];
  const size = staticValue(l?.props?.size) as Vec2 | undefined;
  if (!l || !Array.isArray(size)) return [];
  const rotation = Number(staticValue(l.transform?.rotation) ?? 0);
  const cw = 1 - bars.left - bars.right, ch = 1 - bars.top - bars.bottom;
  if (rotation || !(cw > 0 && ch > 0) || (cw > 0.995 && ch > 0.995)) return [];
  const k = Math.max(1 / cw, 1 / ch), [W, H] = size;
  const scale = (staticValue(l.transform?.scale) as Vec2 | undefined) ?? [1, 1];
  // the inside's middle, from the picture's middle, in the enlarged layer's pixels
  const off: Vec2 = [((bars.left - bars.right) / 2) * W * k, ((bars.top - bars.bottom) / 2) * H * k];
  const next: Layer = {
    ...l,
    transform: { ...l.transform, position: shifted(l.transform?.position ?? [0, 0], [-off[0] * scale[0], -off[1] * scale[1]]) as never },
    props: { ...l.props, size: [+(W * k).toFixed(2), +(H * k).toFixed(2)] },
    masks: [...(l.masks ?? []).filter((m) => m.id !== 'bars-frame'), { id: 'bars-frame', props: { path: { v: [[off[0] - W / 2, off[1] - H / 2], [off[0] + W / 2, off[1] - H / 2], [off[0] + W / 2, off[1] + H / 2], [off[0] - W / 2, off[1] + H / 2]], closed: true } } }],
  };
  return [{ op: 'replace', path: pointer('compositions', compId, 'layers', id), value: next }];
}

const pct = (v: number) => `${Math.round(v * 1000) / 10} %`;

const blackBarsTool: ToolType<{ layer?: string }> = {
  name: 'black-bars', title: 'Remove black bars',
  description: 'finds the black bars of a video (top and bottom, or the sides) on eight of its pictures, and enlarges the picture just enough to fill the layer without them; the layer keeps its place and outline',
  input: { type: 'object', properties: { layer: { type: 'string', title: 'Video', description: 'the selected video by default' } } },
  ai: { when: 'a video with black bands around its picture (a film in a wide format, a phone video in a wide frame)', avoid: 'a picture whose dark edges are part of the shot (a night scene, a vignette)' },
  async run(a, ctx) {
    const c = ctx.doc.compositions[ctx.compId], id = a.layer ?? ctx.selection.find((x) => c.layers[x]?.type === 'video');
    const l = id ? c.layers[id] : undefined;
    if (!id || !l || l.type !== 'video') throw new ToolError('needs-video', 'black-bars: choose a video');
    const asset = String(staticValue(l.props?.video) ?? '');
    const input = new Input({ source: new UrlSource(ctx.assetUrl(asset), { fetchFn: fetchVideoRange }), formats: ALL_FORMATS });
    let bars: Bars;
    try {
      const vt = await input.getPrimaryVideoTrack();
      if (!vt) throw noPicture();
      const start = Math.max(0, await vt.getFirstTimestamp()), length = Math.max(0.1, (await input.computeDuration()) - start);
      const times = Array.from({ length: 8 }, (_, i) => start + (length * (i + 0.5)) / 8);
      bars = blackBars((await readLooks(ctx, vt, times)).frames);
    } finally { input.dispose(); }
    const ops = barsOps(ctx.doc, ctx.compId, id, bars);
    if (!ops.length) return { text: `No black bars found on "${id}" (top ${pct(bars.top)}, bottom ${pct(bars.bottom)}, left ${pct(bars.left)}, right ${pct(bars.right)}), or the layer is turned: nothing changed.`, notice: t('bars.none') };
    return { ops, label: t('bars.done'), notice: t('bars.done'), text: `Black bars of "${id}" taken away (top ${pct(bars.top)}, bottom ${pct(bars.bottom)}, left ${pct(bars.left)}, right ${pct(bars.right)}): the picture enlarged to fill the layer, its outline kept by the mask "bars-frame".` };
  },
};

export const BLACK_BARS_TOOLS: ToolType[] = [blackBarsTool as unknown as ToolType];
