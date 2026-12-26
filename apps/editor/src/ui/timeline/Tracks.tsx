// The header of a lane of a sequence, in the timeline's names column: its name
// (double click to rename), and what it switches: lock, picture, sound, solo,
// magnetism; the menu adds and removes tracks and sets the lane's height.

import { closeGapsOps } from '../../blade.ts';
import { useState } from 'preact/hooks';
import { addAdjustmentOps, type Composition, type SequenceTrack } from '@tramme/core';
import { commit, S, select } from '../../state.ts';
import { m, t } from '../../i18n/index.ts';
import { Icon, kindColor, kindIcon } from '../icons.tsx';
import { openMenu, type MenuItem } from '../controls.tsx';
import { everyCutItems } from './transition-actions.ts';
import { LABEL_COLOURS, LABEL_COLOUR_NAMES } from '../../label-colours.ts';
import { openTextBox } from '../LayerNote.tsx';
import { addTrackOps, clipsOn, removeTrackOps, renameFolderOps, soloOf, trackChangeOps, type TrackChange } from './tracks.ts';

/** lane heights the menu offers, px */
export const LANE_HEIGHTS: [string, number][] = [[m('timeline.laneSmall'), 28], [m('timeline.laneMedium'), 44], [m('timeline.laneLarge'), 72]];
export const laneHeight = (track: SequenceTrack) => track.height ?? (track.kind === 'audio' ? 36 : 44);

const label = (track: SequenceTrack) => track.name || track.id;

/** a track's switches written to the document, one undo each */
export const changeTrack = (compId: string, track: SequenceTrack, change: TrackChange, what: string) =>
  commit(what, trackChangeOps(S.doc.peek().compositions[compId], compId, track.id, change));

/** an adjustment clip at the playhead, on this track when it is free there, else on a new track above the others */
export function addAdjustment(compId: string, trackId: string | null) {
  const r = addAdjustmentOps(S.doc.peek(), compId, trackId, S.time.peek(), Math.min(5, Math.max(0.5, S.doc.peek().compositions[compId].duration - S.time.peek())));
  if (r && commit(t('timeline.addAdjustment'), r.ops)) select([r.id]);
}

/** the menu of a lane (right click on its header or the add button) */
export function trackMenu(e: { clientX: number; clientY: number } | DOMRect, compId: string, c: Composition, track?: SequenceTrack) {
  const add = (kind: 'video' | 'audio') => commit(kind === 'video' ? t('timeline.addVideoTrack') : t('timeline.addSoundTrack'), addTrackOps(S.doc.peek().compositions[compId], compId, kind).ops);
  const items: MenuItem[] = [];
  if (track) {
    items.push(
      { label: t('timeline.renameTrack'), icon: 'edit', onClick: () => document.querySelector<HTMLElement>(`[data-track-name="${track.id}"]`)?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })) },
      ...LANE_HEIGHTS.map(([key, h]): MenuItem => ({ label: t(key), check: laneHeight(track) === h, onClick: () => changeTrack(compId, track, { height: h }, t('timeline.laneHeight')) })),
      // the lane in a folder of lanes, or out of it (plan L9.3)
      { label: track.folder ? t('tidy.renameFolder') : t('tidy.toFolder'), icon: 'folder', onClick: () => openTextBox(e instanceof DOMRect ? { clientX: e.left, clientY: e.bottom } : e, {
        title: track.folder ? t('tidy.renameFolder') : t('tidy.toFolder'), value: track.folder ?? t('tidy.folderName'),
        done: (name) => {
          if (!name.trim()) return;
          if (track.folder) commit(t('tidy.renameFolder'), renameFolderOps(S.doc.peek().compositions[compId], compId, track.folder, name));
          else changeTrack(compId, track, { folder: name }, t('tidy.toFolder'));
        },
      }) },
      ...(track.folder ? [{ label: t('tidy.outOfFolder'), onClick: () => changeTrack(compId, track, { folder: '' }, t('tidy.outOfFolder')) } as MenuItem] : []),
      // the lane's colour label (plan L9)
      { section: t('tidy.colour') },
      ...LABEL_COLOURS.map((col, i): MenuItem => ({ label: t(LABEL_COLOUR_NAMES[i]), check: track.color === col, onClick: () => changeTrack(compId, track, { color: col }, t('tidy.colour')) })),
      ...(track.color ? [{ label: t('tidy.noColour'), onClick: () => changeTrack(compId, track, { color: '' }, t('tidy.colour')) }] : []),
      'sep',
      // its gaps closed, the clips linked to it following (plan L17.3)
      { label: t('timeline.closeTrackGaps'), icon: 'collapse', disabled: !closeGapsOps(S.doc.peek(), compId, track.id).length, onClick: () => commit(t('timeline.closeTrackGaps'), closeGapsOps(S.doc.peek(), compId, track.id)) },
      // the transitions of every cut of the track at once (plan G4)
      ...(track.kind === 'video' ? [...everyCutItems(clipsOn(c, track.id), e instanceof DOMRect ? { clientX: e.left, clientY: e.bottom } : e), 'sep' as const] : []),
    );
  }
  items.push(
    { label: t('timeline.addAdjustment'), icon: 'effects', detail: t('timeline.adjustmentHint'), disabled: track?.kind === 'audio', onClick: () => addAdjustment(compId, track?.kind === 'video' ? track.id : null) },
    'sep',
    { label: t('timeline.addVideoTrack'), icon: 'plus', onClick: () => add('video') },
    { label: t('timeline.addSoundTrack'), icon: 'plus', onClick: () => add('audio') },
  );
  if (track) {
    const empty = !clipsOn(c, track.id).length;
    items.push('sep', { label: t('timeline.removeTrack'), icon: 'trash', danger: true, disabled: !empty, detail: empty ? undefined : t('timeline.trackNotEmpty'), onClick: () => commit(t('timeline.removeTrack'), removeTrackOps(S.doc.peek(), compId, track.id)) });
  }
  openMenu(e, items);
}

