// Transport and timeline: one row per layer (its clip from in to out, its
// keyframes summarised), expandable into one row per animated property.
// Clips move and trim, keyframes select and drag, all snapped to frames.
// A transition is put on a cut from a clip's menu; its band over the start of
// the incoming clip drags its length.

import { effect, signal } from '@preact/signals';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { chapterList, chaptersOf, type ColorSpace, type Composition, cutsOf, FADE_CURVES, type FadeCurve, getAt, isLocked, type Keyframe, type Layer, layerActive, type Marker, type Op, pointer, type Prop, propKind, rateLabel, rippleTrimOps, rollOps, type SequenceTrack, slideOps, slipOps, staticValue, type TextAnimator, toSequenceOps } from '@tramme/core';
import { animatorBands, animatorsOp, movedAnimators, type AnimatorBand } from '../animator-bands.ts';
import { TEXT_ANIMATION_NAMES } from '../text-animation-names.ts';
import { clickSelect, comp, commit, draft, cancelDraft, S, select, selectAll, setTime, frameStep, toast, toggleFold, uiTime, viewDoc } from '../state.ts';
import { lockOps } from '../layer-ops.ts';
import { refuseLocked } from './layer-actions.ts';
import { enterWatch } from './WatchMode.tsx';
import { LOOP_MODES, LOOP_WHERES, loopGhosts, loopOf, setLoopOps, type Loop, type LoopMode, type LoopWhere } from '../loops.ts';
import { commandItem, runCommand, toggleRecord } from './command-actions.ts';
import { listCommands } from '../ai/commands.ts';
import { runCommand as runToolCommand } from '../ai/conversation.ts';
import { FOLLOW_DEFAULTS, WHO, type FollowOptions, type Who } from '../subject-follow.ts';
import { alignKeysOps, copyKeys, groupKeys, keyClipboard, mirrorKeysOps, pasteKeysOps, reverseKeysOps, spreadKeysOps, stretchKeysOps, uselessKeysOps } from '../key-ops.ts';
import { addMarkerOps, animatedProps, contentEnd, crossfadeOps, flatTree, freshId, joinOps, keysOf, layerName, parentOf, parseTime, pointName, propPath, separateOps, rawProp, rulerLabel, shiftLayerOps, snap, splitLayerOps, subtree, timecode, topLayers, trimInOps, type TreeItem } from '../model.ts';
import { bandOf, longPress, noBrowserMenu, openMenu, Popover, Seg, useFit, useSize } from './controls.tsx';
import { VoiceoverPanel } from './VoiceoverPanel.tsx';
import { Icon, kindColor, kindIcon } from './icons.tsx';
import { assetData, fileLength, preview } from '../preview.ts';
import { Tabs } from './timeline/Tabs.tsx';
import { Mixer } from './Mixer.tsx';
import { recording, toggleVoiceover } from '../voiceover-run.ts';
import { PrompterButton } from './Prompter.tsx';
import { RecordScript, RecordSetup } from './RecordSetup.tsx';
import { VoiceScriptHost } from './VoiceScript.tsx';
import { clearRangeOps, setRangeOps } from '../exportspan.ts';
import { syncClips } from '../sync.ts';
import { makeMulticam } from './Multicam.tsx';
import { autoLooks, matchAllLooks, matchLooks } from '../looks-run.ts';
import { FILM_H, FILM_W, filmThumb, filmVersion } from '../filmstrip.ts';
import { GraphEditor } from './GraphEditor.tsx';
import { addLayerMenu, FoldButtons, openLayerMenu, ShyButton } from './LeftPanel.tsx';
import { withoutShy } from '../tidy.ts';
import { innerAt, ParentTime } from './InPlace.tsx';
import { timeCurveSamples } from '../nesting.ts';
import { freezeOps, hasSpeed, rampOps, readSpeed, reverseOps, speedOf, speedOps } from '../clip-speed.ts';
import { openTextBox } from './LayerNote.tsx';
import { followScroll, frameSpan, inWindow, selectionSpan, thinKeys, viewWindow, visibleRows, zoomKeeping } from '../timeline-view.ts';
import { clipMarks, drawSpectrogram, peaksOf, spectrogramOf, wavePath, wavesReady } from '../waveforms.ts';
import { m, t, tr } from '../i18n/index.ts';
import { choiceFits, choiceName, choiceOf, choiceOfWord, cutFraction, cutNear, loneTransitionOf, lonePlan, outgoingOf, withoutLoneOps, sameChoice, transitionChoices, transitionOf, transitionPlan, type TransitionChoice } from '../transitions.ts';
import { laneHeight, TrackHeader } from './timeline/Tracks.tsx';
import { VolumeBlocks } from './timeline/VolumeBlocks.tsx';
import { addTrackOps, clipsOn, laneOrder, laneRows } from './timeline/tracks.ts';
import { endMoveOps, withLinks } from './timeline/clipDrag.ts';
import { ASSET_MIME, COMP_MIME } from './timeline/assets-drag.ts';
import { placeAsset, placeComp } from './timeline/place.ts';
import { carriesFiles, draggedCount, dropHint, dropOnTrack, takeDrag } from './file-drop.tsx';
import { actsOnLayers, dropShelf, SHELF_MIME, shelfDragged, takeAtMoment } from './shelf-take.ts';
import { showLibrary } from './LeftPanel.tsx';
import { prefs, setPrefs } from '../settings.ts';
import { ROW_OF } from '../theme/pref.ts';
import { fadeCurveName, fadeCurveOf, fadeCurveOps, fadePath, overlapIn, toggleFadeOps } from '../fades.ts';
import { bladeOps, closeGapsOps, followingIds } from '../blade.ts';
import { BEAT_EVERY, musicBed, nearestBeat, type BeatEvery } from '../beat-grid.ts';
import { beatCache, beatsOf, snapSelectionToBeats } from './beat-actions.ts';
import { addClipMarkerOps, markerRows, removeMarkerOps, setMarkerOps } from '../markers.ts';
import { MarkerListButton, MarkerName, openMarkerList } from './MarkerList.tsx';
import { MusicFitHost } from './MusicFit.tsx';
import { LABEL_COLOURS, LABEL_COLOUR_NAMES } from '../label-colours.ts';
import { followsShots } from '../shot-motion.ts';
import { defaultTransition, everyCutItems, followShots, invisibleCut, makeDefault, removeTransitions, shortFilesChoice } from './timeline/transition-actions.ts';

export const pps = signal(0);              // pixels per second (0: fit)
/** what the commands and the zoom slider ask of the timeline shown (plan L10): a zoom keeping the playhead where it is, a span framed */
export const timelineControl: { zoom: (next: number) => void; frame: (a: number, b: number) => void } = { zoom: (next) => { pps.value = next; }, frame: () => {} };
const expanded = signal<Set<string>>(new Set());

const TRACK_PAD = 12;
/** how close (px) an edge comes to a target before it snaps on it */
const SNAP_PX = 8;

/** where moved edges snap: the start and end, the playhead, the markers, the edges of the clips not moving */
function snapTargets(c: Composition, moving: Set<string>, beats: readonly number[] = []): number[] {
  const ts = [0, c.duration, S.time.peek(), ...(c.markers ?? []).map((m) => m.t), ...beats];
  for (const [id, l] of Object.entries(c.layers)) if (!moving.has(id)) ts.push(l.in ?? 0, l.out ?? c.duration);
  return ts;
}

/** the shift putting the nearest edge on a target within `tol` seconds, and that target (null when none is close) */
function snapShift(edges: number[], targets: number[], tol: number): { d: number; at: number | null } {
  let best = tol, d = 0, at: number | null = null;
  for (const e of edges) for (const x of targets) if (Math.abs(x - e) < best) { best = Math.abs(x - e); d = x - e; at = x; }
  return { d, at };
}

/** timecode display isolated from Transport so playback updates don't re-render the whole bar 60×/s */
function TransportTimecode({ c }: { c: Composition }) {
  const now = S.time.value;
  const [text, setText] = useState<string | null>(null);
  const frames = Math.round(c.duration * c.fps);
  return (
    <div class="timecode">
      <input value={text ?? timecode(now, c.fps)} title={t('timeline.timeSFrame8')}
        onFocus={(e) => (e.target as HTMLInputElement).select()}
        onInput={(e) => setText((e.target as HTMLInputElement).value)}
        onBlur={() => { if (text !== null) { const v = parseTime(text, c.fps); if (v !== null) setTime(v); } setText(null); }}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') { if (e.key === 'Escape') setText(null); (e.target as HTMLInputElement).blur(); } }} />
      <span class="total">{t('common.frameDoneTotal', { done: Math.min(frames, Math.round(now * c.fps) + 1), total: frames })}<span class="fps"> · {t('common.nFps', { n: rateLabel(c.fps) })}</span></span>
    </div>
  );
}

// ── transport ────────────────────────────────────────────────
/** `simple`: the simple view's bar (plan S6.2): play, the ends, the loop, full screen, the time and a bar to move through the film */
export function Transport({ simple = false }: { simple?: boolean } = {}) {
  const c = comp.value, playing = S.playing.value;
  const [recordSetup, setRecordSetup] = useState<HTMLElement | null>(null);
  const [voiceover, setVoiceover] = useState<HTMLElement | null>(null);
  const tab = S.bottomTab.value;
  // the bar drops its least useful items while it is too narrow (atelier.css, "transport")
  const bar = useFit<HTMLDivElement>(9);
  if (simple) {
    return (
      <div class="transport simple-bar" data-tour="transport" onContextMenu={noBrowserMenu}>
        <div class="controls">
          <button class="icon-btn" data-step="start" title={t('timeline.startHome')} onClick={() => setTime(0)}><Icon name="start" /></button>
          <button class="icon-btn play" title={t('timeline.playSpace')} onClick={() => { S.playing.value = !playing; }}><Icon name={playing ? 'pause' : 'play'} /></button>
          <button class="icon-btn" data-step="end" title={t('timeline.endEnd')} onClick={() => setTime(c.duration)}><Icon name="end" /></button>
          <button class={`icon-btn${S.loop.value ? ' on' : ''}`} title={t('timeline.loop')} aria-pressed={S.loop.value} onClick={() => { S.loop.value = !S.loop.peek(); }}><Icon name="loop" /></button>
          <button class="icon-btn" data-watch title={t('watch.open')} aria-label={t('watch.open')} onClick={() => { void enterWatch(); }}><Icon name="expand" /></button>
        </div>
        <TransportTimecode c={c} />
        <input class="simple-scrub" type="range" min={0} max={c.duration} step={1 / c.fps} value={S.time.value} aria-label={t('timeline.time')}
          onInput={(e) => { S.playing.value = false; setTime(Number((e.target as HTMLInputElement).value)); }} />
      </div>
    );
  }
  return (
    <div class="transport" ref={bar} data-tour="transport" onContextMenu={noBrowserMenu}>
      <div class="controls">
        <button class="icon-btn" data-step="start" title={t('timeline.startHome')} onClick={() => setTime(0)}><Icon name="start" /></button>
        <button class="icon-btn" title={t('timeline.previousFrame')} onClick={() => frameStep(-1)}><Icon name="prev" /></button>
        <button class="icon-btn play" title={t('timeline.playSpace')} onClick={() => { S.playing.value = !playing; }}><Icon name={playing ? 'pause' : 'play'} /></button>
        {playing && S.playRate.value !== 1 && <span class="play-rate mono" data-play-rate={S.playRate.value} title={t('timeline.playRate')}>{S.playRate.value < 0 ? '−' : ''}{Math.abs(S.playRate.value)}×</span>}
        <button class="icon-btn" title={t('timeline.nextFrame')} onClick={() => frameStep(1)}><Icon name="next" /></button>
        <button class="icon-btn" data-step="end" title={t('timeline.endEnd')} onClick={() => setTime(c.duration)}><Icon name="end" /></button>
        <button class={`icon-btn${S.loop.value ? ' on' : ''}${S.loopRange.value ? ' range' : ''}`} data-loop-range={S.loopRange.value ? 'on' : undefined} title={S.loopRange.value ? t('timeline.loopingPart') : t('timeline.loop')}
          onClick={() => { if (S.loopRange.peek()) S.loopRange.value = null; else S.loop.value = !S.loop.value; }}
          onContextMenu={(e) => { e.preventDefault(); openMenu(e, [{ label: S.loopRange.peek() ? t('timeline.loopWhole') : t('timeline.loopSelection'), icon: 'loop', onClick: () => runCommand('loopSelection') }]); }}><Icon name="loop" /></button>
        <button class={`icon-btn record-keys${S.recording.value ? ' on' : ''}`} data-record aria-pressed={S.recording.value} title={t('record.hint')} onClick={() => toggleRecord()}><Icon name="keyframe" /></button>
        <button class="icon-btn" data-watch title={t('watch.open')} aria-label={t('watch.open')} onClick={() => { void enterWatch(); }}><Icon name="expand" /></button>
        <button class={`icon-btn rec${recording.value ? ' on' : ''}`} data-tour="record" title={t('timeline.recordHint')} aria-label={t('timeline.recordVoiceover')} onClick={() => { void toggleVoiceover(); }}
          onContextMenu={(e) => { e.preventDefault(); setRecordSetup(recordSetup ? null : (e.currentTarget as HTMLElement)); }}><Icon name="mic" /></button>
        <button class={`icon-btn record-setup-btn${recordSetup ? ' on' : ''}`} data-record-setup-open title={t('recordSetup.open')} aria-label={t('recordSetup.open')} onClick={(e) => setRecordSetup(recordSetup ? null : (e.currentTarget as HTMLElement))}><Icon name="chevronDown" size={12} /></button>
        {recordSetup && <Popover anchor={recordSetup} onClose={() => setRecordSetup(null)} class="record-setup-pop"><RecordSetup /></Popover>}
        <RecordScript />
        <VoiceScriptHost />
        <button class={`icon-btn${voiceover ? ' on' : ''}`} title={t('voiceover.open')} aria-label={t('voiceover.open')} onClick={(e) => setVoiceover(voiceover ? null : (e.currentTarget as HTMLElement))}><Icon name="chat" /></button>
        <PrompterButton />
        {voiceover && <Popover anchor={voiceover} onClose={() => setVoiceover(null)} class="voiceover-pop"><VoiceoverPanel onDone={() => setVoiceover(null)} /></Popover>}
        {recording.value && <span class="rec-state mono">{recording.value.stage === 'count' ? t('timeline.countIn', { n: recording.value.n }) : recording.value.stage === 'record' ? t('timeline.recordingNow') : t('timeline.savingTake')}</span>}
      </div>
      <Tabs />
      <TransportTimecode c={c} />
      <ParentTime />
      <span class="grow" />
      <Seg value={tab} role="tablist"
        options={[
          { value: 'timeline', label: t('common.timeline'), icon: 'timeline', tour: 'bottom-tab-timeline' },
          { value: 'graph', label: t('common.curves'), icon: 'curve', tour: 'bottom-tab-graph' },
          ...(c.tracks?.some((x) => x.kind === 'audio') || tab === 'mixer' ? [{ value: 'mixer', label: t('timeline.mixer'), icon: 'sliders', tour: 'bottom-tab-mixer' }] : []),
        ]}
        onChange={(v) => { S.bottomTab.value = v as 'timeline' | 'graph' | 'mixer'; }} />
      <BeatGridButton />
      <div class="tl-zoom" title={t('timeline.timelineZoomCtrlWheel')}>
        <Icon name="minus" size={12} />
        <input type="range" min={0} max={100} value={zoomToSlider(c)} onInput={(e) => { timelineControl.zoom(sliderToZoom(c, Number((e.target as HTMLInputElement).value))); }} />
        <Icon name="plus" size={12} />
      </div>
      <span class="render-ms faint mono" style={{ fontSize: 10.5, minWidth: 54, textAlign: 'right' }} title={t('timeline.lastRenderTime')}>{preview.lastMs ? `${preview.lastMs.toFixed(0)} ms` : ''}</span>
    </div>
  );
}

