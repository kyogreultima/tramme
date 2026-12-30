// A recording's files laid on the timeline at the playhead (plan N11): each read for its layer and its length,
// then placed in step by recordingOps.

import { commit, S, select } from '../state.ts';
import { t } from '../i18n/index.ts';
import { recordingOps, type Recorded } from '../recording.ts';
import { assetLayer } from './LeftPanel.tsx';

/** the screen and the camera just recorded (their assets and when each recorder began) put on the timeline, one undo */
export async function layRecording(parts: { part: 'camera' | 'screen'; asset: string; started: number }[]): Promise<boolean> {
  const read = async (p: (typeof parts)[number] | undefined): Promise<Recorded | null> => {
    const a = p && S.doc.peek().assets[p.asset];
    const built = a ? await assetLayer(p!.asset, a) : null;
    if (!p || !built) return null;
    return { asset: p.asset, layer: built.layer, duration: (built.layer.out ?? 0) - (built.layer.in ?? 0), started: p.started };
  };
  const screen = await read(parts.find((p) => p.part === 'screen')), camera = await read(parts.find((p) => p.part === 'camera'));
  const { ops, ids } = recordingOps(S.doc.peek(), S.compId.peek(), S.time.peek(), screen, camera);
  if (!ops.length || !commit(t('prompter.laid'), ops)) return false;
  select(ids);
  return true;
}