export function TrackHeader({ compId, c, track, drawing = false, onDraw }: { compId: string; c: Composition; track: SequenceTrack; drawing?: boolean; onDraw?: () => void }) {
  const [text, setText] = useState<string | null>(null);
  const audio = track.kind === 'audio', ids = clipsOn(c, track.id), soloed = ids.length > 0 && ids.every((id) => S.solo.value.has(id));
  const toggle = (key: keyof TrackChange, what: string) => (e: Event) => { e.stopPropagation(); changeTrack(compId, track, { [key]: !track[key as 'locked'] } as TrackChange, what); };
  return (
    <div class={`tl-name track${track.locked ? ' locked' : ''}${track.color ? ' labelled' : ''}`} style={{ height: laneHeight(track) - 2, ...(track.color ? { '--lc': track.color } : {}) }} data-track-header={track.id}
      onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); trackMenu(e, compId, c, track); }}>
      <span class="kind" style={{ color: kindColor(track.kind) }}><Icon name={kindIcon(track.kind)} size={12} /></span>
      {text === null
        ? <span class="name" data-track-name={track.id} title={t('timeline.renameTrackHint')} onDblClick={() => setText(label(track))}>{label(track)}</span>
        : <input class="name-input" value={text} autoFocus
            onInput={(e) => setText((e.target as HTMLInputElement).value)}
            onBlur={() => { if (text !== label(track)) changeTrack(compId, track, { name: text === track.id ? '' : text }, t('timeline.renameTrack')); setText(null); }}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setText(null); e.stopPropagation(); }} />}
      {!audio && <button class={`tbtn${track.magnetic ? ' on' : ''}`} title={t('timeline.magnetic')} onClick={toggle('magnetic', t('timeline.magnetic'))}><Icon name="magnet" size={12} /></button>}
      {audio && !track.bus && <button class={`tbtn${drawing ? ' on' : ''}`} type="button" title={t('timeline.drawVolumeDip')} aria-label={t('timeline.drawVolumeDip')} aria-pressed={drawing} disabled={track.locked} onClick={(e) => { e.stopPropagation(); onDraw?.(); }}>D</button>}
      {!audio && <button class={`tbtn${track.hidden ? ' on' : ''}`} title={track.hidden ? t('common.show') : t('common.hide')} onClick={toggle('hidden', t('panel.visibility'))}><Icon name={track.hidden ? 'eyeOff' : 'eye'} size={12} /></button>}
      <button class={`tbtn${track.muted ? ' on' : ''}`} title={track.muted ? t('timeline.unmuteTrack') : t('timeline.muteTrack')} onClick={toggle('muted', t('timeline.muteTrack'))}><Icon name="audio" size={12} /></button>
      {audio && <button class={`solo${soloed ? ' on' : ''}`} title={soloed ? t('timeline.soloOff') : t('timeline.solo')} onClick={(e) => { e.stopPropagation(); S.solo.value = soloOf(c, track.id, S.solo.value); }}>S</button>}
      <button class={`tbtn${track.locked ? ' on' : ''}`} title={track.locked ? t('timeline.unlockTrack') : t('timeline.lockTrack')} onClick={toggle('locked', t('timeline.lockTrack'))}><Icon name={track.locked ? 'lock' : 'unlock'} size={12} /></button>
    </div>
  );
}