let fitPps = 100;
const zoomToSlider = (c: Composition) => { const z = pps.value || fitPps; return Math.round((Math.log(z / fitPps) / Math.log(c.fps * 40 / fitPps)) * 100) || 0; };
const sliderToZoom = (c: Composition, s: number) => (s <= 0 ? 0 : fitPps * Math.pow(c.fps * 40 / fitPps, s / 100));

// ── timeline ─────────────────────────────────────────────────
interface Row { kind: 'layer'; item: TreeItem }
interface PropRowT { kind: 'prop'; item: TreeItem; name: string; keys: Keyframe[] }
/** a lane of a sequence: its clips side by side in one row */
interface TrackRowT { kind: 'track'; track: SequenceTrack; ids: string[] }
/** the header of a folder of lanes (plan L9.3) */
interface FolderRowT { kind: 'folder'; name: string; tracks: SequenceTrack[]; folded: boolean }
type AnyRow = Row | PropRowT | TrackRowT | FolderRowT;
/** the height of a folder's header in the timeline (px) */
const FOLDER_H = 22;
/** a row's height, the same in the names and the tracks (plan L19: the rows away from the view are not drawn) */
const SUB_H = 22;
/** a layer's row as the stylesheet draws it (--row), tighter in the compact density (plan S11.2) */
const rowStep = (r: AnyRow): number => (r.kind === 'folder' ? FOLDER_H : r.kind === 'track' ? laneHeight(r.track) : r.kind === 'prop' ? SUB_H : ROW_OF[prefs.value.density]);
/** the folders of lanes folded, by name */
const foldedFolders = signal<Set<string>>(new Set());

const PROP_LABEL: Record<string, string> = { 'transform.position': m('timeline.position'), 'transform.scale': m('timeline.scale'), 'transform.rotation': m('timeline.rotation'), 'transform.opacity': m('timeline.opacity'), 'transform.anchor': m('timeline.anchor') };
const AXIS_LABEL = { x: m('axes.x'), y: m('axes.y') };
export function propLabel(type: string, name: string): string {
  // one axis of a point that moves on its own (plan L13)
  const axis = /:(x|y)$/.exec(name);
  if (axis) return `${propLabel(type, name.slice(0, -2))} ${t(AXIS_LABEL[axis[1] as 'x' | 'y'])}`;
  if (PROP_LABEL[name]) return t(PROP_LABEL[name]);
  const reg = S.registry.peek();
  return tr(reg.hasNode(type) ? reg.node(type).props[name]?.label : undefined) || name;
}

function rulerStep(pxPerSec: number, fps: number): [number, number] {
  const steps = [1 / fps, 2 / fps, 5 / fps, 0.5, 1, 2, 5, 10, 30, 60];
  const major = steps.find((s) => s * pxPerSec >= 70) ?? 60;
  const minor = steps.slice().reverse().find((s) => s < major && s * pxPerSec >= 8 && Math.abs(major / s - Math.round(major / s)) < 1e-6) ?? major;
  return [major, minor];
}

