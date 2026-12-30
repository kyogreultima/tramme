// A recording laid on the timeline (plan N11): the screen, the camera, or both at once, recorded side by side and
// placed at the playhead. Both: the screen fills the frame and the camera sits over it in a corner (a picture in the
// picture), each on its own track in a sequence, timed by when each recorder started, so the two stay in step.
// The screencast and walkthrough packs take the screen clip as it is.

import { pointer, type Composition, type Layer, type Op, type TrammeDoc } from '@tramme/core';
import { freshId } from './model.ts';

export type RecordSource = 'camera' | 'screen' | 'both';

export interface Recorded { asset: string; layer: Layer; duration: number; started: number }

/** a camera in a corner: about a quarter of the frame's width, its own proportions kept, a little in from the bottom right */
export function cornerOf(c: Pick<Composition, 'width' | 'height'>, size: [number, number]): { position: [number, number]; scale: [number, number] } {
  const k = +((c.width * 0.26) / Math.max(1, size[0])).toFixed(4), w = size[0] * k, h = size[1] * k, m = Math.round(Math.min(c.width, c.height) * 0.04);
  return { position: [Math.round(c.width - m - w / 2), Math.round(c.height - m - h / 2)], scale: [k, k] };
}

/**
 * The layers of a recording, at `at`: the screen (or the camera alone) filling the frame, and with both the camera
 * in a corner over it, started as much later as its recorder started later. In a sequence each goes on a video track
 * of its own, the tracks made when there are too few.
 */
export function recordingOps(doc: TrammeDoc, compId: string, at: number, screen: Recorded | null, camera: Recorded | null): { ops: Op[]; ids: string[] } {
  const c = doc.compositions[compId], ops: Op[] = [], ids: string[] = [], ends: number[] = [], taken: Record<string, unknown> = { ...c.layers };
  const first = screen ?? camera;
  if (!first) return { ops, ids };
  const t0 = Math.min(screen?.started ?? Infinity, camera?.started ?? Infinity);
  // the video tracks, bottom to top, one more made for each missing
  let tracks = c.tracks ? [...c.tracks] : null;
  const lanes: string[] = [];
  if (tracks) {
    const videos = tracks.filter((x) => x.kind === 'video' && !x.locked).map((x) => x.id), want = screen && camera ? 2 : 1;
    while (videos.length < want) {
      const id = freshId(Object.fromEntries(tracks.map((x) => [x.id, 1])), `V${videos.length + 1}`);
      tracks = [...tracks.filter((x) => x.kind === 'video'), { id, kind: 'video' as const }, ...tracks.filter((x) => x.kind !== 'video')];
      videos.push(id);
    }
    lanes.push(...videos.slice(0, want));
    if (tracks.length !== c.tracks!.length) ops.push({ op: 'replace', path: pointer('compositions', compId, 'tracks'), value: tracks });
  }
  const lay = (r: Recorded, pip: boolean, lane?: string) => {
    const id = freshId(taken, r.asset.replace(/[^a-z0-9]+/gi, '-').slice(0, 24) || 'take');
    taken[id] = 1;
    const start = +(at + (r.started - t0) / 1000).toFixed(3), size = (r.layer.props?.size as [number, number] | undefined) ?? [c.width, c.height];
    const layer: Layer = {
      ...r.layer, in: start, out: +(start + r.duration).toFixed(3), ...(lane ? { track: lane } : {}),
      ...(pip ? { transform: { ...(r.layer.transform ?? {}), ...cornerOf(c, size) } } : {}),
    };
    ops.push({ op: 'add', path: pointer('compositions', compId, 'layers', id), value: layer }, { op: 'add', path: pointer('compositions', compId, 'order', '-'), value: id });
    ids.push(id); ends.push(layer.out!);
  };
  lay(first, false, lanes[0]);
  if (screen && camera) lay(camera, true, lanes[1]);
  // the composition long enough to hold them
  const end = Math.max(...ends);
  if (end > c.duration) ops.push({ op: 'replace', path: pointer('compositions', compId, 'duration'), value: +end.toFixed(3) });
  return { ops, ids };
}
