// The video and sound a web scene names with <video> and <audio> elements, read the same way by the command line and
// the editor (plan N17.1): which local files, from when, muted or not; and the sound of each added to the film as an
// ordinary audio layer, so the mixer treats it like any other sound. How long a file lasts and whether it has sound is
// asked of whoever reads files there (ffmpeg on the command line, the browser's reader in the editor).

import type { TrammeDoc } from '@tramme/core/types';
import { isAssetFile } from './scene-css.ts';

export interface SceneMedia {
  /** the order among the scene's <video> and <audio> elements */
  index: number;
  tag: 'video' | 'audio';
  /** the project path of the file */
  path: string;
  /** when it begins in the scene (data-start, s) */
  start: number;
  muted: boolean;
}

export const TAG = /<(video|audio)\b[^>]*>/gi;
const attr = (tag: string, name: string) => {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  return m ? (m[1] ?? m[2] ?? m[3]) : null;
};

/** the media of a scene page: local files of the scene folder or of assets/, in page order */
export function scanSceneMedia(html: string, folder: string): SceneMedia[] {
  const out: SceneMedia[] = [];
  let index = -1;
  for (const m of html.matchAll(TAG)) {
    index++;
    const src = attr(m[0], 'src');
    if (!src || /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(src)) continue;
    let decoded: string;
    try { decoded = decodeURIComponent(src.split(/[?#]/)[0]); } catch { continue; }
    const parts = decoded.startsWith('/') ? decoded.slice(1).split('/') : `${folder}/${decoded}`.split('/');
    const resolved: string[] = [];
    for (const part of parts) { if (part === '' || part === '.') continue; if (part === '..') resolved.pop(); else resolved.push(part); }
    const file = resolved.join('/');
    if (!file.startsWith(`${folder}/`) && !isAssetFile(file)) continue;
    const start = Number(attr(m[0], 'data-start') ?? 0);
    out.push({ index, tag: m[1].toLowerCase() as 'video' | 'audio', path: file, start: Number.isFinite(start) && start >= 0 ? start : 0, muted: /\smuted(\s|=|>|\/)/i.test(m[0]) });
  }
  return out;
}

/** what a file holds, as the reader of the place says */
export interface SoundProbe { audio: boolean; duration: number }

/**
 * The sound of a scene's media added to the film, beside the scene's layer: an asset and an audio layer for each
 * medium that is not muted and has sound, from where the scene starts it (the layer's in point plus its data-start),
 * cut at the film's end.
 */
export async function addSceneSounds(doc: TrammeDoc, compId: string, layerId: string, key: string, folder: string, html: string, probe: (path: string) => Promise<SoundProbe>): Promise<number> {
  const comp = doc.compositions[compId], from = comp.layers[layerId]?.in ?? 0;
  let added = 0;
  for (const item of scanSceneMedia(html, folder).filter((m) => !m.muted)) {
    const info = await probe(item.path);
    const begin = from + item.start, end = Math.min(comp.duration, begin + info.duration);
    if (!info.audio || end <= begin) continue;
    const assetId = `webscene-media-${key}-${item.index}`;
    doc.assets[assetId] = { type: item.tag === 'video' ? 'video' : 'audio', src: item.path } as never;
    comp.layers[`${assetId}-sound`] = { type: 'audio', name: `Sound of ${folder}`, in: begin, out: end, props: { audio: assetId, start: 0 } } as never;
    comp.order.unshift(`${assetId}-sound`);
    added++;
  }
  return added;
}