export function Timeline() {
  const c = comp.value, doc = viewDoc.value, now = uiTime.value, compId = S.compId.value;
  const tracks = useRef<HTMLDivElement>(null);
  const names = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [scroll, setScroll] = useState(0);
  // where the blade would cut, under the pointer (plan L17)
  const [bladeT, setBladeT] = useState<number | null>(null);
  // C over the timeline takes the blade, C again or Escape puts it down
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable) return;
      if (e.key === 'Escape' && S.timelineTool.peek() === 'blade') { e.preventDefault(); S.timelineTool.value = 'select'; setBladeT(null); return; }
      if (!S.overTimeline.peek() || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'c') return;
      e.preventDefault(); e.stopPropagation();
      S.timelineTool.value = S.timelineTool.peek() === 'blade' ? 'select' : 'blade';
      if (S.timelineTool.peek() !== 'blade') setBladeT(null);
    };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, []);
  const [namesW, namesHandle] = useSize('tl.names', 220, 140, 420);
  // the tracks' height and vertical scroll: only the rows near the view are drawn (plan L19)
  const [viewH, setViewH] = useState(400), [scrollTop, setScrollTop] = useState(0);
  useLayoutEffect(() => {
    const ro = new ResizeObserver(([e]) => { setWidth(e.contentRect.width); setViewH(e.contentRect.height); });
    ro.observe(tracks.current!);
    return () => ro.disconnect();
  }, []);
  fitPps = Math.max(1, (width - TRACK_PAD * 2) / c.duration);
  const k = pps.value || fitPps;
  // the view's numbers for the zoom, the framing and the following below, read when they act (plan L10)
  const view = useRef({ k, scroll, width }), pendingScroll = useRef<number | null>(null);
  view.current = { k, scroll, width };
  // a scroll asked with a new zoom lands once the tracks have their new width
  useLayoutEffect(() => {
    if (pendingScroll.current === null || !tracks.current) return;
    tracks.current.scrollLeft = pendingScroll.current;
    pendingScroll.current = null;
  });
  useLayoutEffect(() => {
    timelineControl.zoom = (next) => {
      const v = view.current, at = S.time.peek(), x = TRACK_PAD + at * v.k - v.scroll;
      const screenX = x >= 0 && x <= v.width ? x : v.width / 2;
      pendingScroll.current = zoomKeeping(at, screenX, next || fitPps, TRACK_PAD);
      if (pps.peek() === next && tracks.current) { tracks.current.scrollLeft = pendingScroll.current; pendingScroll.current = null; }
      pps.value = next;
    };
    timelineControl.frame = (a, b) => {
      const v = view.current, f = frameSpan(a, b, v.width, TRACK_PAD, comp.peek().fps * 40);
      const next = f.pps <= fitPps * 1.001 ? 0 : f.pps;
      pendingScroll.current = f.scroll;
      if (pps.peek() === next && tracks.current) { tracks.current.scrollLeft = f.scroll; pendingScroll.current = null; }
      pps.value = next;
    };
    return () => { timelineControl.zoom = (next) => { pps.value = next; }; timelineControl.frame = () => {}; };
  }, []);
  // while playing, the view follows the playhead: a page at a time or continuously (plan L10)
  useEffect(() => effect(() => {
    const now = S.time.value, mode = prefs.value.timelineFollow;
    if (!S.playing.value || !tracks.current) return;
    const v = view.current, to = followScroll(mode, TRACK_PAD + now * v.k, tracks.current.scrollLeft, v.width);
    if (to !== null) tracks.current.scrollLeft = to;
  }), []);
  const X = (time: number) => TRACK_PAD + time * k;
  const T = (x: number) => (x - TRACK_PAD) / k;
  const total = X(c.duration) + TRACK_PAD;

  const rows: AnyRow[] = [];
  // a sequence: its layers without a track first (titles, shapes), then its lanes, the picture tracks top first, the sound tracks last
  const lanes = c.tracks ? laneOrder(c) : [];
  const videoLanes = lanes.filter((l) => l.kind === 'video'), audioLanes = lanes.filter((l) => l.kind === 'audio');
  for (const item of withoutShy(flatTree(c, S.collapsed.value), S.hideShy.value)) {
    if (item.layer.track && lanes.length) continue;
    rows.push({ kind: 'layer', item });
    if (expanded.value.has(item.id)) for (const [name, keys] of animatedProps(item.layer)) rows.push({ kind: 'prop', item, name, keys });
  }
  if (lanes.length) {
    const at = rows.length;
    const toRows = (ls: SequenceTrack[]) => laneRows(ls, foldedFolders.value).map((x): AnyRow => (x.kind === 'track' ? { kind: 'track', track: x.track, ids: clipsOn(c, x.track.id) } : x));
    rows.splice(at, 0, ...toRows(videoLanes));
    rows.push(...toRows(audioLanes));
  }
  const sel = S.selection.value, keySel = S.keys.value;
  const fps = c.fps;
  const order = rows.flatMap((r) => (r.kind === 'layer' ? [r.item.id] : r.kind === 'track' ? r.ids : []));
  // what is drawn (plan L19): the rows near the view, the clips and keys near the time on screen, keys a few pixels apart
  const win = visibleRows(rows.map(rowStep), scrollTop, viewH);
  const shownRows = rows.slice(win.from, win.to);
  const margin = Math.max(2, 300 / k), viewT0 = (scroll - TRACK_PAD) / k - margin, viewT1 = (scroll + width - TRACK_PAD) / k + margin;
  const [snapAt, setSnapAt] = useState<number | null>(null);
  // the marker being renamed in place: its clip (empty: the composition's) and its id (plan L8)
  const [renaming, setRenaming] = useState<string | null>(null);
  // the music's beats; keys and cuts snap on them while the beat grid is on (plan L7)
  const beats = useBeats(compId, prefs.value.beatGrid || 1), snapBeats = prefs.value.beatGrid ? beats : [];
  /** the lane an asset of the media panel is being dragged over */
  const [dropLane, setDropLane] = useState<string | null>(null);
  const [drawVolume, setDrawVolume] = useState<string | null>(null);
  const [band, setBand] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  // ── interactions ───────────────────────────────────────────
  const scrubFrom = (e: PointerEvent) => {
    // the right button opens the ruler's menu, it does not move the playhead
    if (e.button !== 0) return;
    const r = tracks.current!.getBoundingClientRect();
    const at = (ev: PointerEvent) => setTime(snap(T(ev.clientX - r.left + tracks.current!.scrollLeft), fps));
    at(e);
    S.playing.value = false;
    const move = (ev: PointerEvent) => at(ev);
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  };

  /** a click in an empty part of the tracks sets the time; a drag draws a lasso over the clips and keyframes it touches
   *  (Shift: added to the selection, Ctrl/Cmd: theirs flips). Mouse and pen: a finger keeps scrolling. */
  const emptyDown = (e: PointerEvent) => {
    if (e.button !== 0 || e.pointerType === 'touch') return;
    const el = tracks.current!, r = el.getBoundingClientRect();
    const x0 = e.clientX, y0 = e.clientY, adding = e.shiftKey, toggling = e.ctrlKey || e.metaKey;
    const baseLayers = adding || toggling ? S.selection.peek() : [], baseKeys = adding || toggling ? S.keys.peek() : [];
    const picked = (base: string[], ids: string[]) => {
      const out = new Set(base);
      for (const id of ids) toggling && out.has(id) ? out.delete(id) : out.add(id);
      return [...out];
    };
    let banding = false;
    const move = (ev: PointerEvent) => {
      if (!banding && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
      banding = true;
      const { band, ids: clips } = bandOf(el, { clientX: x0, clientY: y0 }, ev, '.clip[data-layer]', 'data-layer');
      const drawn = bandOf(el, { clientX: x0, clientY: y0 }, ev, '.kf[data-key]', 'data-key').ids;
      // the keys left undrawn between close ones (plan L19): every key of a row the band meets, inside its times
      const from = T(band.l - r.left + el.scrollLeft), to = T(band.r - r.left + el.scrollLeft);
      const keys = [...new Set(drawn.flatMap((kid) => {
        const [lid, name] = kid.split('|'), row = rows.find((x) => x.kind === 'prop' && x.item.id === lid && x.name === name);
        return row?.kind === 'prop' ? row.keys.flatMap((kf, i) => (kf.t >= from - 1e-6 && kf.t <= to + 1e-6 ? [keyId(lid, name, i)] : [])) : [kid];
      }))];
      setBand({ x: band.l - r.left + el.scrollLeft, y: band.t - r.top + el.scrollTop, w: band.r - band.l, h: band.b - band.t });
      select(picked(baseLayers, clips));
      S.keys.value = picked(baseKeys, keys);
    };
    const up = (ev: PointerEvent) => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up);
      setBand(null);
      if (banding) return;
      S.keys.value = [];
      S.playing.value = false;
      setTime(snap(T(ev.clientX - r.left + el.scrollLeft), fps));
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  };

  /** moves the clip, with the other selected ones, or trims it; its edges snap (Shift held: free) */
  const dragClip = (e: PointerEvent, id: string, mode: 'move' | 'in' | 'out') => {
    e.stopPropagation();
    if (e.button !== 0) return;
    // the blade (plan L17): the clip cut where it is clicked, with Shift every clip under that time
    if (S.timelineTool.peek() === 'blade' && mode === 'move') {
      const r = bladeOps(S.doc.peek(), compId, id, timeAt(e.clientX), e.shiftKey);
      if (r.ops.length && commit(e.shiftKey ? t('timeline.bladeAll') : t('timeline.split'), r.ops)) select(r.ids);
      return;
    }
    // Shift on an edge rolls the cut; Alt on a clip slips its file, Ctrl+Alt slides it between its neighbours (clips on a track only)
    const onTrack = !!c.layers[id]?.track, ctrlAlt = (e.ctrlKey || e.metaKey) && e.altKey;
    const tool: 'roll' | 'slip' | 'slide' | null = !onTrack ? null : mode !== 'move' ? (e.shiftKey ? 'roll' : null) : e.altKey ? (ctrlAlt ? 'slide' : 'slip') : null;
    if (!tool && (e.shiftKey || e.ctrlKey || e.metaKey)) { clickSelect(e, id, order); return; }
    if (!sel.includes(id)) select([id]);
    const x0 = e.clientX, d0 = S.doc.peek(), c0 = d0.compositions[compId], l = c0.layers[id];
    // a layer inside a selected group goes with it, and the clips linked to what is dragged; one locked among them keeps all of them
    const dragged = mode === 'move' && sel.includes(id) ? topLayers(c0, sel) : [id];
    const moving = mode === 'move' ? withLinks(c0, dragged) : dragged;
    if (refuseLocked([id, ...moving])) return;
    const targets = snapTargets(c0, new Set(moving.flatMap((x) => subtree(c0, x))), snapBeats);
    const tin = l.in ?? 0, tout = l.out ?? c0.duration;
    const edges = mode === 'move' ? moving.flatMap((x) => [c0.layers[x].in ?? 0, c0.layers[x].out ?? c0.duration]) : [mode === 'in' ? tin : tout];
    const earliest = Math.min(...moving.map((x) => c0.layers[x].in ?? 0));
    // on a magnetic track a drag lets the clip fall among the others and a trim ripples the track
    const magnetic = !!l.track && !!c0.tracks?.find((x) => x.id === l.track)?.magnetic;
    let ops: Op[] = [], lastDt = 0;
    const move = (ev: PointerEvent) => {
      let dt = (ev.clientX - x0) / k;
      const s = ev.shiftKey ? { d: 0, at: null } : snapShift(edges.map((x) => x + dt), targets, SNAP_PX / k);
      dt = s.at === null ? snap(dt, fps) : dt + s.d;
      setSnapAt(s.at);
      lastDt = dt;
      const cut = tool === 'roll' ? cutsOf(c0, l.track!).find((x) => (mode === 'in' ? x.right : x.left) === id) : undefined;
      if (tool) {
        const by = snap(dt, fps);
        ops = tool === 'slip' ? slipOps(d0, compId, id, -by, fileLength) : tool === 'slide' ? slideOps(d0, compId, id, by) : cut ? rollOps(d0, compId, cut.left, cut.right, cut.at + by, fileLength) : [];
      } else if (mode === 'move') {
        dt = Math.max(dt, -earliest);
        ops = dt ? moving.flatMap((x) => shiftLayerOps(d0, compId, x, dt)) : [];
      } else if (magnetic) {
        ops = rippleTrimOps(d0, compId, id, mode, mode === 'in' ? tin + dt : tout + dt, fileLength);
      } else {
        const lp = pointer('compositions', compId, 'layers', id);
        if (mode === 'in') {
          // a video, a sound or a composition trims in its source: the edge carries
          // the start with it, so the head cut off stops playing
          ops = trimInOps(d0, compId, id, Math.min(tout - 1 / fps, Math.max(0, tin + dt)));
        } else {
          ops = [{ op: 'add', path: `${lp}/out`, value: +Math.max(tin + 1 / fps, tout + dt).toFixed(4) }];
        }
      }
      if (ops.length) draft(ops); else cancelDraft();
    };
    const up = (ev: PointerEvent) => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up);
      setSnapAt(null);
      // dropped on another lane of a sequence: the clip changes track, where it is in time
      const lane = !tool && mode === 'move' && dragged.length === 1 ? document.elementsFromPoint(ev.clientX, ev.clientY).find((el) => (el as HTMLElement).dataset?.track)?.getAttribute('data-track') : null;
      // let go: over another lane the clip changes track, over its own a magnetic track puts it among the others
      if (!tool && mode === 'move') ops = endMoveOps(d0, compId, dragged, lastDt, lane ?? null);
      if (!ops.length) { cancelDraft(); return; }
      const label = tool ? t(TOOL_LABEL[tool]) : mode === 'in'
        ? (ops.length > 1 && l.type === 'video' ? t('timeline.trimVideoInFile') : t('common.inPoint'))
        : mode === 'out' ? t('common.outPoint') : moving.length > 1 ? t('timeline.moveNClips', { n: moving.length }) : t('timeline.moveInTime');
      commit(label, ops);
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  };

  const keyId = (id: string, name: string, i: number) => `${id}|${name}|${i}`;
  const dragKey = (e: PointerEvent, id: string, name: string, i: number) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    const kid = keyId(id, name, i);
    let chosen = keySel.includes(kid) ? keySel : e.shiftKey ? [...keySel, kid] : [kid];
    S.keys.value = chosen;
    const x0 = e.clientX, d0 = S.doc.peek();
    let ops: Op[] = [];
    // a long press of a finger opens the menu and ends the drag: the press
    // itself moves nothing, and neither does the finger once the menu is up
    let menued = false;
    const stopPress = longPress(e, (pos) => { menued = true; keyMenu(pos, id, name, i); });
    const t0 = keysOf(rawProp(d0, compId, id, name))?.[i]?.t ?? 0;
    const chosenTimes = chosen.map((kid0) => { const [a, b, j] = kid0.split('|'); return keysOf(rawProp(d0, compId, a, b))?.[Number(j)]?.t ?? 0; });
    const move = (ev: PointerEvent) => {
      if (menued) return;
      const dt = snap((ev.clientX - x0) / k, fps);
      // Alt: the chosen keys stretched about the far edge of their span (plan L4)
      if (ev.altKey && chosen.length > 1) {
        const lo = Math.min(...chosenTimes), hi = Math.max(...chosenTimes), about = t0 - lo > hi - t0 ? lo : hi;
        ops = dt && Math.abs(t0 - about) > 1e-9 ? stretchKeysOps(d0, compId, chosen, Math.max(0.01, (t0 + dt - about) / (t0 - about)), about) : [];
        if (ops.length) draft(ops); else cancelDraft();
        return;
      }
      // with the beat grid on, the key held lands on a beat near it (plan L7; Shift held: free)
      const onBeat = !ev.shiftKey && snapBeats.length ? nearestBeat(t0 + (ev.clientX - x0) / k, snapBeats, SNAP_PX / k) : null;
      const by = onBeat === null ? dt : +(onBeat - t0).toFixed(4);
      setSnapAt(onBeat);
      ops = by ? moveKeysOps(d0, compId, chosen, by) : [];
      if (ops.length) draft(ops); else cancelDraft();
    };
    const up = () => {
      stopPress();
      removeEventListener('pointermove', move); removeEventListener('pointerup', up);
      setSnapAt(null);
      if (menued) return;
      if (ops.length) {
        commit(chosen.length > 1 ? t('timeline.moveNKeyframes', { n: chosen.length }) : t('timeline.moveKeyframe'), ops);
        // indexes change once keys are re-sorted: clear the selection
        S.keys.value = [];
      } else cancelDraft();
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  };

  const keyMenu = (e: MouseEvent | { clientX: number; clientY: number }, id: string, name: string, i: number) => {
    if ('preventDefault' in e) e.preventDefault();
    const kid = keyId(id, name, i);
    const chosen = keySel.includes(kid) ? keySel : [kid];
    S.keys.value = chosen;
    const eases: [string, unknown][] = [[t('common.linear'), 'linear'], [t('common.hold'), 'hold'],
      ...Object.entries(doc.tokens).filter(([, tk]) => tk.type === 'ease').map(([n]) => [n, `@${n}`] as [string, unknown])];
    const at = keysOf(rawProp(doc, compId, id, name))?.[i]?.t;
    // a colour's keys also say how it mixes towards the next (plan B23)
    const type = doc.compositions[compId]?.layers[id]?.type, reg = S.registry.peek();
    const def = !name.startsWith('transform.') && type && reg.hasNode(type) ? reg.node(type).props[name] : undefined;
    const spaces: [string, ColorSpace][] = [[t('inspector.mixOklab'), 'oklab'], [t('inspector.mixOklch'), 'oklch'], [t('inspector.mixSrgb'), 'srgb']];
    openMenu(e, [
      ...(at !== undefined ? [{ label: t('timeline.goToKey'), icon: 'target' as const, onClick: () => setTime(at) }, 'sep' as const] : []),
      { section: t('timeline.curveToTheNext') },
      ...eases.map(([label, v]) => ({ label: String(label), onClick: () => commit(t('common.curve'), easeOps(S.doc.peek(), compId, chosen, v)) })),
      ...(def?.type === 'color' || def?.type === 'paint' ? [{ section: t('timeline.colourToTheNext') }, ...spaces.map(([label, v]) => ({ label, onClick: () => commit(t('inspector.colorMix'), spaceOps(S.doc.peek(), compId, chosen, v)) }))] : []),
      'sep',
      // what the chosen keys can be made to do (plan L4)
      ...(chosen.length > 1 ? [
        { label: t('keys.reverse'), icon: 'loop' as const, onClick: () => commit(t('keys.reverse'), reverseKeysOps(S.doc.peek(), compId, chosen)) },
        { label: t('keys.mirror'), icon: 'distributeH' as const, onClick: () => { commit(t('keys.mirror'), mirrorKeysOps(S.doc.peek(), compId, chosen)); S.keys.value = []; } },
        { label: t('keys.spread'), icon: 'distributeH' as const, disabled: chosen.length < 3, onClick: () => commit(t('keys.spread'), spreadKeysOps(S.doc.peek(), compId, chosen)) },
        { label: t('keys.removeUseless'), icon: 'trash' as const, onClick: () => { const r = uselessKeysOps(S.doc.peek(), compId, chosen); if (r.ops.length) { commit(t('keys.removeUseless'), r.ops); S.keys.value = []; } toast(r.removed ? t('curves.keysRemoved', { n: r.removed }) : t('curves.nothingToRemove'), 'info', 1500); } },
      ] : []),
      { label: t('keys.alignToPlayhead'), icon: 'target' as const, onClick: () => { commit(t('keys.alignToPlayhead'), alignKeysOps(S.doc.peek(), compId, chosen, S.time.peek())); S.keys.value = []; } },
      'sep',
      { label: t('keys.copy'), icon: 'copy' as const, onClick: () => { keyClipboard.keys = copyKeys(S.doc.peek(), compId, chosen); toast(t('keys.copied', { n: chosen.length }), 'info', 1500); } },
      ...(keyClipboard.keys ? [
        { label: t('keys.pasteAtPlayhead'), icon: 'paste' as const, onClick: () => commit(t('keys.pasteAtPlayhead'), pasteKeysOps(S.doc.peek(), compId, keyClipboard.keys!, S.time.peek())) },
        ...(keyClipboard.keys.props.some((p) => p.layer !== id || p.prop !== name) ? [{ label: t('keys.pasteOnto'), icon: 'paste' as const, onClick: () => { const ops = pasteKeysOps(S.doc.peek(), compId, keyClipboard.keys!, S.time.peek(), { layer: id, prop: name }); if (ops.length) commit(t('keys.pasteOnto'), ops); else toast(t('curves.otherKindOfValue'), 'error'); } }] : []),
      ] : []),
      'sep',
      { label: t('common.delete'), icon: 'trash', hint: t('common.del'), onClick: () => deleteKeys() },
    ]);
  };

  // ── the right click: the timeline's own menus, never the browser's ──
  const timeAt = (x: number) => snap(Math.max(0, Math.min(c.duration, T(x - tracks.current!.getBoundingClientRect().left + tracks.current!.scrollLeft))), fps);
  const setDuration = (label: string, d: number) => commit(label, [{ op: 'replace', path: pointer('compositions', compId, 'duration'), value: d }]);

  const splitAt = (id: string, at: number) => { const r = splitLayerOps(S.doc.peek(), compId, id, at); if (r && commit(t('timeline.split'), r.ops)) select([r.id]); };

  /** a clip or its name: what the playhead can do to it, then the layer's own menu (the same as in the layer list) */
  const clipMenu = (e: MouseEvent, id: string) => {
    const d0 = S.doc.peek(), l = d0.compositions[compId]?.layers[id];
    if (!l) return;
    const at = snap(S.time.peek(), fps), tin = l.in ?? 0, tout = l.out ?? c.duration, inside = at > tin && at < tout;
    const lp = pointer('compositions', compId, 'layers', id);
    // a cross-fade with the layer under it, when their times meet and neither opacity is animated
    const fade = crossfadeOps(d0, compId, id, 0.5);
    const media = l.type === 'video' || l.type === 'audio';
    // no start written means the file plays from its beginning: the loop stays offered
    const start0 = l.props?.start === undefined ? 0 : typeof staticValue(l.props.start) === 'number' ? (staticValue(l.props.start) as number) : null;
    const rate = typeof staticValue(l.props?.rate) === 'number' ? (staticValue(l.props?.rate) as number) : 1;
    const looping = staticValue(l.props?.loop) === true;
    openLayerMenu(e, id, {
      before: [
        { section: t('timeline.atPlayhead', { time: timecode(at, fps) }) },
        { label: t('timeline.split'), icon: 'split', disabled: !inside || !!l.children, onClick: () => splitAt(id, at) },
        commandItem('loopSelection'),
        // the scenes of a video clip found and named on it (plan L17.3)
        ...(l.type === 'video' ? [{ label: t('timeline.nameScenes'), icon: 'marker' as const, onClick: () => { const cmd = listCommands(S.registry.peek()).find((x) => x.name === 'scenes'); if (cmd) void runToolCommand(cmd, { layer: id }, t('timeline.nameScenesSaid', { name: layerName(id, l) })); } }] : []),
        // the frame kept on a person, for a wide shot in a cropped frame (plan N4)
        ...(l.type === 'video' ? [{ label: t('follow.menu'), icon: 'target' as const, onClick: () => followMenu(e, id) }] : []),
        // the faces hidden, every one or all but one (plan N6)
        ...(l.type === 'video' ? [{ label: t('hideFaces.menu'), icon: 'eye' as const, onClick: () => hideFacesMenu(e, id) }] : []),
        // frozen, reversed, at another speed, ramping (plan L14)
        ...(hasSpeed(l.type) ? [{ label: t('speed.menu'), icon: 'clock' as const, onClick: () => speedMenu(e, id) }] : []),
        { label: t('markers.addOnClip'), icon: 'marker', disabled: at < tin || at > tout, onClick: () => commit(t('markers.addOnClip'), addClipMarkerOps(S.doc.peek().compositions[compId], compId, id, at, t('timeline.markerN', { n: (l.markers?.length ?? 0) + 1 }))) },
        { label: t('timeline.trimStartToPlayhead'), icon: 'cutHead', disabled: !inside, onClick: () => commit(t('timeline.trimStartToPlayhead'), trimInOps(S.doc.peek(), compId, id, at)) },
        { label: t('timeline.trimEndToPlayhead'), icon: 'cutTail', disabled: !inside, onClick: () => commit(t('timeline.trimEndToPlayhead'), [{ op: 'add', path: `${lp}/out`, value: at }]) },
        { label: t('timeline.moveToPlayhead'), icon: 'arrow', disabled: at === tin, onClick: () => commit(t('timeline.moveToPlayhead'), shiftLayerOps(S.doc.peek(), compId, id, at - tin)) },
        // the clip with everything after it, chosen to be moved as one block (plan L17)
        { label: t('timeline.selectFollowing'), icon: 'next', onClick: () => select(followingIds(S.doc.peek().compositions[compId], id)) },
        ...(l.track ? [{ label: t('timeline.selectFollowingTrack'), icon: 'next' as const, onClick: () => select(followingIds(S.doc.peek().compositions[compId], id, true)) }] : []),
        { label: t('timeline.syncBySound'), icon: 'audio', disabled: S.selection.peek().length < 2 || !S.selection.peek().includes(id), onClick: () => { void syncClips(S.selection.peek()); } },
        { label: t('timeline.makeMulticam'), icon: 'film', disabled: S.selection.peek().filter((x) => c.layers[x]?.type === 'video').length < 2 || !S.selection.peek().includes(id), onClick: () => { void makeMulticam(S.selection.peek()); } },
        { label: t('timeline.matchLook'), icon: 'palette', disabled: S.selection.peek().filter((x) => c.layers[x]?.type === 'video' || c.layers[x]?.type === 'image').length < 2 || !S.selection.peek().includes(id), onClick: () => { void matchLooks(S.selection.peek()); } },
        // corrected alone, or every shot brought to this one (plan N7)
        ...(l.type === 'video' || l.type === 'image' ? [
          { label: t('looks.auto'), icon: 'palette' as const, onClick: () => { const sel = S.selection.peek(); void autoLooks(sel.includes(id) ? sel : [id]); } },
          { label: t('looks.matchAll'), icon: 'palette' as const, onClick: () => { void matchAllLooks(id); } },
        ] : []),
        { label: t('timeline.crossfade'), icon: 'compare', detail: t('timeline.crossfadeHint'), disabled: !fade, onClick: () => fade && commit(t('timeline.crossfade'), fade.ops) },
        {
          label: transitionOf(l) ? t('timeline.changeTransition') : t('timeline.addTransition'), icon: 'effects', detail: t('timeline.transitionHint'),
          disabled: !outgoingOf(d0, compId, id),
          onClick: () => {
            const had = Number(staticValue(transitionOf(l)?.props?.duration)) || 0.5;
            // every transition the vocabulary offers, the plugins' too (plan G1): a change keeps the length, the sound and the settings in common
            const reg = S.registry.peek(), now = transitionOf(l);
            // the transition packs' hundreds wait in the Library, shown on the two shots (plan G2.2)
            const lazy = (choice: TransitionChoice) => typeof choice !== 'string' && choice.effect.startsWith('glt.');
            // the morph, only between two scenes (plan G9)
            const fits = (choice: TransitionChoice) => choiceFits(d0, compId, id, choice);
            openMenu(e, [
              ...transitionChoices(reg).filter((choice) => fits(choice) && (!lazy(choice) || (now && sameChoice(choiceOf(now), choice)))).map((choice) => ({ label: choiceName(choice, reg), icon: now && sameChoice(choiceOf(now), choice) ? 'check' as const : undefined, onClick: () => { const ops = putTransition(compId, id, choice, had); if (ops && commit(t('timeline.transitionName', { name: choiceName(choice, reg) }), ops)) void followShots(compId, [id]); } })),
              'sep' as const,
              { label: t('timeline.moreTransitions'), icon: 'grid4' as const, onClick: () => { select([id]); showLibrary('transitions'); } },
              // this one as the default, or taken off (plan G4)
              ...(now ? ['sep' as const,
                { label: t('timeline.makeDefaultTransition'), icon: 'star' as const, onClick: () => makeDefault(id) },
                { label: t('timeline.removeTransition'), icon: 'x' as const, onClick: () => removeTransitions([id]) }] : []),
            ]);
          },
        },
        // two shots of one gesture, joined where their movements agree (plan G11.3)
        { label: t('timeline.invisibleCut'), icon: 'compare', detail: t('timeline.invisibleCutHint'), disabled: !outgoingOf(d0, compId, id), onClick: () => { void invisibleCut(compId, id); } },
        // the same transitions as the clip's entrance or exit, alone (plan G6)
        ...(['in', 'out'] as const).map((edge) => {
          const had = loneTransitionOf(l, edge), reg = S.registry.peek();
          return {
            label: edge === 'in' ? t('timeline.entranceTransition') : t('timeline.exitTransition'), icon: edge === 'in' ? 'cutHead' as const : 'cutTail' as const,
            detail: had ? choiceName(choiceOf(had), reg) : t('timeline.loneHint'),
            onClick: () => {
              const lazy = (choice: TransitionChoice) => typeof choice !== 'string' && choice.effect.startsWith('glt.');
              const d = Number(staticValue(had?.props?.duration)) || prefs.peek().defaultTransitionSeconds;
              const put = (choice: TransitionChoice) => commit(edge === 'in' ? t('timeline.entranceTransition') : t('timeline.exitTransition'), lonePlan(S.doc.peek(), compId, id, choice, edge, d, reg));
              openMenu(e, [
                ...transitionChoices(reg).filter((choice) => (typeof choice === 'string' || choice.effect !== 'fx.morph') && (!lazy(choice) || (had && sameChoice(choiceOf(had), choice)))).map((choice) => ({ label: choiceName(choice, reg), icon: had && sameChoice(choiceOf(had), choice) ? 'check' as const : undefined, onClick: () => put(choice) })),
                'sep' as const,
                { label: t('timeline.defaultTransitionItem', { name: choiceName(choiceOfWord(prefs.peek().defaultTransition), reg) }), icon: 'star' as const, onClick: () => { void defaultTransition().then((x) => put(x.choice)); } },
                ...(had ? [{ label: t('timeline.removeTransition'), icon: 'x' as const, onClick: () => commit(t('timeline.removeTransition'), withoutLoneOps(S.doc.peek(), compId, id, edge)) }] : []),
              ]);
            },
          };
        }),
        // every cut between the chosen clips at once (plan G4)
        ...(S.selection.peek().length > 1 && S.selection.peek().includes(id) ? everyCutItems(S.selection.peek(), e) : []),
        ...(media && start0 !== null ? [{
          label: looping ? t('timeline.stopTheLoop') : t('timeline.loopToTheEnd'),
          icon: 'loop' as const,
          disabled: !looping && tout >= c.duration - 0.5 / fps,
          onClick: () => {
            const ops: Op[] = looping
              ? [{ op: 'add', path: `${lp}/props/loop`, value: false }]
              : [{ op: 'add', path: `${lp}/props/loop`, value: true }, { op: 'add', path: `${lp}/props/loopEnd`, value: +Math.max(start0 + 1 / fps, (start0 + (tout - tin) * rate)).toFixed(4) }, { op: 'add', path: `${lp}/out`, value: c.duration }];
            commit(looping ? t('timeline.stopTheLoop') : t('timeline.loopToTheEnd'), ops);
          },
        }] : []),
      ],
    });
  };

  /** a marker of the ruler or of a clip: go there, rename it, colour it, note it, or take it away (plan L8) */
  const markerMenu = (e: MouseEvent, mid: string, layer?: string) => {
    const m = markerRows(c).find((x) => x.id === mid && x.layer === layer);
    if (!m) return;
    const chapter = m.kind === 'chapter', set = (label: string, patch: Partial<Marker>) => commit(label, setMarkerOps(S.doc.peek().compositions[compId], compId, mid, patch, layer));
    openMenu(e, [
      { label: t('timeline.goToMarker'), icon: 'target', onClick: () => setTime(m.at) },
      { label: t('markers.rename'), icon: 'edit', onClick: () => setRenaming(`${layer ?? ''}|${mid}`) },
      { label: t('markers.note'), icon: 'chat', onClick: () => openMarkerList(mid) },
      ...(layer ? [] : [{ label: chapter ? t('timeline.notAChapter') : t('timeline.makeAChapter'), icon: 'marker' as const, onClick: () => set(chapter ? t('timeline.notAChapter') : t('timeline.makeAChapter'), { kind: chapter ? undefined : 'chapter' }) }]),
      { section: t('markers.colour') },
      ...LABEL_COLOURS.map((col, i) => ({ label: t(LABEL_COLOUR_NAMES[i]), check: (m.color ?? '').toUpperCase() === col, onClick: () => set(t('markers.colour'), { color: col }) })),
      ...(m.color ? [{ label: t('markers.noColour'), onClick: () => set(t('markers.colour'), { color: undefined }) }] : []),
      'sep',
      { label: t('markers.list'), icon: 'marker', onClick: () => openMarkerList() },
      { label: t('timeline.deleteMarker'), icon: 'trash', danger: true, onClick: () => commit(t('timeline.deleteMarker'), removeMarkerOps(S.doc.peek().compositions[compId], compId, mid, layer)) },
    ]);
  };

  /** a marker's length, drawn from its end with the pointer (snapped on frames) */
  const dragMarkerEnd = (e: PointerEvent, m: Marker) => {
    e.stopPropagation(); e.preventDefault();
    const c0 = S.doc.peek().compositions[compId];
    let ops: Op[] = [];
    const move = (ev: PointerEvent) => {
      const end = snap(timeAt(ev.clientX), fps);
      ops = setMarkerOps(c0, compId, m.id, { duration: Math.max(0, end - m.t) });
      if (ops.length) draft(ops);
    };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); if (ops.length) commit(t('markers.length'), ops); else cancelDraft(); };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  };

  /** an empty place of the tracks or the ruler: the time there, the composition, the view */
  const timeMenu = (e: MouseEvent, at: number) => {
    const list = c.markers ?? [];
    const end = snap(contentEnd(c), fps);
    openMenu(e, [
      { section: timecode(at, fps) },
      { label: t('timeline.setTimeHere'), icon: 'target', onClick: () => { S.playing.value = false; setTime(at); } },
      ...(chaptersOf(c.markers).length ? [{ label: t('timeline.copyChapters'), icon: 'copy' as const, onClick: () => { const list = chaptersOf(c.markers); void navigator.clipboard?.writeText(chapterList(list)); toast(t('timeline.chaptersCopied', { n: list.length }), 'info', 1500); } }] : []),
      { label: t('timeline.exportStartHere'), icon: 'start', hint: 'I', onClick: () => commit(t('timeline.exportStartHere'), setRangeOps(c, compId, 'in', at)) },
      { label: t('timeline.exportEndHere'), icon: 'end', hint: 'O', onClick: () => commit(t('timeline.exportEndHere'), setRangeOps(c, compId, 'out', at)) },
      ...(c.markers?.some((x) => x.kind === 'in' || x.kind === 'out') ? [{ label: t('timeline.clearExportRange'), icon: 'x' as const, onClick: () => commit(t('timeline.clearExportRange'), clearRangeOps(c, compId)) }] : []),
      { label: t('timeline.addMarkerHere'), icon: 'marker', onClick: () => commit(t('timeline.addMarkerHere'), addMarkerOps(c, compId, at, (n) => t('timeline.markerN', { n }))) },
      // the times where nothing plays taken out, on every track at once (plan L17.3)
      { label: t('timeline.closeAllGaps'), icon: 'collapse', disabled: !closeGapsOps(S.doc.peek(), compId).length, onClick: () => commit(t('timeline.closeAllGaps'), closeGapsOps(S.doc.peek(), compId)) },
      { label: t('timeline.endHere'), icon: 'end', disabled: at <= 0 || at === c.duration, onClick: () => setDuration(t('timeline.endHere'), at) },
      { label: t('topbar.trimToContent'), icon: 'collapse', disabled: !(end > 0 && end < c.duration - 0.5 / fps), onClick: () => setDuration(t('topbar.trimToContent'), end) },
      // the duration kept at the end of the content after each change (plan L12)
      { label: t('nesting.fitContent'), check: !!c.fitContent, detail: t('nesting.fitContentHint'), onClick: () => commit(t('nesting.fitContent'), [c.fitContent ? { op: 'remove', path: pointer('compositions', compId, 'fitContent') } : { op: 'add', path: pointer('compositions', compId, 'fitContent'), value: true }]) },
      'sep',
      { label: t('panel.addALayer'), icon: 'plus', onClick: () => addLayerMenu(e) },
      ...(c.tracks
        ? (['video', 'audio'] as const).map((kind) => ({ label: t(kind === 'video' ? 'timeline.addVideoTrack' : 'timeline.addSoundTrack'), icon: kind === 'video' ? 'film' : 'audio', onClick: () => commit(t(kind === 'video' ? 'timeline.addVideoTrack' : 'timeline.addSoundTrack'), addTrackOps(S.doc.peek().compositions[compId], compId, kind).ops) }))
        : [{ label: t('timeline.makeSequence'), icon: 'film' as const, onClick: () => commit(t('timeline.makeSequence'), toSequenceOps(S.doc.peek(), compId)) }]),
      { label: t('timeline.selectAll'), icon: 'layers', hint: 'Ctrl+A', disabled: !order.length, onClick: selectAll },
      { label: t('timeline.zoomToFit'), icon: 'expand', disabled: !pps.value, onClick: () => { pps.value = 0; } },
    ]);
  };

  const onMenu = (e: MouseEvent) => {
    noBrowserMenu(e);
    if (!e.defaultPrevented) return;
    const el = e.target as HTMLElement;
    const key = el.closest<HTMLElement>('[data-key]')?.dataset.key;
    if (key) { const [id, name, i] = key.split('|'); keyMenu(e, id, name, Number(i)); return; }
    const marker = el.closest<HTMLElement>('[data-marker]')?.dataset.marker;
    if (marker) { markerMenu(e, marker); return; }
    const clipMarker = el.closest<HTMLElement>('[data-clip-marker]')?.dataset.clipMarker;
    if (clipMarker) { const [layer, mid] = clipMarker.split('|'); markerMenu(e, mid, layer); return; }
    const layer = el.closest<HTMLElement>('.clip[data-layer], [data-row]');
    if (layer) { clipMenu(e, layer.dataset.layer ?? layer.dataset.row!); return; }
    timeMenu(e, el.closest('.tl-tracks, .tl-ruler') ? timeAt(e.clientX) : snap(S.time.peek(), fps));
  };

  const onWheel = (e: WheelEvent) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    const r = tracks.current!.getBoundingClientRect();
    const mx = e.clientX - r.left, at = T(mx + tracks.current!.scrollLeft);
    const next = Math.max(fitPps, Math.min(fps * 60, k * Math.exp(-e.deltaY * 0.002)));
    pps.value = next <= fitPps * 1.001 ? 0 : next;
    requestAnimationFrame(() => { if (tracks.current) tracks.current.scrollLeft = TRACK_PAD + at * next - mx; });
  };

  const toggle = (set: typeof expanded, id: string) => { const s = new Set(set.value); s.has(id) ? s.delete(id) : s.add(id); set.value = s; };

  /** a clip: its bar over [a, b], with what it shows (waveform, shots, fades, transition) and its two edges */
  const clipView = (id: string, l: Layer, a: number, b: number) => (
    <div key={id} data-layer={id} class={`clip${sel.includes(id) ? ' selected' : ''}${l.color ? ' labelled' : ''}`} style={{ left: X(a), width: Math.max(2, (b - a) * k), '--c': kindColor(l.type), ...(l.color ? { '--lc': l.color } : {}), opacity: l.visible === false ? 0.45 : layerActive(l, c, now) ? 1 : 0.8 }}
      onPointerDown={(e) => dragClip(e, id, 'move')} onDblClick={() => setTime(a)}>
      {l.type === 'audio' && <ClipWave layer={l} from={a} seconds={b - a} width={(b - a) * k} />}
      {l.type === 'video' && !S.playing.value && <ClipFilm layer={l} from={a} seconds={b - a} width={(b - a) * k} />}
      {l.type === 'webscene' && !S.playing.value && <SceneFilm layer={l} from={a} seconds={b - a} width={(b - a) * k} />}
      {(l.type === 'audio' || l.type === 'video') && (b - a) * k > 60 && <ClipFades compId={compId} id={id} layer={l} seconds={b - a} k={k} />}
      {(l.type === 'audio' || l.type === 'video') && <GainLine compId={compId} id={id} layer={l} from={a} to={b} k={k} />}
      <TransitionBand compId={compId} id={id} layer={l} k={k} />
      <LoneBand compId={compId} id={id} layer={l} k={k} edge="in" />
      <LoneBand compId={compId} id={id} layer={l} k={k} edge="out" />
      {l.type === 'text' && <AnimatorBands compId={compId} id={id} layer={l} span={b - a} k={k} />}
      {l.type === 'comp' && l.props?.remap !== undefined && (b - a) * k > 40 && <TimeCurve compId={compId} id={id} from={a} to={b} />}
      {(b - a) * k > 60 && <span class="label">{layerName(id, l)}</span>}
      {/* the clip's own markers, which follow it (plan L8) */}
      {(l.markers ?? []).map((m) => (
        <span key={m.id} class="clip-marker" data-clip-marker={`${id}|${m.id}`} style={{ left: ((l.in ?? 0) + m.t - a) * k, ...(m.color ? { '--mk': m.color } : {}) }} title={`${m.label ?? m.id}${m.note ? `\n${m.note}` : ''}`}
          onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); setTime((l.in ?? 0) + m.t); }}
          onDblClick={(e) => { e.stopPropagation(); setRenaming(`${id}|${m.id}`); }}>
          {renaming === `${id}|${m.id}` && <MarkerName value={m.label ?? ''} onDone={(v) => { setRenaming(null); if (v !== null && v !== (m.label ?? '')) commit(t('markers.rename'), setMarkerOps(S.doc.peek().compositions[compId], compId, m.id, { label: v }, id)); }} />}
        </span>
      ))}
      <span class="edge l" onPointerDown={(e) => dragClip(e, id, 'in')} />
      <span class="edge r" onPointerDown={(e) => dragClip(e, id, 'out')} />
    </div>
  );

  const [major, minor] = rulerStep(k, fps);
  const ticks: { t: number; major: boolean }[] = [];
  const t0 = Math.max(0, T(scroll) - major), t1 = Math.min(c.duration, T(scroll + width) + major);
  for (let i = Math.floor(t0 / minor); i * minor <= t1 + 1e-9; i++) {
    const tt = i * minor;
    ticks.push({ t: tt, major: Math.abs(tt / major - Math.round(tt / major)) < 1e-6 });
  }

  return (
    <div class={`timeline${S.timelineTool.value === 'blade' ? ' blade' : ''}`} data-tour="timeline" data-tl-tool={S.timelineTool.value} style={{ '--names': `${namesW}px` }} onWheel={onWheel} onContextMenu={onMenu}
      onPointerEnter={() => { S.overTimeline.value = true; }} onPointerLeave={() => { S.overTimeline.value = false; setBladeT(null); }}>
      <div class="tl-corner"><Icon name="layers" size={13} /><span class="tl-count">{t('timeline.nLayers', { n: Object.keys(c.layers).length })}</span><span class="grow" /><ShyButton /><MarkerListButton /><MusicFitHost /><FoldButtons /></div>
      <div class="tl-ruler" onPointerDown={scrubFrom}>
        <div style={{ position: 'absolute', inset: 0, transform: `translateX(${-scroll}px)` }}>
          {ticks.map((tk) => (
            <div key={tk.t} class={`tick${tk.major ? '' : ' minor'}`} style={{ left: X(tk.t) }}>{tk.major && <span>{rulerLabel(tk.t, fps)}</span>}</div>
          ))}
          {(c.markers || []).map((m) => (
            <div key={m.id} data-marker={m.id} class={`tl-marker${m.kind === 'scene' ? ' scene' : m.kind === 'chapter' ? ' chapter' : m.kind === 'in' || m.kind === 'out' ? ` range ${m.kind}` : ''}${m.color ? ' coloured' : ''}`} style={{ left: X(m.t), ...(m.color ? { '--mk': m.color } : {}) }} title={`${m.label ?? m.id} · ${timecode(m.t, fps)}${m.note ? `\n${m.note}` : ''}`}
              onPointerDown={(e) => e.stopPropagation()} onClick={() => setTime(m.t)}
              onDblClick={(e) => { e.stopPropagation(); setRenaming(`|${m.id}`); }}>
              {/* its length, and the end that draws it (plan L8) */}
              {!!m.duration && <i class="mk-span" style={{ width: m.duration * k }} />}
              {m.kind !== 'in' && m.kind !== 'out' && <i class="mk-end" title={t('markers.length')} style={{ left: (m.duration ?? 0) * k }} onPointerDown={(e) => dragMarkerEnd(e, m)} />}
              {renaming === `|${m.id}`
                ? <MarkerName value={m.label ?? ''} onDone={(v) => { setRenaming(null); if (v !== null && v !== (m.label ?? '')) commit(t('markers.rename'), setMarkerOps(S.doc.peek().compositions[compId], compId, m.id, { label: v })); }} />
                : k * 0.4 > 30 && <span>{m.kind === 'in' ? t('timeline.exportIn') : m.kind === 'out' ? t('timeline.exportOut') : m.label ?? m.id}{m.note ? ' ·' : ''}</span>}
            </div>
          ))}
          {S.loopRange.value && <div class="tl-loop-range" style={{ left: X(S.loopRange.value[0]), width: Math.max(1, (S.loopRange.value[1] - S.loopRange.value[0]) * k) }} title={t('timeline.loopingPart')} />}
          <Playhead x={X} />
        </div>
        {/* the whole composition at a glance while zoomed in: the clips, the markers, the view window to drag (plan L10) */}
        {total > width + 1 && <Minimap c={c} order={order} scroll={scroll} width={width} total={total} onScroll={(x) => { if (tracks.current) tracks.current.scrollLeft = x; }} />}
      </div>
      <div class="tl-names" ref={names} style={{ position: 'relative' }}>
        {win.before > 0 && <div class="tl-spacer" style={{ height: win.before }} />}
        {shownRows.map((r) => r.kind === 'folder' ? (
          <FolderHeader key={`folder.${r.name}.${r.tracks[0].id}`} row={r} />
        ) : r.kind === 'track' ? (
          <TrackHeader key={`track.${r.track.id}`} compId={compId} c={c} track={r.track} drawing={drawVolume === r.track.id} onDraw={() => setDrawVolume(drawVolume === r.track.id ? null : r.track.id)} />
        ) : r.kind === 'layer' ? (
          <div key={r.item.id} data-row={r.item.id} class={`tl-name${sel.includes(r.item.id) ? ' selected' : ''}${r.item.layer.color ? ' labelled' : ''}`} style={{ paddingLeft: 6 + r.item.depth * 12, ...(r.item.layer.color ? { '--lc': r.item.layer.color } : {}) }} onClick={(e) => clickSelect(e, r.item.id, order)}>
            {r.item.layer.children
              ? <button class={`twist${S.collapsed.value.has(r.item.id) ? '' : ' open'}`} title={t('panel.foldHint')} onClick={(e) => { e.stopPropagation(); toggleFold(r.item.id, e.altKey); }}><Icon name="chevron" /></button>
              : animatedProps(r.item.layer).length
                ? <button class={`twist${expanded.value.has(r.item.id) ? ' open' : ''}`} title={t('timeline.animatedProperties')} onClick={(e) => { e.stopPropagation(); toggle(expanded, r.item.id); }}><Icon name="chevron" /></button>
                : <span style={{ width: 16, flex: 'none' }} />}
            <span style={{ color: kindColor(r.item.layer.type), display: 'grid' }}><Icon name={kindIcon(r.item.layer.type)} size={12} /></span>
            <span class="name">{layerName(r.item.id, r.item.layer)}</span>
            {r.item.layer.type === 'audio' && <SoloButton id={r.item.id} />}
            <LockButton id={r.item.id} locked={!!r.item.layer.locked} />
          </div>
        ) : (
          <div key={`${r.item.id}.${r.name}`} class="tl-name sub" data-prop-row={`${r.item.id}|${r.name}`} style={{ paddingLeft: 30 + r.item.depth * 12 }}
            onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); axesMenu(e, compId, r.item.id, r.name); }}>
            <span class="dot-key" />
            <span class="name">{propLabel(r.item.layer.type, r.name)}</span>
            {/* its keys in a loop (plan L6) */}
            <LoopButton compId={compId} id={r.item.id} name={r.name} />
          </div>
        ))}
        {win.after > 0 && <div class="tl-spacer" style={{ height: win.after }} />}
        <div class="resizer v" style={{ position: 'absolute', top: 0, bottom: 0, right: -1 }} {...namesHandle('x', 1)} />
      </div>
      <div class="tl-tracks" ref={tracks}
        onPointerMove={(e) => { if (S.timelineTool.peek() === 'blade') setBladeT(timeAt(e.clientX)); }}
        onScroll={(e) => { const el = e.currentTarget as HTMLDivElement; setScroll(el.scrollLeft); setScrollTop(el.scrollTop); if (names.current) names.current.scrollTop = el.scrollTop; }}
        onPointerDown={(e) => { const el = e.target as HTMLElement; if (el === e.currentTarget || el.classList.contains('tl-row') || el.classList.contains('tl-content')) emptyDown(e); }}>
        <div class="tl-content" style={{ position: 'relative', width: total, minHeight: '100%' }}
          onDragOver={(e) => {
            // a photo, clip, icon or emoji of the Library's Media tab: placed at the moment it is dropped (plan F17.2)
            const media = shelfDragged.peek();
            if (media?.category === 'media' && e.dataTransfer?.types.includes(SHELF_MIME)) { takeDrag(e, t('media.dropAt', { time: timecode(timeAt(e.clientX), c.fps) })); return; }
            // a Library entry that acts on layers, dropped on a clip: it goes on that clip's layer (plan F1.4)
            const shelf = shelfDragged.peek(), clip = (e.target as HTMLElement).closest?.('[data-layer]') as HTMLElement | null;
            if (!shelf || !actsOnLayers(shelf) || !clip || !e.dataTransfer?.types.includes(SHELF_MIME)) return;
            // a transition goes on the cut it is dropped nearest (plan G3)
            const cut = shelf.action.kind === 'transition' ? cutNear(S.doc.peek(), compId, clip.dataset.layer!, timeAt(e.clientX)) : null;
            const into = cut ?? clip.dataset.layer!;
            takeDrag(e, cut ? t('shelf.dropOnCut', { name: layerName(into, c.layers[into]) }) : t('shelf.dropOnClip', { name: layerName(into, c.layers[into]) }));
          }}
          onDrop={(e) => {
            const media = shelfDragged.peek();
            if (media?.category === 'media' && e.dataTransfer?.types.includes(SHELF_MIME)) {
              e.preventDefault(); e.stopPropagation(); dropHint.value = null; shelfDragged.value = null;
              void takeAtMoment(media, timeAt(e.clientX));
              return;
            }
            const shelf = shelfDragged.peek(), clip = (e.target as HTMLElement).closest?.('[data-layer]') as HTMLElement | null;
            if (!shelf || !actsOnLayers(shelf) || !clip || !e.dataTransfer?.types.includes(SHELF_MIME)) return;
            e.preventDefault(); e.stopPropagation(); dropHint.value = null;
            const cut = shelf.action.kind === 'transition' ? cutNear(S.doc.peek(), compId, clip.dataset.layer!, timeAt(e.clientX)) : null;
            void dropShelf(shelf, [0, 0], cut ?? clip.dataset.layer!);
          }}>
          {/* the music and its beats behind every track, shown when the pointer is over them (plan L7) */}
          <BeatBed compId={compId} beats={beats} X={X} grid={!!snapBeats.length} />
          {S.timelineTool.value === 'blade' && bladeT !== null && <div class="tl-blade-line" data-blade-at={bladeT} style={{ left: X(bladeT) }} />}
          {win.before > 0 && <div class="tl-spacer" style={{ height: win.before }} />}
          {shownRows.map((r) => {
            if (r.kind === 'folder') return <div key={`folder.${r.name}.${r.tracks[0].id}`} class="tl-row folder" style={{ height: FOLDER_H }} />;
            if (r.kind === 'track') {
              const { track } = r;
              return (
                <div key={`track.${track.id}`} data-track={track.id} class={`tl-row track${track.locked ? ' locked' : ''}${track.hidden || track.muted ? ' off' : ''}${dropLane === track.id ? ' drop' : ''}`} style={{ height: laneHeight(track) }}
                  onDragOver={(e) => {
                    // files from the desktop: imported, then placed here, one after another (plan C16)
                    if (carriesFiles(e.dataTransfer) && !track.locked) {
                      const n = draggedCount(e.dataTransfer), time = timecode(snap(timeAt(e.clientX), c.fps), c.fps), name = track.name ?? track.id;
                      takeDrag(e, n > 1 ? t('timeline.dropOnTrackMany', { n, track: name, time }) : t('timeline.dropOnTrack', { track: name, time }));
                      setDropLane(track.id);
                      return;
                    }
                    if (!e.dataTransfer?.types.includes(ASSET_MIME) && !e.dataTransfer?.types.includes(COMP_MIME)) return; e.preventDefault(); setDropLane(track.id);
                  }}
                  onDragLeave={() => setDropLane(null)}
                  onDrop={(e) => {
                    // the track makes room when it is magnetic, the clip lies over what is there otherwise; Alt does the other
                    const mode = (track.magnetic ? !e.altKey : e.altKey) ? 'insert' : 'overwrite';
                    if (carriesFiles(e.dataTransfer) && !track.locked) { e.preventDefault(); setDropLane(null); void dropOnTrack(e.dataTransfer, timeAt(e.clientX), track.id, mode); return; }
                    const asset = e.dataTransfer?.getData(ASSET_MIME), inner = e.dataTransfer?.getData(COMP_MIME);
                    if (!asset && !inner) return;
                    e.preventDefault(); setDropLane(null);
                    if (inner) placeComp(inner, timeAt(e.clientX), track.id, mode); else void placeAsset(asset!, timeAt(e.clientX), track.id, mode);
                  }}>
                  {r.ids.map((id) => { const l = c.layers[id], a = l.in ?? 0, b = Math.max(a, l.out ?? c.duration); return inWindow(a, b, viewT0, viewT1) || sel.includes(id) ? clipView(id, l, a, b) : null; })}
                  {track.kind === 'audio' && !track.bus && <VolumeBlocks compId={compId} c={c} track={track} k={k} X={X} T={T} drawing={drawVolume === track.id && !track.locked} />}
                </div>
              );
            }
            if (r.kind === 'layer') {
              const l = r.item.layer, id = r.item.id;
              // visible range: the layer's own, inside its parents'
              let a = l.in ?? 0, b = l.out ?? c.duration;
              for (let p = r.item.parent; p; p = parentOf(c, p)) { a = Math.max(a, c.layers[p].in ?? 0); b = Math.min(b, c.layers[p].out ?? c.duration); }
              if (b <= a) b = a;
              const keysAll = animatedProps(l).flatMap(([, ks]) => ks.map((kf) => kf.t));
              return (
                <div key={id} class={`tl-row`}>
                  {clipView(id, l, a, b)}
                  {(() => { const ts = [...new Set(keysAll)].filter((kt) => kt >= viewT0 && kt <= viewT1).sort((x, y) => x - y); return thinKeys(ts, k).map((i) => <span key={ts[i]} class="kf summary" style={{ left: X(ts[i]) }} />); })()}
                </div>
              );
            }
            const { item, name, keys } = r;
            return (
              <div key={`${item.id}.${name}`} class="tl-row sub">
                {keys.slice(1).map((kf, i) => keys[i].ease !== 'hold' && inWindow(keys[i].t, kf.t, viewT0, viewT1) && (kf.t - keys[i].t) * k >= 1 && <span key={`s${i}`} class="kf-span" style={{ left: X(keys[i].t), width: (kf.t - keys[i].t) * k }} />)}
                {(() => { const lp = loopOf(doc, propPath(compId, item.id, name)); return lp ? loopGhosts(keys, lp, c.duration).map((gt) => <span key={`g${gt}`} class="kf ghost" style={{ left: X(gt) }} />) : null; })()}
                {(() => {
                  // the keys on screen, a few pixels apart; the chosen ones always
                  const on = keys.map((kf, i) => [kf.t, i] as const).filter(([kt]) => kt >= viewT0 && kt <= viewT1);
                  return thinKeys(on.map(([kt]) => kt), k, 3, (j) => keySel.includes(keyId(item.id, name, on[j][1]))).map((j) => on[j][1]);
                })().map((i) => {
                  const kf = keys[i], kid = keyId(item.id, name, i);
                  return <span key={i} data-key={kid} class={`kf${kf.ease === 'hold' ? ' hold' : ''}${keySel.includes(kid) ? ' selected' : ''}`} style={{ left: X(kf.t) }}
                    title={`${timecode(kf.t, fps)} · ${JSON.stringify(kf.v)}${kf.ease ? ` · ${JSON.stringify(kf.ease)}` : ''}`}
                    onPointerDown={(e) => dragKey(e, item.id, name, i)} onDblClick={() => setTime(kf.t)} />;
                })}
              </div>
            );
          })}
          {win.after > 0 && <div class="tl-spacer" style={{ height: win.after }} />}
          <div class="tl-out" style={{ left: X(c.duration), width: TRACK_PAD }} />
          {snapAt !== null && <div class="tl-snap" style={{ left: X(snapAt) }} />}
          {band && <div class="tl-band" style={{ left: band.x, top: band.y, width: band.w, height: band.h }} />}
          <Playhead x={X} />
        </div>
      </div>
    </div>
  );
}

