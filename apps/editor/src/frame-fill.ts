// A picture, a video or a composition dropped on a mockup frame (plan F10.2): it covers the frame's screen.
// The frame's own pack does it (the device-screen tool, given the frame and the fill): a frame drawn whole
// becomes, where it stands, its under part, its screen, the content the screen clips and its over part; a frame
// already built that way has what its screen showed replaced.

import type { Composition, Op, Registry, ToolContext, TrammeDoc } from '@tramme/core';

/** the frame a layer is or belongs to (a device layer, or a layer inside a group that holds one): the id to give the tool; null when none */
export function frameUnder(comp: Composition | undefined, id: string | null): string | null {
  if (!comp || !id || !comp.layers[id]) return null;
  // up through the groups that hold it: one that holds a device layer is a frame built in parts
  for (let at: string | undefined = id; at; ) {
    const l = comp.layers[at];
    if (l?.type === 'group' && (l.children ?? []).some((k) => comp.layers[k]?.type === 'ui.device')) return at;
    at = Object.keys(comp.layers).find((g) => comp.layers[g].children?.includes(at!));
  }
  // else a device layer drawn whole
  return comp.layers[id].type === 'ui.device' ? id : null;
}

/** what can cover a screen: an image or a video of the project, or another of its compositions */
export const fillsScreen = (doc: TrammeDoc, compId: string, fill: string) => doc.assets[fill]?.type === 'image' || doc.assets[fill]?.type === 'video' || (!!doc.compositions[fill] && fill !== compId);

/** the operations that cover the frame's screen with the fill; null when the frame's pack is not there or the fill cannot */
export async function fillFrameOps(doc: TrammeDoc, compId: string, frame: string, fill: string, reg: Registry): Promise<{ ops: Op[]; label: string; select?: string[] } | null> {
  if (!reg.hasTool('device-screen') || !fillsScreen(doc, compId, fill)) return null;
  const r = await reg.tool('device-screen').tool.run({ frame, fill }, { doc, compId, time: 0, selection: [frame], registry: reg } as unknown as ToolContext) as { ops?: Op[]; label?: string; select?: string[] };
  return r?.ops?.length ? { ops: r.ops, label: r.label ?? fill, select: r.select } : null;
}