/**
 * The waveform of a sound file in a box `width` pixels wide: the file from
 * `offset` seconds, `seconds` of the composition played at `rate`; its file
 * read once in the background (the timeline's clips, the studio's storyboard).
 */
export function Wave({ asset, offset, seconds, rate, width, class: cls }: { asset: string; offset: number; seconds: number; rate: number; width: number; class?: string }) {
  void wavesReady.value;
  const r = preview.renderer;
  if (!r || width < 8) return null;
  let url: string;
  try { url = r.assets.url(asset); } catch { return null; }
  const view = prefs.value.waveView;
  if (view === 'spectrogram') return <ClipSpectrogram url={url} offset={offset} seconds={seconds} rate={rate} width={width} class={cls} />;
  const p = peaksOf(url);
  if (!p) return null;
  // the parts of the file at full scale, in red (plan M10)
  const clips = clipMarks(p, offset, seconds, rate, width);
  return <svg class={cls} viewBox={`0 0 ${width} 100`} preserveAspectRatio="none" aria-hidden="true" data-wave={view}>
    <path d={wavePath(p, offset, seconds, rate, width, view)} />
    {clips.map(([a, b], i) => <rect key={i} class="wave-clip" x={a} y={0} width={b - a} height={100} />)}
  </svg>;
}

/** a clip's spectrogram (plan M10): its frequencies over time, the low ones at the bottom */
function ClipSpectrogram({ url, offset, seconds, rate, width, class: cls }: { url: string; offset: number; seconds: number; rate: number; width: number; class?: string }) {
  void wavesReady.value;
  const canvas = useRef<HTMLCanvasElement>(null), sp = spectrogramOf(url), w = Math.min(4096, Math.max(1, Math.round(width)));
  useLayoutEffect(() => {
    const c = canvas.current;
    if (c && sp) drawSpectrogram(c.getContext('2d')!, sp, offset, seconds, rate, c.width, c.height);
  });
  if (!sp) return null;
  return <canvas ref={canvas} class={`${cls ?? ''} spectrogram`} width={w} height={48} aria-hidden="true" data-spectrogram />;
}

/** the waveform of an audio clip */
function ClipWave({ layer, from, seconds, width }: { layer: Layer; from: number; seconds: number; width: number }) {
  const asset = staticValue(layer.props?.audio);
  if (typeof asset !== 'string') return null;
  const rate = Number(staticValue(layer.props?.rate) ?? 1) || 1, offset = Number(staticValue(layer.props?.start) ?? 0) + (from - (layer.in ?? 0)) * rate;
  return <Wave class="wave" asset={asset} offset={offset} seconds={seconds} rate={rate} width={width} />;
}

/** a web scene's captured pictures along its bar, one every 64 px (a scene not captured yet has none to show) */
function SceneFilm({ layer, from, seconds, width }: { layer: Layer; from: number; seconds: number; width: number }) {
  void filmVersion.value;
  const canvas = useRef<HTMLCanvasElement>(null);
  const frames = staticValue(layer.props?.frames), fps = Number(staticValue(layer.props?.fps) ?? 30) || 30;
  const slots = Math.min(Math.ceil(width / FILM_W), Math.floor(8192 / FILM_W));
  const ok = Array.isArray(frames) && frames.length > 0 && width >= 60 && slots > 0;
  useLayoutEffect(() => {
    const c = canvas.current;
    if (!c || !ok) return;
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, c.width, c.height);
    for (let i = 0; i < slots; i++) {
      const mid = from + ((i + 0.5) * seconds) / slots;
      const id = frames[Math.max(0, Math.min(frames.length - 1, Math.floor(mid * fps + 1e-6)))];
      const picture = typeof id === 'string' ? assetData(id) as CanvasImageSource | undefined : undefined;
      if (picture) g.drawImage(picture, i * FILM_W, 0, FILM_W, FILM_H);
    }
  });
  if (!ok) return null;
  return <canvas ref={canvas} class="film" width={slots * FILM_W} height={FILM_H} aria-hidden="true" />;
}

/** a thumbnail of the file every 64 px of the clip: the video seen at a glance, decoded in the background */
function ClipFilm({ layer, from, seconds, width }: { layer: Layer; from: number; seconds: number; width: number }) {
  void filmVersion.value;
  const canvas = useRef<HTMLCanvasElement>(null);
  const asset = staticValue(layer.props?.video);
  const rate = Number(staticValue(layer.props?.rate) ?? 1) || 1;
  const start = Math.max(0, Number(staticValue(layer.props?.start) ?? 0) || 0);
  const looping = staticValue(layer.props?.loop) === true, loopEnd = Number(staticValue(layer.props?.loopEnd) ?? 0);
  // at most 128 slots: the canvas never passes what a browser takes (8192 px) and the CSS stretches it over the clip
  const slots = Math.min(Math.ceil(width / FILM_W), Math.floor(8192 / FILM_W));
  const ok = typeof asset === 'string' && width >= 60 && slots > 0;
  useLayoutEffect(() => {
    const c = canvas.current;
    if (!c || !ok || typeof asset !== 'string') return;
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, c.width, c.height);
    const len = (looping ? loopEnd : 0) - start;
    for (let i = 0; i < slots; i++) {
      const mid = from + ((i + 0.5) * seconds) / slots;
      let src = start + (mid - (layer.in ?? 0)) * rate;
      if (looping && len > 0.001) src = start + (((src - start) % len) + len) % len;
      const th = filmThumb(asset, src);
      if (th) g.drawImage(th, i * FILM_W, 0, FILM_W, FILM_H);
    }
  });
  if (!ok) return null;
  return <canvas ref={canvas} class="film" width={slots * FILM_W} height={FILM_H} aria-hidden="true" />;
}

/** what a modified drag is called in the history */
const TOOL_LABEL = { roll: m('timeline.roll'), slip: m('timeline.slip'), slide: m('timeline.slide') };


/** a transition on the cut into this clip, its length: the operations, or a toast saying why not */
function putTransition(compId: string, id: string, choice: TransitionChoice, duration: number, quiet = false, cutAt?: number): Op[] | null {
  const plan = transitionPlan(S.doc.peek(), compId, id, choice, duration, fileLength, S.registry.peek(), cutAt === undefined ? {} : { cutAt });
  if ('error' in plan) {
    // the files short of frames: what to do is asked beside the clip (plan G5.3)
    if (!quiet && plan.error === 'no-handle') shortFilesChoice(compId, id, choice, duration, cutAt, t('timeline.transitionName', { name: choiceName(choice, S.registry.peek()) }), plan.missing ?? 0);
    else if (!quiet) toast(t('timeline.noCutHere'), 'error');
    return null;
  }
  return plan.ops;
}

/**
 * The transition of a clip as a band over its start (plan G5.2): each edge stretches it alone, the cut staying
 * where it is; its menu places it centred on the cut, before it or after it
 */
function TransitionBand({ compId, id, layer, k }: { compId: string; id: string; layer: Layer; k: number }) {
  const tr0 = transitionOf(layer);
  if (!tr0) return null;
  const choice = choiceOf(tr0), name = choiceName(choice, S.registry.peek());
  const d0 = Number(staticValue(tr0.props?.duration)) || 0.5, a0 = layer.in ?? 0, f0 = cutFraction(tr0), cut = a0 + d0 * f0, end = a0 + d0;
  const drag = (edge: 'left' | 'right') => (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const fps = comp.peek().fps, x0 = e.clientX, frame = 1 / fps;
    let ops: Op[] | null = null;
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - x0) / k;
      // the left edge moves the start, the end kept; the right edge the end, the start kept; neither crosses the cut
      const a = edge === 'left' ? Math.min(snap(a0 + dx, fps), cut, end - frame) : a0;
      const b = edge === 'right' ? Math.max(snap(end + dx, fps), cut, a0 + frame) : end;
      const d = b - a;
      ops = Math.abs(d - d0) < 1e-6 ? null : putTransition(compId, id, choice, d, true, (cut - a) / d);
      if (ops) draft(ops); else cancelDraft();
    };
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      if (ops) commit(t('timeline.transitionName', { name }), ops); else cancelDraft();
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };
  // a click: the clip chosen and the transition's settings shown in the inspector; a double click: the Library's
  // transitions, played on this cut, to change it (plan G3)
  const settings = () => { select([id]); S.focusProp.value = `${id}.effects.${tr0.id}.duration`; };
  const place = (f: number, label: string) => { const ops = putTransition(compId, id, choice, d0, false, f); if (ops) commit(label, ops); };
  const menu = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    openMenu(e, [
      { section: t('timeline.transitionPlace') },
      ...([[0.5, t('timeline.centredOnCut')], [1, t('timeline.beforeCut')], [0, t('timeline.afterCut')]] as const).map(([f, label]) => ({ label, check: Math.abs(f0 - f) < 0.02, onClick: () => place(f, label) })),
      'sep',
      { label: t('timeline.transitionSettings'), icon: 'sliders', onClick: settings },
      // a push, a slide, a whip or a zoom: the shots' own movement read again (plan G11)
      ...(followsShots(tr0) ? [{ label: t('timeline.followShots'), icon: 'arrow' as const, detail: t('timeline.followShotsHint'), onClick: () => { void followShots(compId, [id], false); } }] : []),
      { label: t('timeline.moreTransitions'), icon: 'grid4', onClick: () => { select([id]); showLibrary('transitions'); } },
      { label: t('timeline.makeDefaultTransition'), icon: 'star', onClick: () => makeDefault(id) },
      { label: t('timeline.removeTransition'), icon: 'x', onClick: () => removeTransitions([id]) },
    ]);
  };
  return (
    <span class="tr-band" style={{ width: d0 * k }} role="button" tabIndex={-1} title={t('timeline.transitionBand', { name, seconds: d0.toFixed(2) })}
      onPointerDown={(e) => { if (e.button === 0) e.stopPropagation(); }} onClick={(e) => { e.stopPropagation(); settings(); }}
      onDblClick={(e) => { e.stopPropagation(); select([id]); showLibrary('transitions'); }} onContextMenu={menu}>
      <span class="tr-edge left" onPointerDown={drag('left')} />
      {f0 > 0.02 && f0 < 0.98 && <span class="tr-cut" style={{ left: d0 * f0 * k }} aria-hidden="true" />}
      <span class="tr-edge" onPointerDown={drag('right')} />
    </span>
  );
}

/**
 * A text's animators as bands over the clip's top (plan I5.4): dragged, the sweep starts later or earlier; its far
 * edge (an exit's near one) makes it longer or shorter. A click shows the animators in the inspector.
 */
function AnimatorBands({ compId, id, layer, span, k }: { compId: string; id: string; layer: Layer; span: number; k: number }) {
  const list = (layer.props?.animators ?? undefined) as TextAnimator[] | undefined;
  const bands = Array.isArray(list) ? animatorBands(list, span) : [];
  if (!bands.length) return null;
  const drag = (band: AnimatorBand, how: 'move' | 'length') => (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const fps = comp.peek().fps, x0 = e.clientX, len = band.to - band.from;
    let ops: Op[] | null = null;
    const move = (ev: PointerEvent) => {
      const dx = snap((ev.clientX - x0) / k, fps);
      // an exit grows towards the clip's start: its near edge is the one dragged
      const scale = how === 'length' ? Math.max(1 / fps, len + (band.role === 'out' ? -dx : dx)) / len : 1;
      const shift = how === 'move' ? Math.max(-band.from, Math.min(span - band.to, dx)) : 0;
      ops = shift || scale !== 1 ? [animatorsOp(compId, id, movedAnimators(list!, band, shift, scale))] : null;
      if (ops) draft(ops); else cancelDraft();
    };
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      if (ops) commit(t('timeline.textAnimationChanged'), ops); else cancelDraft();
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };
  return <>{bands.map((band) => {
    const name = band.key.includes(':') ? TEXT_ANIMATION_NAMES[band.key.split(':')[1]]?.title : undefined;
    return (
      <span key={band.key} data-animator-band={band.key} class={`anim-band ${band.role}`} style={{ left: band.from * k, width: Math.max(4, (band.to - band.from) * k) }} role="button" tabIndex={-1}
        title={t('timeline.textAnimationBand', { name: name ? tr(name) : t('timeline.textAnimation'), seconds: (band.to - band.from).toFixed(2) })}
        onPointerDown={drag(band, 'move')} onClick={(e) => { e.stopPropagation(); select([id]); S.focusProp.value = `${id}.animators`; }}>
        <span class={`anim-edge${band.role === 'out' ? ' left' : ''}`} onPointerDown={drag(band, 'length')} />
      </span>
    );
  })}</>;
}

/** a clip's entrance or exit alone as a band over its start or its end (plan G6): its inner edge changes its length */
function LoneBand({ compId, id, layer, k, edge }: { compId: string; id: string; layer: Layer; k: number; edge: 'in' | 'out' }) {
  const tr0 = loneTransitionOf(layer, edge);
  if (!tr0) return null;
  const choice = choiceOf(tr0), name = choiceName(choice, S.registry.peek()), d0 = Number(staticValue(tr0.props?.duration)) || 0.5;
  const span = (layer.out ?? comp.peek().duration) - (layer.in ?? 0);
  const drag = (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const fps = comp.peek().fps, x0 = e.clientX;
    let ops: Op[] | null = null;
    const move = (ev: PointerEvent) => {
      const d = Math.min(span, Math.max(1 / fps, snap(d0 + ((edge === 'in' ? 1 : -1) * (ev.clientX - x0)) / k, fps)));
      ops = Math.abs(d - d0) < 1e-6 ? null : lonePlan(S.doc.peek(), compId, id, choice, edge, d, S.registry.peek());
      if (ops) draft(ops); else cancelDraft();
    };
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      if (ops) commit(t('timeline.transitionName', { name }), ops); else cancelDraft();
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };
  const settings = () => { select([id]); S.focusProp.value = `${id}.effects.${tr0.id}.duration`; };
  const menu = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    openMenu(e, [
      { label: t('timeline.transitionSettings'), icon: 'sliders', onClick: settings },
      { label: t('timeline.removeTransition'), icon: 'x', onClick: () => commit(t('timeline.removeTransition'), withoutLoneOps(S.doc.peek(), compId, id, edge)) },
    ]);
  };
  return (
    <span class={`tr-band lone ${edge}`} style={{ width: d0 * k }} role="button" tabIndex={-1} title={edge === 'in' ? t('timeline.entranceBand', { name, seconds: d0.toFixed(2) }) : t('timeline.exitBand', { name, seconds: d0.toFixed(2) })}
      onPointerDown={(e) => { if (e.button === 0) e.stopPropagation(); }} onClick={(e) => { e.stopPropagation(); settings(); }} onContextMenu={menu}>
      <span class={`tr-edge${edge === 'out' ? ' left' : ''}`} onPointerDown={drag} />
    </span>
  );
}

/** the fades of a clip as two handles at its top corners: drag one, the gain follows */
function ClipFades({ compId, id, layer, seconds, k }: { compId: string; id: string; layer: Layer; seconds: number; k: number }) {
  const fi = Number(staticValue(layer.props?.fadeIn) ?? 0) || 0;
  const fo = Number(staticValue(layer.props?.fadeOut) ?? 0) || 0;
  const curve = fadeCurveOf(layer);
  const lap = overlapIn(comp.value, id);
  const drag = (which: 'in' | 'out') => (e: PointerEvent) => {
    if (e.button !== 0 || e.detail > 1) return;
    e.preventDefault();
    e.stopPropagation();
    const fps = comp.peek().fps, max = Math.max(0.05, seconds / 2);
    const name = which === 'in' ? 'fadeIn' : 'fadeOut', v0 = which === 'in' ? fi : fo, x0 = e.clientX, dir = which === 'in' ? 1 : -1;
    // a first fade takes the shape chosen in the settings, when the clip has none of its own
    const shape = !(layer.props && 'fadeCurve' in layer.props) && fi <= 0.001 && fo <= 0.001 ? fadeCurveOps(compId, id, layer, prefs.peek().fadeCurve) : [];
    let ops: Op[] = [];
    const move = (ev: PointerEvent) => {
      const v = snap(Math.min(max, Math.max(0, v0 + dir * (ev.clientX - x0) / k)), fps);
      ops = v === v0 ? [] : [{ op: 'add', path: pointer('compositions', compId, 'layers', id, 'props', name), value: +v.toFixed(3) }, ...(v > 0 ? shape : [])];
      if (ops.length) draft(ops); else cancelDraft();
    };
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      if (ops.length) commit(t('timeline.fadeName', { name: which === 'in' ? t('common.fadeIn') : t('common.fadeOut') }), ops); else cancelDraft();
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };
  // a double-click puts the fade of the settings, or takes the one there away
  const toggle = (which: 'in' | 'out') => (e: MouseEvent) => {
    e.stopPropagation();
    const shape = !(layer.props && 'fadeCurve' in layer.props) && fi <= 0.001 && fo <= 0.001 ? fadeCurveOps(compId, id, layer, prefs.peek().fadeCurve) : [];
    const ops = toggleFadeOps(compId, id, layer, which, prefs.peek().fadeSeconds, seconds);
    commit(t('timeline.fadeName', { name: which === 'in' ? t('common.fadeIn') : t('common.fadeOut') }), [...ops, ...((ops[0] as { value: number }).value > 0 ? shape : [])]);
  };
  // a right click chooses the shape of both fades
  const shapes = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    openMenu(e, [{ section: t('timeline.fadeShape') }, ...FADE_CURVES.map((c) => ({ label: fadeCurveName(c), check: c === curve, onClick: () => { const ops = fadeCurveOps(compId, id, layer, c); if (ops.length) commit(t('timeline.fadeShapeName'), ops); } }))]);
  };
  const max = Math.max(0.05, seconds / 2);
  const width = (v: number) => Math.min(100, (Math.min(v, max) / seconds) * 100) + '%';
  const title = (name: string) => `${name} · ${fadeCurveName(curve)}\n${t('timeline.fadeToggle', { seconds: prefs.value.fadeSeconds })}`;
  return <>
    {lap > 0.001 && <svg class="fade-curve l lap" data-crossfade={lap.toFixed(3)} style={{ width: width(lap) }} viewBox="0 0 100 100" preserveAspectRatio="none"><title>{t('timeline.fadeOverlap')}</title><FadeDrawing curve="equalPower" side="in" /><path class="edge" d={fadePath('equalPower', 'out').line} /></svg>}
    {fi > 0.001 && <svg class="fade-curve l" data-fade-curve={curve} style={{ width: width(fi) }} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><FadeDrawing curve={curve} side="in" /></svg>}
    {fo > 0.001 && <svg class="fade-curve r" data-fade-curve={curve} style={{ width: width(fo) }} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><FadeDrawing curve={curve} side="out" /></svg>}
    <span class={`fade-h l${fi > 0.001 ? ' set' : ''}`} data-fade="in" style={{ width: width(fi) }} title={title(t('common.fadeIn'))} onPointerDown={drag('in')} onDblClick={toggle('in')} onContextMenu={shapes} />
    <span class={`fade-h r${fo > 0.001 ? ' set' : ''}`} data-fade="out" style={{ width: width(fo) }} title={title(t('common.fadeOut'))} onPointerDown={drag('out')} onDblClick={toggle('out')} onContextMenu={shapes} />
  </>;
}

/** a sound's volume when it moves (a ducking under a voice, plan M5): its line over the clip, each key dragged up or down (dB) and along */
const GAIN_TOP = 12, GAIN_SPAN = 52;
function GainLine({ compId, id, layer, from, to, k }: { compId: string; id: string; layer: Layer; from: number; to: number; k: number }) {
  const raw = layer.props?.gain as { $k?: { t: number; v: number }[] } | undefined;
  const keys = raw && typeof raw === 'object' && Array.isArray(raw.$k) ? raw.$k : null;
  if (!keys || keys.length < 2 || to <= from) return null;
  const x = (t: number) => ((t - from) / (to - from)) * 100, y = (v: number) => (Math.min(GAIN_SPAN, Math.max(0, GAIN_TOP - v)) / GAIN_SPAN) * 100;
  const path = keys.map((key, i) => `${i ? 'L' : 'M'}${x(key.t).toFixed(2)} ${y(key.v).toFixed(2)}`).join(' ');
  const drag = (i: number) => (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const h = ((e.currentTarget as HTMLElement).parentElement!.getBoundingClientRect().height) || 30, fps = comp.peek().fps;
    const x0 = e.clientX, y0 = e.clientY, k0 = keys[i];
    const lo = i > 0 ? keys[i - 1].t + 1 / fps : -Infinity, hi = i < keys.length - 1 ? keys[i + 1].t - 1 / fps : Infinity;
    let ops: Op[] = [];
    const move = (ev: PointerEvent) => {
      const t = snap(Math.min(hi, Math.max(lo, k0.t + (ev.clientX - x0) / k)), fps);
      const v = Math.round(Math.min(GAIN_TOP, Math.max(GAIN_TOP - GAIN_SPAN, k0.v - ((ev.clientY - y0) / h) * GAIN_SPAN)) * 2) / 2;
      const next = keys.map((key, j) => (j === i ? { ...key, t: +t.toFixed(4), v } : key));
      ops = t === k0.t && v === k0.v ? [] : [{ op: 'replace', path: pointer('compositions', compId, 'layers', id, 'props', 'gain'), value: { ...raw, $k: next } }];
      if (ops.length) draft(ops); else cancelDraft();
    };
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      if (ops.length) commit(t('timeline.gainKey'), ops); else cancelDraft();
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };
  return <div class="gain-line" data-gain-line>
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d={path} /></svg>
    {keys.map((key, i) => <span key={i} class="gain-key" data-gain-key={i} style={{ left: `${x(key.t)}%`, top: `${y(key.v)}%` }} title={`${key.v > 0 ? '+' : ''}${key.v} dB`} onPointerDown={drag(i)} />)}
  </div>;
}

function FadeDrawing({ curve, side }: { curve: FadeCurve; side: 'in' | 'out' }) {
  const { area, line } = fadePath(curve, side);
  return <><path class="cut" d={area} /><path class="edge" d={line} /></>;
}

/** locks a layer, or unlocks it (plan K9): shown always on a locked one, on hover otherwise */
function LockButton({ id, locked }: { id: string; locked: boolean }) {
  return (
    <button class={`tl-lock${locked ? ' on' : ''}`} title={locked ? t('panel.unlock') : t('panel.lock')} aria-pressed={locked} onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => { e.stopPropagation(); commit(t('panel.lock'), lockOps(S.doc.peek(), S.compId.peek(), [id])); }}><Icon name={locked ? 'lock' : 'unlock'} size={12} /></button>
  );
}

/** plays a sound layer alone in the preview, or with the others again */
function SoloButton({ id }: { id: string }) {
  const on = S.solo.value.has(id);
  return (
    <button class={`solo${on ? ' on' : ''}`} title={on ? t('timeline.soloOff') : t('timeline.solo')}
      onClick={(e) => { e.stopPropagation(); const s = new Set(S.solo.value); on ? s.delete(id) : s.add(id); S.solo.value = s; }}>S</button>
  );
}

/** the playhead alone follows every frame, without redrawing the timeline */
function Playhead({ x }: { x: (t: number) => number }) {
  // moved by the compositor (its own layer): the timeline is not repainted at each frame
  return <div class="playhead" style={{ transform: `translateX(${x(S.time.value)}px)` }} />;
}

// ── keyframe edits ───────────────────────────────────────────
export function moveKeysOps(doc: import('@tramme/core').TrammeDoc, compId: string, ids: string[], dt: number): Op[] {
  const ops: Op[] = [];
  for (const [key, idx] of groupKeys(ids)) {
    const [id, name] = key.split('|');
    const raw = rawProp(doc, compId, id, name);
    const keys = keysOf(raw);
    if (!keys) continue;
    const moved = keys.map((kf, i) => (idx.has(i) ? { ...kf, t: +Math.max(0, kf.t + dt).toFixed(5) } : kf)).sort((a, b) => a.t - b.t);
    ops.push({ op: 'replace', path: `${propPath(compId, id, name)}/$k`, value: moved });
  }
  return ops;
}

function easeOps(doc: import('@tramme/core').TrammeDoc, compId: string, ids: string[], ease: unknown): Op[] {
  const ops: Op[] = [];
  for (const [key, idx] of groupKeys(ids)) {
    const [id, name] = key.split('|');
    const keys = keysOf(rawProp(doc, compId, id, name));
    if (!keys) continue;
    for (const i of idx) {
      const { ease: _, ...rest } = keys[i];
      ops.push({ op: 'replace', path: `${propPath(compId, id, name)}/$k/${i}`, value: ease === 'linear' ? rest : { ...rest, ease } });
    }
  }
  return ops;
}

/** how the chosen keys mix a colour towards the next: 'srgb' leaves the key as documents made before had it */
function spaceOps(doc: import('@tramme/core').TrammeDoc, compId: string, ids: string[], space: ColorSpace): Op[] {
  const ops: Op[] = [];
  for (const [key, idx] of groupKeys(ids)) {
    const [id, name] = key.split('|');
    const keys = keysOf(rawProp(doc, compId, id, name));
    if (!keys) continue;
    for (const i of idx) {
      const { space: _, ...rest } = keys[i];
      ops.push({ op: 'replace', path: `${propPath(compId, id, name)}/$k/${i}`, value: space === 'srgb' ? rest : { ...rest, space } });
    }
  }
  return ops;
}

export function deleteKeys(): boolean {
  const ids = S.keys.peek();
  if (!ids.length) return false;
  const doc = S.doc.peek(), compId = S.compId.peek();
  const ops: Op[] = [];
  for (const [key, idx] of groupKeys(ids)) {
    const [id, name] = key.split('|');
    const keys = keysOf(rawProp(doc, compId, id, name));
    if (!keys) continue;
    const left = keys.filter((_, i) => !idx.has(i));
    const path = propPath(compId, id, name);
    ops.push(left.length ? { op: 'replace', path: `${path}/$k`, value: left } : { op: 'replace', path, value: keys[0].v });
  }
  S.keys.value = [];
  return commit(ids.length > 1 ? t('timeline.deleteNKeyframes', { n: ids.length }) : t('common.deleteKeyframe'), ops);
}

export function Bottom() {
  return S.bottomTab.value === 'graph' ? <GraphEditor /> : S.bottomTab.value === 'mixer' ? <Mixer /> : <Timeline />;
}

/** a property's loop, from its row: on when it loops; a menu of how and where (plan L6) */
function LoopButton({ compId, id, name }: { compId: string; id: string; name: string }) {
  const doc = S.doc.value, path = propPath(compId, id, name), lp = loopOf(doc, path);
  const MODE = { cycle: t('loop.cycle'), pingpong: t('loop.pingpong'), offset: t('loop.offset'), continue: t('loop.continue') };
  const WHERE = { after: t('loop.after'), before: t('loop.before'), both: t('loop.both') };
  const set = (next: Loop | null) => commit(next ? t('loop.title') : t('loop.none'), setLoopOps(S.doc.peek(), path, next));
  const menu = (e: MouseEvent) => {
    e.stopPropagation();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect(), cur = lp ?? { mode: 'cycle' as LoopMode, where: 'after' as LoopWhere };
    openMenu({ clientX: r.left, clientY: r.bottom + 2 }, [
      { section: t('loop.title') },
      ...LOOP_MODES.map((m) => ({ label: MODE[m], icon: lp?.mode === m ? 'check' as const : undefined, onClick: () => set({ mode: m, where: cur.where }) })),
      { section: t('loop.where') },
      ...LOOP_WHERES.map((w) => ({ label: WHERE[w], icon: lp?.where === w ? 'check' as const : undefined, onClick: () => set({ mode: cur.mode, where: w }) })),
      ...(lp ? ['sep' as const, { label: t('loop.none'), icon: 'x' as const, onClick: () => set(null) }] : []),
    ]);
  };
  return <button class={`tbtn tl-loop${lp ? ' on' : ''}`} data-loop={`${id}|${name}`} aria-pressed={!!lp} title={lp ? `${t('loop.title')} · ${MODE[lp.mode]} · ${WHERE[lp.where]}` : t('loop.add')} onClick={menu}><Icon name="loop" size={12} /></button>;
}

function useBeats(compId: string, every: Exclude<BeatEvery, 0>): number[] {
  void S.doc.value;
  const [, bump] = useState(0), beats = beatsOf(compId, every);
  const waiting = !beats.length && Object.keys(S.doc.peek().assets).some((a) => a.startsWith('analysis-'));
  useEffect(() => {
    if (!waiting) return;
    let live = true;
    void preview.settled(20_000).then(() => { if (!live) return; beatCache.clear(); bump((n) => n + 1); });
    return () => { live = false; };
  }, [waiting, S.doc.value]);
  return beats;
}

/** the music's waveform and its beats behind the tracks: faint lines while the grid is on, the whole bed under the pointer */
function BeatBed({ compId, beats, X, grid }: { compId: string; beats: number[]; X: (t: number) => number; grid: boolean }) {
  if (!beats.length) return null;
  const bed = musicBed(S.doc.value, compId, assetData), c = S.doc.value.compositions[compId];
  const from = bed?.layer.in ?? 0, to = bed?.layer.out ?? c.duration, rate = Number(staticValue(bed?.layer.props?.rate) ?? 1) || 1;
  return (
    <div class={`tl-beatbed${grid ? ' grid' : ''}`} aria-hidden="true">
      {bed && <div class="bed-wave" style={{ left: X(from), width: Math.max(0, X(to) - X(from)) }}><Wave asset={bed.asset} offset={Number(staticValue(bed.layer.props?.start) ?? 0)} seconds={to - from} rate={rate} width={Math.max(8, Math.round(X(to) - X(from)))} /></div>}
      {beats.slice(0, 4000).map((b) => <span key={b} class="beat" style={{ left: X(b) }} />)}
    </div>
  );
}

/** the beat grid: off, or one beat in 1, 2 or 4 that keys and cuts snap on; and the chosen clips put on the beats (plan L7) */
function BeatGridButton() {
  const every = prefs.value.beatGrid, compId = S.compId.value, beats = useBeats(compId, every || 1);
  const choose = (n: BeatEvery) => setPrefs({ beatGrid: n });
  const open = (e: MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const sel = S.selection.peek().filter((id) => S.doc.peek().compositions[compId]?.layers[id]);
    openMenu({ clientX: r.left, clientY: r.top - 4 }, [
      { section: t('beats.title') },
      ...(beats.length ? [] : [{ label: t('beats.none'), disabled: true, onClick: () => {} }]),
      { label: t('beats.off'), check: every === 0, onClick: () => choose(0) },
      ...BEAT_EVERY.map((n) => ({ label: n === 1 ? t('beats.every1') : t('beats.everyN', { n }), check: every === n, onClick: () => choose(n) })),
      'sep' as const,
      { label: t('beats.onBeats'), icon: 'audio' as const, disabled: !beats.length || !sel.length, onClick: () => snapSelectionToBeats() },
    ]);
  };
  return <button class={`icon-btn beat-grid${every ? ' on' : ''}`} data-beat-grid={every} aria-pressed={!!every} title={t('beats.title')} aria-label={t('beats.title')} onClick={open}><Icon name="audio" /></button>;
}


/** a folder of lanes: its name, how many tracks it holds, and the arrow that folds them (plan L9.3) */
function FolderHeader({ row }: { row: FolderRowT }) {
  const fold = () => { const next = new Set(foldedFolders.peek()); next.has(row.name) ? next.delete(row.name) : next.add(row.name); foldedFolders.value = next; };
  return (
    <div class="tl-name folder" data-folder={row.name} style={{ height: FOLDER_H - 2 }}>
      <button class={`twist${row.folded ? '' : ' open'}`} title={row.folded ? t('tidy.openFolder') : t('tidy.foldFolder')} aria-expanded={!row.folded} onClick={fold}><Icon name="chevron" /></button>
      <Icon name="folder" size={12} />
      <span class="name">{row.name}</span>
      <span class="faint folder-count">{t('tidy.nTracks', { n: row.tracks.length })}</span>
    </div>
  );
}

/** the overview strip: every clip as a line over the whole composition, the markers, the playhead and the view window (plan L10) */
function Minimap({ c, order, scroll, width, total, onScroll }: { c: Composition; order: string[]; scroll: number; width: number; total: number; onScroll: (x: number) => void }) {
  const [left, w] = viewWindow(scroll, width, total), share = (t: number) => `${(Math.max(0, Math.min(1, t / c.duration)) * 100).toFixed(3)}%`;
  const go = (e: PointerEvent) => {
    e.stopPropagation(); e.preventDefault();
    const bar = (e.currentTarget as HTMLElement).getBoundingClientRect(), x0 = e.clientX;
    const inside = (x0 - bar.left) / bar.width >= left && (x0 - bar.left) / bar.width <= left + w;
    // a click outside the window centres it there; a drag moves it
    const start = inside ? scroll : Math.max(0, ((x0 - bar.left) / bar.width - w / 2) * total);
    if (!inside) onScroll(start);
    const move = (ev: PointerEvent) => onScroll(Math.max(0, start + ((ev.clientX - x0) / bar.width) * total));
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  };
  const ids = order.slice(0, 400);
  return (
    <div class="tl-minimap" aria-label={t('timeline.overview')} title={t('timeline.overview')} onPointerDown={go}>
      {ids.map((id, i) => { const l = c.layers[id]; if (!l) return null; const a = l.in ?? 0, b = l.out ?? c.duration; return <i key={id} class="mm-clip" style={{ left: share(a), width: share(b - a), top: `${1 + (i % 3)}px`, background: l.color ?? kindColor(l.type) }} />; })}
      {(c.markers ?? []).map((m) => <i key={m.id} class="mm-marker" style={{ left: share(m.t), ...(m.color ? { background: m.color } : {}) }} />)}
      <i class="mm-head" style={{ left: share(S.time.value) }} />
      <i class="mm-window" style={{ left: `${left * 100}%`, width: `${w * 100}%` }} />
    </div>
  );
}

/** the chosen clips framed in the timeline (Shift+S) */
export function zoomToSelection() {
  const c = comp.peek(), span = selectionSpan(c, S.selection.peek());
  if (span) timelineControl.frame(span[0], span[1]);
}

/** the inner time of an instance with a time curve, drawn under its clip: flat where it is frozen, steeper where faster (plan L12.3) */
function TimeCurve({ compId, id, from, to }: { compId: string; id: string; from: number; to: number }) {
  const doc = S.doc.value, inner = staticValue(doc.compositions[compId]?.layers[id]?.props?.comp);
  const duration = typeof inner === 'string' ? doc.compositions[inner]?.duration ?? 0 : 0, at = innerAt(doc, compId, id);
  const pts = timeCurveSamples((x) => at(x) ?? 0, from, to, duration);
  if (!pts.length) return null;
  return <svg class="time-curve" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points={pts.map(([x, y]) => `${x * 100},${100 - y * 100}`).join(' ')} /></svg>;
}

/** a property's row: a point's two axes on their own curves, or one curve again (plan L13) */
function axesMenu(e: MouseEvent, compId: string, id: string, name: string) {
  const d = S.doc.peek(), point = pointName(name), path = propPath(compId, id, point);
  const raw = getAt(d, path) as Prop | undefined, fps = d.compositions[compId].fps;
  const type = d.compositions[compId]?.layers[id]?.type ?? '', reg = S.registry.peek();
  const vec = point.startsWith('transform.') ? ['transform.position', 'transform.scale', 'transform.anchor'].includes(point) : reg.hasNode(type) && reg.node(type).props[point]?.type === 'vec2';
  if (!vec || raw === undefined) return;
  const split = propKind(raw) === 'split';
  openMenu(e, [split
    ? { label: t('axes.join'), icon: 'link', disabled: !joinOps(d, path, fps).length, onClick: () => commit(t('axes.join'), joinOps(S.doc.peek(), path, fps)) }
    : { label: t('axes.separate'), icon: 'distributeH', disabled: !separateOps(d, path, fps).length, onClick: () => commit(t('axes.separate'), separateOps(S.doc.peek(), path, fps)) }]);
}

/** a clip's speed: frozen at the playhead, reversed, at another speed (its length following), or ramping (plan L14) */
/** how the frame follows its subject, kept while the editor is open (plan N4) */
const following: Required<FollowOptions> & { whole: boolean } = { ...FOLLOW_DEFAULTS, whole: true };
const STEADINESS = { still: { deadZone: 0.08, maxSpeed: 0.15 }, smooth: { deadZone: 0.04, maxSpeed: 0.35 }, quick: { deadZone: 0.02, maxSpeed: 0 } } as const;
const whoLabel = (w: Who) => (w === 'left' ? t('follow.whoLeft') : w === 'right' ? t('follow.whoRight') : w === 'centre' ? t('follow.whoCentre') : t('follow.whoBiggest'));
/** « Follow the subject »: whom, how steadily, a cut when they change, the clip whole over a blur when they don't fit; a person chosen runs it (plan N4) */
function followMenu(at: { clientX: number; clientY: number }, id: string) {
  const again = (patch: Partial<typeof following>) => { Object.assign(following, patch); followMenu(at, id); };
  const steady = (Object.keys(STEADINESS) as (keyof typeof STEADINESS)[]).find((k) => STEADINESS[k].deadZone === following.deadZone && STEADINESS[k].maxSpeed === following.maxSpeed);
  const run = (who: Who) => {
    following.who = who;
    const cmd = listCommands(S.registry.peek()).find((x) => x.name === 'follow-subject'), l = S.doc.peek().compositions[S.compId.peek()].layers[id];
    if (cmd) void runToolCommand(cmd, { layer: id, who, on: following.on, deadZone: following.deadZone, maxSpeed: following.maxSpeed, cut: following.cut, whole: following.whole ? 'blur' : 'off' }, t('follow.said', { name: layerName(id, l) }));
  };
  openMenu(at, [
    { section: t('follow.whom') },
    ...WHO.map((w) => ({ label: whoLabel(w), check: following.who === w, onClick: () => run(w) })),
    'sep',
    { label: t('follow.onFace'), check: following.on === 'face', onClick: () => again({ on: following.on === 'face' ? 'body' : 'face' }) },
    ...(Object.keys(STEADINESS) as (keyof typeof STEADINESS)[]).map((k) => ({ label: k === 'still' ? t('follow.steadyStill') : k === 'smooth' ? t('follow.steadySmooth') : t('follow.steadyQuick'), check: steady === k, onClick: () => again(STEADINESS[k]) })),
    { label: t('follow.cut'), check: following.cut, onClick: () => again({ cut: !following.cut }) },
    { label: t('follow.wholeOption'), check: following.whole, detail: t('follow.wholeHint'), onClick: () => again({ whole: !following.whole }) },
  ]);
}

/** pixelated or blurred, kept while the editor is open (plan N6) */
let hiding: 'pixelate' | 'blur' = 'pixelate';
/** « Hide the faces »: every one, or every one but one person; a choice runs it (plan N6) */
function hideFacesMenu(at: { clientX: number; clientY: number }, id: string) {
  const run = (spare: Who | 'none') => {
    const cmd = listCommands(S.registry.peek()).find((x) => x.name === 'hide-faces'), l = S.doc.peek().compositions[S.compId.peek()].layers[id];
    if (cmd) void runToolCommand(cmd, { layer: id, spare, style: hiding }, t('hideFaces.saidRun', { name: layerName(id, l) }));
  };
  openMenu(at, [
    { section: t('hideFaces.menu') },
    { label: t('hideFaces.all'), onClick: () => run('none') },
    ...WHO.map((w) => ({ label: t('hideFaces.allBut', { who: whoLabel(w).toLowerCase() }), onClick: () => run(w) })),
    'sep',
    { label: t('hideFaces.pixelate'), check: hiding === 'pixelate', onClick: () => { hiding = 'pixelate'; hideFacesMenu(at, id); } },
    { label: t('hideFaces.blur'), check: hiding === 'blur', onClick: () => { hiding = 'blur'; hideFacesMenu(at, id); } },
  ]);
}

function speedMenu(at: { clientX: number; clientY: number }, id: string) {
  const compId = S.compId.peek(), d = S.doc.peek(), c = d.compositions[compId], l = c.layers[id], now = snap(S.time.peek(), c.fps);
  const rate = speedOf(d, compId, id), keep = l.props?.keepPitch === true, span = (l.out ?? c.duration) - (l.in ?? 0);
  const set = (speed: number, pitch = keep) => { const ops = speedOps(S.doc.peek(), compId, id, speed, pitch); if (ops.length) commit(t('speed.set', { n: Math.round(speed * 100) }), ops); };
  const inside = now > (l.in ?? 0) && now < (l.out ?? c.duration);
  openMenu(at, [
    { section: rate === null ? t('speed.ramping') : t('speed.now', { n: Math.round(Math.abs(rate) * 100) }) },
    { label: t('speed.freeze'), icon: 'pause', disabled: l.type !== 'video' || !inside || rate === null, detail: t('speed.freezeHint'), onClick: () => { const r = freezeOps(S.doc.peek(), compId, id, now, 2); if (r) commit(t('speed.freeze'), r.ops); } },
    { label: t('speed.reverse'), icon: 'loop', disabled: rate === null || rate === 0, onClick: () => commit(t('speed.reverse'), reverseOps(S.doc.peek(), compId, id)) },
    'sep',
    ...[0.25, 0.5, 1, 2, 4].map((n) => ({ label: `${n * 100} %`, check: rate !== null && Math.abs(Math.abs(rate) - n) < 1e-6, disabled: rate === null || rate === 0, onClick: () => set(n) })),
    // past four times, a time-lapse: silent, and forwards only (plan N5)
    ...[10, 100].map((n) => ({ label: t('speed.timeLapse', { n }), check: rate !== null && Math.abs(rate - n) < 1e-6, disabled: rate === null || rate <= 0, onClick: () => set(n) })),
    { label: t('speed.custom'), disabled: rate === null || rate === 0, onClick: () => openTextBox(at, { title: t('speed.customTitle'), value: `${Math.round(Math.abs(rate ?? 1) * 100)} %`, placeholder: t('speed.customHint'), done: (text) => { const n = readSpeed(text, span, rate ?? 1); if (n) set(n); else toast(t('speed.unread'), 'info', 3000); } }) },
    { label: t('speed.keepPitch'), check: keep, onClick: () => { const ops = speedOps(S.doc.peek(), compId, id, Math.abs(rate ?? 1), !keep); if (ops.length) commit(t('speed.keepPitch'), ops); } },
    'sep',
    { label: t('speed.rampUp'), disabled: !inside || rate === null || rate === 0, onClick: () => commit(t('speed.rampUp'), rampOps(S.doc.peek(), compId, id, now, now + 1, Math.abs(rate ?? 1) * 2)) },
    { label: t('speed.rampDown'), disabled: !inside || rate === null || rate === 0, onClick: () => commit(t('speed.rampDown'), rampOps(S.doc.peek(), compId, id, now, now + 1, Math.abs(rate ?? 1) / 2)) },
  ]);
}
