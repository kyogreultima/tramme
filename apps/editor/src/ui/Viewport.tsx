// The viewport: the picture rendered by the engine, and over it, in
// composition pixels, the selection gizmos, safe zones and grid. Direct
// manipulation edits position, scale and rotation through the same ops as
// the inspector (a key at the current time when the property is animated).

import { signal } from '@preact/signals';
import { movePaintHandle, paintEdit, paintGuide, paintHandles } from '../paint-handles.ts';
import { alignVertices, isCorner, moveVertices, pickedOn, pickedVertices, pickVertex, removeVertices, toggleSmooth, VERTEX_ALIGN } from '../vertices.ts';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { animatedProps, subtree, actionArea, Evaluator, safeArea, getAt, layerActive, pointer, propKind, anchorShift, setPathTangent, insertPathVertex, nearestOnPath, pathD, localFrame, neighbourDrawings, type Composition, type TrammeDoc, type EvaluatedLayer, type Handle, type Paint, type PathValue, type Prop, type Rect, type Vec2 } from '@tramme/core';
import { drawingRect } from '@tramme/nodes';
import { ALIGN_WAYS, alignSelection, alignToLabel, canPaste, distributeSelection, pasteHere, pasteInPlace, sameSizeSelection } from './layer-actions.ts';
import { commandItem } from './command-actions.ts';
import { TextInPicture, type Writing } from './TextInPicture.tsx';
import { CropInPicture, type Cropping } from './CropInPicture.tsx';
import { croppable, type CropProps } from '../crop.ts';
import { cornerResize, keepsProportion } from '../deform.ts';
import { clampZoom, frameBoxView, MAX_ZOOM, MIN_ZOOM, panAbout, spacePan, viewControl, zoomStep } from '../view-zoom.ts';
import { addKeyOps, bendOps, defaultBend, draggedBend, moveKeyOps, nearestDot, pathTimes, positionKeys } from '../motion-path.ts';
import { atLevel, enterGroup, marqueeHits, rectBetween } from '../select-picture.ts';
import { addGuideOps, clearGuidesOps, gridColumns, gridLines, lockGuidesOps, moveGuideOps, rulerMarks, type GuideAxis } from '../guides.ts';
import { SNAP_PX, snapAngle, snapCorner, snapMove, snapPoint, snapTargets, type SnapGap, type SnapLine, type SnapTargets } from '../snap-picture.ts';
import { commonBox, cornerScale, deltaIn, movedPositions, scaledAbout, transformManyOps, turnedAbout, type Affine, type Placed } from '../move-many.ts';
import { comp, commit, draft, cancelDraft, S, select, viewDoc, previewDoc, toast, uiTime } from '../state.ts';
import { decide } from '../ai/conversation.ts';
import { editAtOps, freshId, flatTree, layerPropPointer, insertOps, layerColors, layerName, newLayer, parentOf, propPath, rawProp, topLayers } from '../model.ts';
import { DepthPanel } from './DepthPanel.tsx';
import { CAMERA_DEFAULTS, pannedBy, zoomedBy, type Cam } from '../depth-view.ts';
import { CLICK_PX, DRAW_TOOLS, dragBox, drawnLayer, intoLayer, lineShape, pencilPath, penPath, snap45, toolForKey, type Drawn, type DrawTool, type PenPoint } from '../draw-tools.ts';
import { assetData, preview, previewInfo, previewReady } from '../preview.ts';
import { prefs, setPrefs, settingsOpen, type Preferences } from '../settings.ts';
import { boxPoints, onionTimes } from '../onion.ts';
import { ParentAround } from './InPlace.tsx';
import { sandboxedDoc } from '../installed.ts';
import { pluginHost } from '../plugins/index.ts';
import { ensureDeclared, ensureSandboxDoc, moduleItemsOf } from '../plugins/sandbox-draw.ts';
import { fileProject, sameFileProject } from '../files.ts';
import { handheld, NumberField, openMenu, Popover, shownKey, type MenuItem } from './controls.tsx';
import { ProblemsButton } from './ProblemsPanel.tsx';
import { curtainOn, hasVariants, ProposalCurtain, ProposalTools, VariantsView } from './ProposalDetails.tsx';
import { Icon } from './icons.tsx';
import { m, num, t, tr } from '../i18n/index.ts';
import { picking, pixelAt } from '../dropper.ts';
import { grading, Scopes } from './Scopes.tsx';
import { Loader } from './Logo.tsx';
import { plainRenderMessage, readyRenderer } from '../render-message.ts';
import { WebSceneFrames } from './WebSceneFrames.tsx';
import { apply, boxOfLayers, corners, geometry, outline, poly, worldBox, type Geo } from './geometry.ts';
import { colourOps, frameRect, measureGaps } from '../measure.ts';
import { Loupe, PointerCoords, pointerAt } from './MeasureOverlay.tsx';
import { watchHost, WatchControls, WatchInterface } from './WatchMode.tsx';
import { watching } from '../watch.ts';
import { openLayerMenu } from './LeftPanel.tsx';
import { carriesFiles, draggedCount, dropHint, dropOnFrame, dropOnPicture, takeDrag } from './file-drop.tsx';
import { isPanel, panelAt, swapPanelsOps } from '../split-panels.ts';
import { ASSET_MIME, COMP_MIME } from './timeline/assets-drag.ts';
import { frameUnder } from '../frame-fill.ts';
import { actsOnLayers, dropShelf, SHELF_MIME, shelfDragged } from './shelf-take.ts';

/** a finger rather than a mouse: bigger handles */
const coarse = handheld();
const zoom = signal<'fit' | number>('fit');
const pan = signal<Vec2>([0, 0]);

function inside(g: Geo, p: Vec2): boolean {
  const q = g.matrix.inverse().transformPoint(new DOMPoint(p[0], p[1]));
  const b = g.bounds;
  return q.x >= b.x && q.x <= b.x + b.w && q.y >= b.y && q.y <= b.y + b.h;
}

/** safe zones for the frame's shape: social vertical, or broadcast action and title safe (the areas from the core, which the checks and the recipes keep text in) */
function safeZones(c: Composition): { label: string; rect: Rect }[] {
  const { width: W, height: H } = c;
  if (H / W > 1.6) return [{ label: t('viewport.socialSafeZoneReels'), rect: safeArea(W, H) }];
  return [{ label: t('viewport.action'), rect: actionArea(W, H) }, { label: t('viewport.titles'), rect: safeArea(W, H) }];
}

const MOTION_LABEL = { auto: m('common.automatic'), full: m('common.full'), half: m('common.half'), quarter: m('common.quarter') } as const;

/** the preview's quality, at hand: the main choices, and the settings for the rest */
function QualityButton() {
  const p = prefs.value, info = previewInfo.value;
  const reduced = info.scale < info.still - 1e-6;
  const menu = (e: MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const pick = <K extends keyof Preferences>(k: K, v: Preferences[K], label: string): MenuItem => ({ label, icon: p[k] === v ? 'check' : undefined, onClick: () => setPrefs({ [k]: v } as Partial<Preferences>) });
    openMenu({ clientX: r.left, clientY: r.bottom + 4 }, [
      { section: t('common.inMotion') },
      ...(['auto', 'full', 'half', 'quarter'] as const).map((v) => pick('motion', v, t(MOTION_LABEL[v]))),
      'sep', { section: t('common.whenStill') },
      pick('still', 'display', t('common.displayedSize')), pick('still', 'full', t('common.fullResolution')),
      'sep', { section: t('common.motionBlur') },
      pick('blur', 'document', t('common.document')), pick('blur', 'limited', t('viewport.limited4')), pick('blur', 'off', t('common.off')),
      'sep',
      { label: t('viewport.allSettings'), icon: 'gear', hint: 'Ctrl+,', onClick: () => { settingsOpen.value = true; } },
    ]);
  };
  return (
    <button data-tour="quality" class={`btn ghost sm quality${reduced ? ' reduced' : ''}`} onClick={menu}
      title={t('viewport.previewQualityExportsStay', { mode: t(MOTION_LABEL[p.motion]), n: Math.round(info.scale * 100) })}>
      <Icon name="frame" /><span>{reduced ? `${Math.round(info.scale * 100)} %` : t('viewport.sharp')}</span>
    </button>
  );
}

export interface ViewportProps {
  /** the studio's stage: the picture alone, no toolbar, banner, outlines nor handles (the studio shows its own) */
  bare?: boolean;
  /** room kept free around the picture, in pixels: top, right, bottom, left (what floats over the stage) */
  inset?: [number, number, number, number];
  /** drawn over the picture and sized like it (the studio's pins) */
  overlay?: ComponentChildren;
  /** a press on the picture, in composition pixels, taken before the selection sees it (a note pinned): true when taken; hit: the layer under it */
  intercept?: (p: Vec2, e: PointerEvent, hit: () => string | null, toComp: (e: { clientX: number; clientY: number }) => Vec2) => boolean;
}

/** the room the atelier keeps around the picture: its toolbar above */
const INSET: [number, number, number, number] = [60, 28, 32, 28];
const NO_INSET: [number, number, number, number] = [0, 0, 0, 0];

export function Viewport({ bare: bareProp = false, inset: insetProp = INSET, overlay: overlayProp, intercept: interceptProp }: ViewportProps = {}) {
  // the film watched full screen (plan K21): the picture alone, fitted, nothing to edit on it
  const watched = !!watching.value;
  const bare = bareProp || watched, inset = watched ? NO_INSET : insetProp, overlay = watched ? null : overlayProp, intercept = watched ? undefined : interceptProp;
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => { watchHost.el = host.current; return () => { if (watchHost.el === host.current) watchHost.el = null; }; }, []);
  const stageRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [box, setBox] = useState({ w: 800, h: 600 });
  const [hover, setHover] = useState<string | null>(null);
  const [spaceDown, setSpace] = useState(false);
  // Alt held: the gaps from the chosen layers to the one under the pointer, or to the frame (plan K19)
  const [altDown, setAlt] = useState(false);
  /** the lines and gaps a gesture snaps to, while it does (plan K2) */
  const [snapped, setSnapped] = useState<{ lines: SnapLine[]; gaps: SnapGap[] } | null>(null);
  /** a guide being pulled from a ruler, where it is now (plan K3) */
  const [pulling, setPulling] = useState<{ axis: GuideAxis; at: number } | null>(null);
  /** the guide whose exact place is being typed, and the element its field opens from */
  const [placing, setPlacing] = useState<{ axis: GuideAxis; index: number; anchor: HTMLElement } | null>(null);
  const lastGuidePress = useRef<{ key: string; at: number } | null>(null);
  /** the rectangle being dragged over the empty picture (plan K5) */
  const [marquee, setMarquee] = useState<{ a: Vec2; b: Vec2 } | null>(null);
  /** the text being written in, in the picture (plan K6) */
  const [writing, setWriting] = useState<Writing | null>(null);
  const writingGeo = useRef<{ id: string; g: Geo } | null>(null);
  /** the image or video being cropped (plan K10), with its place when the crop began: the crop is drawn in that space */
  const [cropping, setCropping] = useState<(Cropping & { g: Geo }) | null>(null);
  /** the stroke the pencil is drawing, and the points the pen has laid with where the pointer is (plan K12) */
  const [stroke, setStroke] = useState<Vec2[] | null>(null);
  const [pen, setPen] = useState<{ points: PenPoint[]; at: Vec2 | null } | null>(null);
  /** the pen draws a mask of the chosen layer instead of a new shape (plan J7.1) */
  const [penMask, setPenMask] = useState(false);
  const c = comp.value, doc = viewDoc.value, now = uiTime.value, playing = S.playing.value, compId = S.compId.value;
  const projectId = S.project.value?.id, docUrl = S.docUrl.value;
  const reg = S.registry.value;
  const isolated = prefs.value.sandboxPreview || sandboxedDoc(doc), ready = previewReady.value;
  const ev = useMemo(() => new Evaluator(doc, reg, { data: assetData, allowExpressions: !isolated }), [doc, reg, isolated]);
  const [remote, setRemote] = useState<{ doc: TrammeDoc; projectId: string; docUrl: string; compId: string; t: number; layers: Map<string, EvaluatedLayer>; error?: string } | null>(null);
  const currentRemote = remote?.doc === doc && remote.projectId === projectId && remote.docUrl === docUrl && remote.compId === compId && remote.t === now ? remote : null;
  useEffect(() => {
    // the preview still loading or playing: the reading waits for it (ready/playing changes) and says nothing
    if (!isolated || !ready || playing) return;
    const ids = flatTree(c).map((item) => item.id);
    if (!ids.length) return;
    const project = fileProject();
    let live = true;
    const timer = setTimeout(() => { void (async () => {
      try {
        const renderer = readyRenderer();
        const base = new URL(project.docUrl, location.href).href;
        const host = pluginHost(base);
        await ensureDeclared(host, moduleItemsOf(doc, base));
        if (!live || !sameFileProject(project)) return;
        ensureSandboxDoc(host, { doc, docUrl: base, loaded: (id) => { try { return renderer.assets.get(id); } catch { return null; } } });
        const layers = new Map<string, EvaluatedLayer>(), errors: string[] = [];
        for (let i = 0; i < ids.length; i += 64) {
          const samples = await host.evaluateLayers(ids.slice(i, i + 64), now, compId);
          if (!live || !sameFileProject(project)) return;
          for (const sample of samples) {
            if ('err' in sample) { errors.push(`${sample.id}: ${sample.err}`); continue; }
            const layer = c.layers[sample.id];
            if (!layer || !reg.hasNode(layer.type)) continue;
            layers.set(sample.id, { id: sample.id, layer, node: reg.node(layer.type), props: sample.props, transform: sample.transform,
              effects: [], masks: sample.masks, children: [], clip: null });
          }
        }
        if (live && sameFileProject(project)) setRemote({ doc, projectId: project.id, docUrl: project.docUrl, compId, t: now, layers, error: errors[0] });
      } catch (e) {
        if (live && sameFileProject(project)) setRemote({ doc, projectId: project.id, docUrl: project.docUrl, compId, t: now, layers: new Map(), error: (e as Error).message });
      }
    })(); }, 40);
    return () => { live = false; clearTimeout(timer); };
  }, [doc, compId, now, isolated, ready, playing, projectId, docUrl, reg]);
  const layerAt = (id: string): EvaluatedLayer | null => {
    if (isolated) return currentRemote?.layers.get(id) ?? null;
    return ev.layerAt(id, now, compId);
  };

  useLayoutEffect(() => {
    stageRef.current!.prepend(preview.canvas);
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(host.current!);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const down = (e: KeyboardEvent) => { if (e.code === 'Space' && (e.target as HTMLElement).tagName !== 'INPUT' && (e.target as HTMLElement).tagName !== 'TEXTAREA') setSpace(true); if (e.key === 'Alt') setAlt(true); };
    const up = (e: KeyboardEvent) => { if (e.code === 'Space') setSpace(false); if (e.key === 'Alt') setAlt(false); };
    const away = () => setAlt(false);
    addEventListener('keydown', down); addEventListener('keyup', up); addEventListener('blur', away);
    return () => { removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('blur', away); };
  }, []);

  const [inTop, inRight, inBottom, inLeft] = inset;
  const fit = Math.min((box.w - inLeft - inRight) / c.width, (box.h - inTop - inBottom) / c.height);
  const scale = zoom.value === 'fit' || watched ? Math.max(0.02, fit) : zoom.value;
  const sw = c.width * scale, sh = c.height * scale;
  // the preview renders at the displayed size (device pixels), in a few steps to avoid resizing all the time
  useEffect(() => {
    const need = scale * (window.devicePixelRatio || 1);
    const k = [0.25, 0.375, 0.5, 0.75, 1].find((s) => s >= need - 0.01) ?? 1;
    if (S.previewScale.peek() !== k) S.previewScale.value = k;
  }, [scale]);
  /** where a picture of this size sits before the view is moved */
  const origin = (w: number, h: number): Vec2 => [inLeft + (box.w - inLeft - inRight - w) / 2, inTop + (box.h - inTop - inBottom - h) / 2];
  const left = origin(sw, sh)[0] + (watched ? 0 : pan.value[0]), top = origin(sw, sh)[1] + (watched ? 0 : pan.value[1]);

  /** pointer to composition pixels */
  const toComp = (e: { clientX: number; clientY: number }): Vec2 => {
    const r = stageRef.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height];
  };

  // hit test, top first, deepest layers before their group
  const pick = (p: Vec2): string | null => {
    for (const it of flatTree(c)) {
      const l = it.layer;
      if (l.visible === false || l.locked || l.type === 'audio' || !layerActive(l, c, now)) continue;
      if (l.children) continue;
      let ok = true;
      for (let q = it.parent; q; q = parentOf(c, q)) { const pl = c.layers[q]; if (pl.visible === false || !layerActive(pl, c, now)) ok = false; }
      if (!ok) continue;
      const g = geometry(layerAt, c, it.id, now);
      if (g && g.bounds.w * g.bounds.h < c.width * c.height * 0.98 && inside(g, p)) return it.id;
    }
    // full-frame layers last: they would always win
    for (const it of flatTree(c)) {
      const l = it.layer;
      if (l.visible === false || l.locked || l.children || l.type === 'audio' || !layerActive(l, c, now)) continue;
      const g = geometry(layerAt, c, it.id, now);
      if (g && inside(g, p)) return it.id;
    }
    return null;
  };

  const selected = S.selection.value.filter((id) => c.layers[id]);
  const geo = !bare && selected.length === 1 ? geometry(layerAt, c, selected[0], now) : null;
  // the chosen vertices (plan J7.2): shared with the inspector; the path they belong to, a node's path property or a
  // mask's ('masks.<id>.path'), and the last one pressed, whose tangents show
  const vp = pickedVertices.value;
  const vertexPath = vp && geo && vp.layer === geo.layer.id ? vp.prop : null;
  const vertex = vertexPath && vp ? vp.list[vp.list.length - 1] : null;
  const setVertex = (i: number | null, prop: string | null = null) => pickVertex(selected[0] ?? '', prop ?? '', i);
  useEffect(() => { setVertex(null); if (paintEdit.peek() && paintEdit.peek()!.layer !== selected[0]) paintEdit.value = null; }, [selected[0]]);

  /** where a property lives in the document */
  const pathOf = (id: string, name: string) => layerPropPointer(S.doc.peek(), compId, id, name);
  /** a property's name for the undo list */
  const labelOf = (g: Geo, name: string) => (name.startsWith('masks.') ? t('inspector.masks') : t(g.layer.node.props[name]?.label ?? name));
  const canEdit = (id: string, name: string) => {
    const raw = getAt(S.doc.peek(), pathOf(id, name)) as Prop | undefined;
    const k = raw === undefined ? 'static' : propKind(raw);
    if (k === 'expression' || k === 'link') { toast(k === 'link' ? t('viewport.nameIsDrivenBy', { name: name.replace('transform.', '') }) : t('viewport.nameIsDrivenByAn', { name: name.replace('transform.', '') })); return false; }
    return true;
  };
  const opsFor = (id: string, name: string, v: unknown) => editAtOps(S.doc.peek(), pathOf(id, name), v, S.time.peek(), c.fps);

  // ── snapping in the picture (plan K2) ──
  /** what a gesture snaps to, worked out when it starts: the frame, the other layers shown now, the safe zones shown */
  const targetsFor = (moving: string[]): SnapTargets => {
    // what moves, what it holds, and the groups that hold it (they move with it)
    const away = new Set(moving.flatMap((id) => { const up: string[] = []; for (let q = parentOf(c, id); q; q = parentOf(c, q)) up.push(q); return [...subtree(c, id), ...up]; }));
    const boxes = Object.keys(c.layers).filter((id) => !away.has(id) && c.layers[id].visible !== false && layerAt(id)).map((id) => geometry(layerAt, c, id, now)).filter((g): g is Geo => !!g).map((g) => commonBox([outline(g, c)])).filter((b) => b.w > 0.5 || b.h > 0.5);
    return snapTargets(c, boxes, gridLines({ ...c, layoutGrid: S.grid.peek() ? c.layoutGrid : undefined }), S.safe.peek() ? safeZones(c).map((z) => z.rect) : []);
  };
  /** snapping is on: the magnet, and Ctrl (or ⌘) not held */
  const snapOn = (ev: PointerEvent) => S.magnet.peek() && !ev.ctrlKey && !ev.metaKey;
  const tol = () => SNAP_PX / scale;
  const endSnap = () => setSnapped(null);

  useEffect(() => { if (writing && writing.compId !== compId) setWriting(null); if (cropping && cropping.compId !== compId) setCropping(null); }, [compId]);

  // ── choosing in the picture (plan K5) ──
  /** the layer a click at a point chooses: at the level of the group entered (leaving it when the point is outside it) */
  const pickAtLevel = (p: Vec2): string | null => {
    const leaf = pick(p);
    if (!leaf) return null;
    const lv = atLevel(c, leaf, S.entered.peek());
    if (lv.left) S.entered.value = null;
    return lv.id;
  };
  /** every layer under a point, the top one first (the right click's list) */
  const allAt = (p: Vec2): string[] => flatTree(c).filter((it) => {
    const l = it.layer;
    if (l.visible === false || l.children || l.type === 'audio' || !layerActive(l, c, now)) return false;
    const g = geometry(layerAt, c, it.id, now);
    return !!g && inside(g, p);
  }).map((it) => it.id);
  /** the layers a rectangle may choose: those at the level of the group entered, shown, unlocked, on screen now */
  const levelItems = () => {
    const entered = S.entered.peek(), ids = entered ? c.layers[entered]?.children ?? [] : c.order;
    return ids.filter((id) => { const l = c.layers[id]; return l && l.visible !== false && !l.locked && l.type !== 'audio' && layerActive(l, c, now); })
      .map((id) => ({ id, g: geometry(layerAt, c, id, now) })).filter((x): x is { id: string; g: Geo } => !!x.g).map(({ id, g }) => ({ id, pts: outline(g, c) }));
  };
  /** a rectangle over the empty picture: left to right it chooses what it holds whole, right to left what it touches; Shift adds */
  const dragMarquee = (e: PointerEvent) => {
    const a = toComp(e), base = e.shiftKey ? [...selected] : [], items = levelItems();
    let moved = false;
    track((ev2) => {
      const b = toComp(ev2);
      if (!moved && Math.hypot(b[0] - a[0], b[1] - a[1]) * scale < 3) return;
      moved = true;
      setMarquee({ a, b });
      const hits = marqueeHits(items, a, b);
      select([...base, ...hits.filter((id) => !base.includes(id))]);
    }, () => { setMarquee(null); if (!moved && !e.shiftKey) { select([]); S.entered.value = null; } });
  };
  /** a double click on a group's layer: into the group, its child under the pointer chosen */
  const onDblClick = (e: MouseEvent) => {
    if (pen) { finishPen(false); return; }
    if (S.tool.peek() !== 'select') return;
    const leaf = pick(toComp(e));
    if (!leaf) return;
    const r = enterGroup(c, leaf, S.entered.peek());
    if (r) { S.entered.value = r.entered; select([r.choose]); return; }
    // an image or a video: its crop (plan K10)
    const l = c.layers[leaf];
    if (l && (l.type === 'image' || l.type === 'video') && !l.locked) {
      const g = geometry(layerAt, c, leaf, now);
      if (g && croppable(l.type, g.layer.props as Partial<CropProps>)) { select([leaf]); setCropping({ id: leaf, compId, g }); return; }
    }
    write(leaf);
  };
  /**
   * Writing in a text (plan K6): the field over it; a text linked to another writes in that one, a text an expression
   * drives says so; a component's instance opens the component, on its text when it has one to write in.
   */
  const write = (id: string) => {
    const l = c.layers[id];
    if (!l) return;
    if (l.type === 'comp' && typeof l.props?.comp === 'string' && S.doc.peek().compositions[l.props.comp]) {
      const inner = l.props.comp, ic = S.doc.peek().compositions[inner];
      const target = Object.values(ic.params ?? {}).flatMap((pp) => pp.targets ?? []).map((tg) => tg.split('.')).find(([lid, prop]) => prop === 'text' && ic.layers[lid])?.[0]
        ?? Object.keys(ic.layers).find((k) => ic.layers[k].type === 'text');
      S.compId.value = inner;
      select(target ? [target] : []);
      if (target) setTimeout(() => setWriting({ id: target, compId: inner }), 120);
      return;
    }
    if (!S.registry.peek().hasNode(l.type) || !('text' in S.registry.peek().node(l.type).props) || l.type === 'captions') return;
    const raw = getAt(S.doc.peek(), propPath(compId, id, 'text')) as Prop | undefined;
    const kind = raw === undefined ? 'static' : propKind(raw);
    if (kind === 'link') {
      const src = String((raw as { $link: string }).$link).split('.')[0];
      if (c.layers[src] && src !== id) { select([src]); write(src); return; }
    }
    if (kind === 'expression' || kind === 'link') { canEdit(id, 'text'); return; }
    if (c.layers[id].locked) return;
    select([id]);
    setWriting({ id, compId });
  };
  /** the right click: the layer menu, or first the list of layers under the pointer when there are several */
  const onContextMenu = (e: MouseEvent) => {
    const p = toComp(e), id = pickAtLevel(p);
    // on the background: paste here, when something is copied (plan K13)
    if (!id) {
      if (!canPaste()) return;
      e.preventDefault();
      openMenu({ clientX: e.clientX, clientY: e.clientY }, [
        { label: t('viewport.pasteHere'), icon: 'paste', onClick: () => pasteHere([p[0], p[1]]) },
        commandItem('pasteInPlace'),
      ]);
      return;
    }
    const under = allAt(p);
    if (under.length < 2) { openLayerMenu(e, id); return; }
    e.preventDefault();
    const at = { clientX: e.clientX, clientY: e.clientY };
    openMenu(at, [
      { section: t('viewport.layersHere') },
      ...under.map((x) => ({ label: layerName(x, c.layers[x]), icon: selected.includes(x) ? 'check' as const : undefined, onClick: () => select([x]) })),
      'sep',
      ...(canPaste() ? [{ label: t('viewport.pasteHere'), icon: 'paste' as const, onClick: () => pasteHere([p[0], p[1]]) }] : []),
      { label: t('viewport.layerMenu', { name: layerName(id, c.layers[id]) }), onClick: () => openLayerMenu(at, id) },
    ]);
  };

  // ── the path of the chosen layer (plan K8.2) ──
  const lastKeyPress = useRef<{ i: number; at: number } | null>(null);
  /** the chosen layer's path: its keys and a dot per frame, in its parent's space and in the picture's */
  const motion = (() => {
    if (bare || isolated || selected.length !== 1 || !geo || S.playing.value) return null;
    const id = selected[0], keys = positionKeys(doc, compId, id);
    if (!keys) return null;
    const toPic = (q: Vec2) => apply(geo.parent, q);
    const dots = pathTimes(keys, c.fps).map((t) => { const l = ev.layerAt(id, t, compId); return l ? { t, p: l.transform.position as Vec2 } : null; }).filter((x): x is { t: number; p: Vec2 } => !!x);
    return { id, keys, dots, toPic, fromPic: (q: Vec2): Vec2 => { const r = geo.parent.inverse().transformPoint(new DOMPoint(q[0], q[1])); return [r.x, r.y]; } };
  })();
  /** a key of the path: dragged to move it, pressed twice to pull its tangents out or take them back */
  const dragPathKey = (e: PointerEvent, i: number) => {
    if (!motion) return;
    e.stopPropagation();
    const { id, keys, fromPic } = motion, before = lastKeyPress.current;
    lastKeyPress.current = { i, at: e.timeStamp };
    if (before && before.i === i && e.timeStamp - before.at < 400) {
      lastKeyPress.current = null;
      const bent = keys[i].bend;
      commit(bent ? t('viewport.pathStraight') : t('viewport.pathBend'), bendOps(S.doc.peek(), compId, id, i, bent ? null : defaultBend(keys, i)));
      return;
    }
    const p0 = fromPic(toComp(e)), v0 = keys[i].v;
    let last: Vec2 | null = null;
    track((ev2) => { const q = fromPic(toComp(ev2)); last = [v0[0] + q[0] - p0[0], v0[1] + q[1] - p0[1]]; draft(moveKeyOps(compId, id, i, last)); },
      () => { if (last) commit(t('viewport.pathMoveKey'), moveKeyOps(compId, id, i, last)); else cancelDraft(); });
  };
  /** a tangent's handle dragged: the key kept smooth, broken with Alt */
  const dragPathTangent = (e: PointerEvent, i: number, side: 'in' | 'out') => {
    if (!motion) return;
    e.stopPropagation();
    const { id, keys, fromPic } = motion, v = keys[i].v;
    let last: ReturnType<typeof draggedBend> | null = null;
    track((ev2) => { const q = fromPic(toComp(ev2)); last = draggedBend(keys[i].bend, side, [q[0] - v[0], q[1] - v[1]], ev2.altKey); draft(bendOps(S.doc.peek(), compId, id, i, last)); },
      () => { if (last) commit(t('viewport.pathBend'), bendOps(S.doc.peek(), compId, id, i, last)); else cancelDraft(); });
  };
  /** a click on the path: a key there, at that frame, where the layer then is */
  const clickPath = (e: PointerEvent) => {
    if (!motion) return;
    e.stopPropagation();
    const hit = nearestDot(motion.dots, motion.fromPic(toComp(e)));
    if (!hit || motion.keys.some((k) => Math.abs(k.t - hit.t) < 0.5 / c.fps)) return;
    commit(t('viewport.pathAddKey'), addKeyOps(S.doc.peek(), compId, motion.id, hit.t, hit.p));
  };

  // ── guides (plan K3) ──
  /** a guide pulled from a ruler: the top ruler gives a horizontal one (y), the left ruler a vertical one (x); kept when let go on the picture */
  const pullGuide = (e: PointerEvent, axis: GuideAxis) => {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    const at = (ev: PointerEvent) => { const p = toComp(ev); return axis === 'x' ? p[0] : p[1]; };
    let last: number | null = null;
    track((ev2) => { last = at(ev2); setPulling({ axis, at: last }); }, () => {
      setPulling(null);
      if (last === null || last < 0 || last > (axis === 'x' ? c.width : c.height)) return;
      const ops = addGuideOps(S.doc.peek(), compId, axis, last);
      if (ops.length) commit(t('viewport.guideAdd'), ops);
    });
  };
  /** a guide dragged: moved, or taken off when let go outside the picture; locked guides stay */
  const dragGuide = (e: PointerEvent, axis: GuideAxis, index: number) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    // a second press on it within 400 ms (a double click): its exact place typed
    const key = `${axis}${index}`, before = lastGuidePress.current;
    lastGuidePress.current = { key, at: e.timeStamp };
    if (before && before.key === key && e.timeStamp - before.at < 400) { lastGuidePress.current = null; setPlacing({ axis, index, anchor: e.currentTarget as unknown as HTMLElement }); return; }
    if (c.guides?.locked) { toast(t('viewport.guidesLocked')); return; }
    let last: number | null | undefined;
    const opsOf = (v: number | null) => moveGuideOps(S.doc.peek(), compId, axis, index, v);
    track((ev2) => {
      const p = toComp(ev2), v = axis === 'x' ? p[0] : p[1];
      last = v < 0 || v > (axis === 'x' ? c.width : c.height) ? null : v;
      draft(opsOf(last));
    }, () => { if (last === undefined) { cancelDraft(); return; } commit(last === null ? t('viewport.guideRemove') : t('viewport.guideMove'), opsOf(last)); });
  };
  /** the rulers' menu: guides locked or not, all taken off */
  const guidesMenu = (e: MouseEvent) => {
    e.preventDefault();
    const g = c.guides;
    openMenu(e, [
      { label: g?.locked ? t('viewport.guidesUnlock') : t('viewport.guidesLock'), icon: g?.locked ? 'unlock' : 'lock', onClick: () => commit(g?.locked ? t('viewport.guidesUnlock') : t('viewport.guidesLock'), lockGuidesOps(S.doc.peek(), compId, !g?.locked)) },
      { label: t('viewport.guidesClear'), icon: 'trash', disabled: !(g?.x?.length || g?.y?.length), onClick: () => commit(t('viewport.guidesClear'), clearGuidesOps(S.doc.peek(), compId)) },
    ]);
  };

  // ── drags ──────────────────────────────────────────────────
  const dragMove = (e: PointerEvent, id: string, g: Geo) => {
    if (!canEdit(id, 'transform.position')) return;
    const p0 = toComp(e), pos0 = g.layer.transform.position;
    const parent: Affine = [g.parent.a, g.parent.b, g.parent.c, g.parent.d, g.parent.e, g.parent.f];
    const box0 = commonBox([outline(g, c)]), targets = targetsFor([id]);
    let last: unknown = null, pEnd = p0;
    track((ev2) => {
      const p = toComp(ev2);
      pEnd = p;
      // the move in the picture, kept on one axis with Shift, landing on what it snaps to, then seen from the parent
      let mx = p[0] - p0[0], my = p[1] - p0[1];
      if (ev2.shiftKey) { if (Math.abs(mx) > Math.abs(my)) my = 0; else mx = 0; }
      if (snapOn(ev2)) {
        const r = snapMove(box0, [mx, my], targets, tol());
        if (!ev2.shiftKey || my === 0) mx = r.delta[0];
        if (!ev2.shiftKey || mx === 0) my = r.delta[1];
        setSnapped({ lines: r.lines, gaps: r.gaps });
      } else setSnapped(null);
      const [dx, dy] = deltaIn(parent, [mx, my]);
      last = [Math.round((pos0[0] + dx) * 10) / 10, Math.round((pos0[1] + dy) * 10) / 10];
      draft(opsFor(id, 'transform.position', last));
    }, () => {
      endSnap();
      // a split screen's panel dropped on another: the two swap their media, each staying in its place (plan N15)
      const onto = last && isPanel(id) ? panelAt(c, pEnd, id) : null;
      if (onto) { cancelDraft(); commit(t('split.swap'), swapPanelsOps(S.doc.peek(), compId, id, onto)); return; }
      if (last) commit(t('viewport.moveName', { name: layerName(id, c.layers[id]) }), opsFor(id, 'transform.position', last)); else cancelDraft();
    });
  };

  /** every selected layer moved by one drag (plan C13): the selection kept, each position written as a single move writes it, one step to undo */
  const dragMoveMany = (e: PointerEvent, ids: string[]) => {
    const items = topLayers(c, ids).map((id) => ({ id, g: geometry(layerAt, c, id, now) })).filter((x): x is { id: string; g: Geo } => !!x.g && !c.layers[x.id]?.locked);
    const movable = items.filter(({ id }) => canEdit(id, 'transform.position'));
    if (!movable.length) return;
    const starts = movable.map(({ g }) => ({ pos0: g.layer.transform.position as Vec2, parent: [g.parent.a, g.parent.b, g.parent.c, g.parent.d, g.parent.e, g.parent.f] as Affine }));
    const p0 = toComp(e), box0 = commonBox(movable.map(({ g }) => outline(g, c))), targets = targetsFor(movable.map(({ id }) => id));
    let last: Vec2[] | null = null;
    const opsOf = (to: Vec2[]) => movable.flatMap(({ id }, i) => opsFor(id, 'transform.position', to[i]));
    track((ev2) => {
      let p = toComp(ev2);
      if (snapOn(ev2) && !ev2.shiftKey) {
        const r = snapMove(box0, [p[0] - p0[0], p[1] - p0[1]], targets, tol());
        p = [p0[0] + r.delta[0], p0[1] + r.delta[1]];
        setSnapped({ lines: r.lines, gaps: r.gaps });
      } else setSnapped(null);
      last = movedPositions(starts, p0, p, ev2.shiftKey);
      draft(opsOf(last));
    }, () => { endSnap(); if (last) commit(t('viewport.moveLayers', { n: movable.length }), opsOf(last)); else cancelDraft(); });
  };

  /** the layers a gesture on several acts on (plan K1): the top of the selection, unlocked, where they are now */
  const manyItems = () => topLayers(c, selected).map((id) => ({ id, g: geometry(layerAt, c, id, now) })).filter((x): x is { id: string; g: Geo } => !!x.g && !c.layers[x.id]?.locked);
  const placedOf = (g: Geo): Placed => ({ pos0: g.layer.transform.position as Vec2, rot0: g.layer.transform.rotation, scale0: g.layer.transform.scale as Vec2, parent: [g.parent.a, g.parent.b, g.parent.c, g.parent.d, g.parent.e, g.parent.f] });

  /** a corner of the common box (plan K1): every layer scaled from the opposite corner, from the centre with Alt, evenly with Shift */
  const dragScaleMany = (e: PointerEvent, corner: 0 | 1 | 2 | 3) => {
    e.stopPropagation();
    const items = manyItems().filter(({ id }) => canEdit(id, 'transform.position') && canEdit(id, 'transform.scale'));
    if (!items.length) return;
    const box = commonBox(items.map(({ g }) => outline(g, c))), placed = items.map(({ g }) => placedOf(g));
    let last: ReturnType<typeof scaledAbout> | null = null;
    const opsOf = (r: ReturnType<typeof scaledAbout>) => transformManyOps(S.doc.peek(), compId, items.map(({ id }, i) => ({ id, ...r[i] })), S.time.peek());
    const targets = targetsFor(items.map(({ id }) => id));
    track((ev2) => {
      let p = toComp(ev2);
      if (snapOn(ev2) && !ev2.shiftKey) {
        const pts: Vec2[] = [[box.x, box.y], [box.x + box.w, box.y], [box.x + box.w, box.y + box.h], [box.x, box.y + box.h]];
        const r = snapCorner(ev2.altKey ? [box.x + box.w / 2, box.y + box.h / 2] : pts[(corner + 2) % 4], p, targets, tol(), ev2.altKey);
        p = r.point; setSnapped({ lines: r.lines, gaps: [] });
      } else setSnapped(null);
      const { pivot, scale: k } = cornerScale(box, corner, p, ev2.altKey, ev2.shiftKey);
      last = scaledAbout(placed, pivot, k);
      draft(opsOf(last));
    }, () => { endSnap(); if (last) commit(t('viewport.scaleLayers', { n: items.length }), opsOf(last)); else cancelDraft(); });
  };

  /** the turn handle of the common box (plan K1): every layer round the box's centre, each round its own anchor with Alt, by 15° with Shift */
  const dragRotateMany = (e: PointerEvent) => {
    e.stopPropagation();
    const items = manyItems().filter(({ id }) => canEdit(id, 'transform.position') && canEdit(id, 'transform.rotation'));
    if (!items.length) return;
    const box = commonBox(items.map(({ g }) => outline(g, c))), placed = items.map(({ g }) => placedOf(g));
    const centre: Vec2 = [box.x + box.w / 2, box.y + box.h / 2], p0 = toComp(e), a0 = Math.atan2(p0[1] - centre[1], p0[0] - centre[0]);
    let last: ReturnType<typeof turnedAbout> | null = null;
    const opsOf = (r: ReturnType<typeof turnedAbout>) => transformManyOps(S.doc.peek(), compId, items.map(({ id }, i) => ({ id, ...r[i] })), S.time.peek());
    track((ev2) => {
      const p = toComp(ev2);
      let deg = ((Math.atan2(p[1] - centre[1], p[0] - centre[0]) - a0) * 180) / Math.PI;
      deg = ev2.shiftKey ? Math.round(deg / 15) * 15 : snapOn(ev2) ? snapAngle(Math.round(deg * 10) / 10) : Math.round(deg * 10) / 10;
      last = turnedAbout(placed, centre, deg, ev2.altKey);
      draft(opsOf(last));
    }, () => { if (last) commit(t('viewport.rotateLayers', { n: items.length }), opsOf(last)); else cancelDraft(); });
  };

  /** a text set in a column: its corners set its type size, its sides its width (plan I1) */
  const columnText = (g: Geo) => g.layer.node.type === 'text' && typeof g.layer.props.width === 'number' && g.layer.props.width > 0;

  /** a corner of a text set in a column (plan I1): its type size, as far as the corner goes from the box's opposite one */
  const dragTextSize = (e: PointerEvent, g: Geo, corner: Vec2) => {
    const id = selected[0];
    if (!canEdit(id, 'size')) return;
    e.stopPropagation();
    const b = g.bounds, size = Number(g.layer.props.size) || 1;
    const opposite: Vec2 = [corner[0] === b.x ? b.x + b.w : b.x, corner[1] === b.y ? b.y + b.h : b.y];
    const d0 = Math.max(1, Math.hypot(corner[0] - opposite[0], corner[1] - opposite[1])), inv = g.matrix.inverse();
    let last: number | null = null;
    track((ev2) => {
      const p = toComp(ev2), q = inv.transformPoint(new DOMPoint(p[0], p[1]));
      last = Math.max(1, Math.round(size * (Math.hypot(q.x - opposite[0], q.y - opposite[1]) / d0) * 10) / 10);
      draft(opsFor(id, 'size', last));
    }, () => { if (last !== null) commit(t('viewport.editName', { name: t(g.layer.node.props.size?.label ?? 'size') }), opsFor(id, 'size', last)); else cancelDraft(); });
  };

  const dragScale = (e: PointerEvent, g: Geo, corner: Vec2) => {
    const id = selected[0];
    if (!canEdit(id, 'transform.scale')) return;
    e.stopPropagation();
    const tr = g.layer.transform;
    const base = g.parent.translate(tr.position[0], tr.position[1]).rotate(tr.rotation).inverse();
    const targets = targetsFor([id]);
    let last: Vec2 | null = null, moved: Vec2 | null = null, centred = false;
    track((ev2) => {
      let p = toComp(ev2);
      if (snapOn(ev2)) { const r = snapPoint(p, targets, tol()); p = r.point; setSnapped({ lines: r.lines, gaps: [] }); } else setSnapped(null);
      const q = base.transformPoint(new DOMPoint(p[0], p[1]));
      // Alt: about the middle; the sides in proportion by the layer's kind (a picture always, a shape with Shift) (plan K16)
      const r = cornerResize({ q: [q.x, q.y], corner, centre: [g.bounds.x + g.bounds.w / 2, g.bounds.y + g.bounds.h / 2], anchor: tr.anchor, scale: tr.scale, rotation: tr.rotation, position: tr.position, fromCentre: ev2.altKey, proportional: keepsProportion(c.layers[id].type, ev2.shiftKey) });
      last = r.scale; moved = r.position;
      draft([...opsFor(id, 'transform.scale', last), ...(ev2.altKey ? opsFor(id, 'transform.position', moved) : [])]);
      centred = ev2.altKey;
    }, () => { endSnap(); if (last) commit(t('viewport.scaleLayer'), [...opsFor(id, 'transform.scale', last), ...(centred ? opsFor(id, 'transform.position', moved!) : [])]); else cancelDraft(); });
  };

  const dragRotate = (e: PointerEvent, g: Geo) => {
    const id = selected[0];
    if (!canEdit(id, 'transform.rotation')) return;
    e.stopPropagation();
    const tr = g.layer.transform;
    const center = apply(g.parent, tr.position);
    const p0 = toComp(e);
    const a0 = Math.atan2(p0[1] - center[1], p0[0] - center[0]);
    let last: number | null = null;
    track((ev2) => {
      const p = toComp(ev2);
      let r = tr.rotation + ((Math.atan2(p[1] - center[1], p[0] - center[0]) - a0) * 180) / Math.PI;
      r = ev2.shiftKey ? Math.round(r / 15) * 15 : snapOn(ev2) ? snapAngle(Math.round(r * 10) / 10) : Math.round(r * 10) / 10;
      last = r;
      draft(opsFor(id, 'transform.rotation', r));
    }, () => { if (last !== null) commit(t('viewport.rotate'), opsFor(id, 'transform.rotation', last)); else cancelDraft(); });
  };

  /** a handle the node declares: a point or a distance in the layer's local space, for one of its properties */
  const dragHandle = (e: PointerEvent, g: Geo, h: Handle) => {
    const id = selected[0];
    if (!canEdit(id, h.prop)) return;
    e.stopPropagation();
    const inv = g.matrix.inverse();
    let last: unknown = null;
    track((ev2) => {
      const p = toComp(ev2), q = inv.transformPoint(new DOMPoint(p[0], p[1]));
      const [fx, fy] = h.from ?? [0, 0];
      const d = h.axis === 'x' ? Math.max(0, (q.x - fx) * Math.sign((h.at[0] - fx) || 1)) : h.axis === 'y' ? Math.max(0, (q.y - fy) * Math.sign((h.at[1] - fy) || 1)) : Math.hypot(q.x - fx, q.y - fy);
      // a fraction (a small factor) keeps two decimals, a length one
      const k = (h.factor ?? 1) < 0.2 ? 100 : 10;
      last = h.kind === 'distance' ? Math.max(h.min ?? -Infinity, Math.round(d * (h.factor ?? 1) * k) / k) : [Math.round(q.x * 10) / 10, Math.round(q.y * 10) / 10];
      draft(opsFor(id, h.prop, last));
    }, () => { if (last !== null) commit(t('viewport.editName', { name: t(g.layer.node.props[h.prop]?.label ?? h.prop) }), opsFor(id, h.prop, last)); else cancelDraft(); });
  };

  /** a gradient's point dragged (plan J9.4): in the layer's own space */
  const dragPaint = (e: PointerEvent, g: Geo, prop: string, paint: Exclude<Paint, string | null>, key: string) => {
    const id = selected[0];
    if (!canEdit(id, prop)) return;
    e.stopPropagation();
    const inv = g.matrix.inverse();
    let last: Paint | null = null;
    track((ev2) => {
      const q = inv.transformPoint(new DOMPoint(...toComp(ev2)));
      last = movePaintHandle(paint, key, [q.x, q.y]);
      draft(opsFor(id, prop, last));
    }, () => { if (last) commit(t('viewport.editName', { name: t(g.layer.node.props[prop]?.label ?? prop) }), opsFor(id, prop, last)); else cancelDraft(); });
  };

  // ── an effect's points on the picture (plan H8.4): in fractions of the layer's box on the canvas ──
  /** the box the layer covers on the composition, as its effects' GLSL sees it */
  const boxOf = (g: Geo) => { const pts = outline(g, c), xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]); return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(1e-3, Math.max(...xs) - Math.min(...xs)), h: Math.max(1e-3, Math.max(...ys) - Math.min(...ys)) }; };
  const fracOf = (g: Geo, p: Vec2): Vec2 => { const b = boxOf(g); return [Math.round(((p[0] - b.x) / b.w) * 1000) / 1000, Math.round(((p[1] - b.y) / b.h) * 1000) / 1000]; };
  /** the selected layer's effects that show points, with their handles */
  const effectHandles = (g: Geo) => (g.layer.effects ?? []).flatMap((e) => {
    const def = S.registry.peek().hasEffect(e.type) ? S.registry.peek().effect(e.type) : null;
    if (!def?.handles) return [];
    try { return def.handles(e.props as never).map((h) => ({ fx: e.id, label: tr(def.title), ...h })); } catch { return []; }
  });
  /** a setting with one of its points moved: the whole vec2, or the entry of a points list */
  const withPoint = (value: unknown, index: number | undefined, q: Vec2) => {
    if (index === undefined) return q;
    const list = Array.isArray(value) ? structuredClone(value) as unknown[] : [];
    while (list.length < index) list.push(null);
    list[index] = q;
    return list;
  };
  const dragEffectHandle = (e: PointerEvent, g: Geo, h: { fx: string; prop: string; index?: number; label: string; space?: 'box' | 'composition' }) => {
    const id = selected[0], name = `effects.${h.fx}.${h.prop}`;
    if (!canEdit(id, name)) return;
    e.stopPropagation();
    const now0 = (g.layer.effects ?? []).find((x) => x.id === h.fx)?.props[h.prop];
    // a mesh point not yet given: the others filled with where they stand
    const def = (g.layer.effects ?? []).find((x) => x.id === h.fx);
    const all = def && S.registry.peek().hasEffect(def.type) ? S.registry.peek().effect(def.type).handles?.(def.props as never) ?? [] : [];
    const base = h.index !== undefined ? all.filter((x) => x.prop === h.prop && x.index !== undefined).reduce((list, x) => withPoint(list, x.index, x.at), now0) : now0;
    let last: unknown = null;
    track((ev2) => {
      // a corner pin's corner is in the composition's pixels (plan K16), a mesh's point in the layer's box
      const at = toComp(ev2);
      last = withPoint(base, h.index, h.space === 'composition' ? [Math.round(at[0] * 10) / 10, Math.round(at[1] * 10) / 10] : fracOf(g, at));
      draft(opsFor(id, name, last));
    }, () => { if (last !== null) commit(t('viewport.editName', { name: h.label }), opsFor(id, name, last)); else cancelDraft(); });
  };
  /** Alt+drag on a layer whose effect pushes (liquify): a push from where the drag starts to where it ends */
  const pusher = (g: Geo) => (g.layer.effects ?? []).find((x) => S.registry.peek().hasEffect(x.type) && S.registry.peek().effect(x.type).drags === 'push');
  const dragPush = (e: PointerEvent, g: Geo) => {
    const id = selected[0], fx = pusher(g)!, name = `effects.${fx.id}.points`;
    if (!canEdit(id, name)) return;
    e.stopPropagation();
    const from = fracOf(g, toComp(e)), had = Array.isArray(fx.props.points) ? fx.props.points as unknown[] : [];
    let last: unknown = null;
    track((ev2) => { last = [...had, from, fracOf(g, toComp(ev2))]; draft(opsFor(id, name, last)); },
      () => { if (last !== null) commit(t('viewport.push'), opsFor(id, name, last)); else cancelDraft(); });
  };

  // ── a path property's vertices and tangents, and the anchor ──
  /** the path properties of the selected layer's node, then its masks' paths, with their value at the current time */
  const pathsOf = (g: Geo): [string, PathValue][] => {
    const out: [string, PathValue][] = [];
    for (const [name, def] of Object.entries(g.layer.node.props)) {
      if (def.type !== 'path') continue;
      const pv = g.layer.props[name] as PathValue | undefined;
      if (pv && Array.isArray(pv.v) && pv.v.length) out.push([name, pv]);
    }
    for (const mk of g.layer.masks ?? []) {
      const pv = mk.props.path as PathValue | undefined;
      if (pv && Array.isArray(pv.v) && pv.v.length) out.push([`masks.${mk.id}.path`, pv]);
    }
    return out;
  };

  const dragVertex = (e: PointerEvent, g: Geo, prop: string, pv: PathValue, i: number) => {
    const id = selected[0];
    if (!canEdit(id, prop)) return;
    e.stopPropagation();
    // Shift: added to the chosen ones (or taken out), nothing moved
    if (e.shiftKey) { pickVertex(id, prop, i, true); return; }
    // Alt on a corner: its tangents pulled out of it, mirrored (plan J7.2)
    if (e.altKey && isCorner(pv, i)) {
      pickVertex(id, prop, i);
      const inv0 = g.matrix.inverse(), a0 = inv0.transformPoint(new DOMPoint(...toComp(e)));
      let out: PathValue | null = null;
      track((ev2) => {
        const q = inv0.transformPoint(new DOMPoint(...toComp(ev2)));
        out = setPathTangent(pv, i, 'o', [q.x - a0.x, q.y - a0.y], true);
        draft(opsFor(id, prop, out));
      }, () => { if (out) commit(t('viewport.editName', { name: labelOf(g, prop) }), opsFor(id, prop, out)); else cancelDraft(); });
      return;
    }
    // one of several chosen: they move together
    const was = pickedOn(id, prop), list = was.length > 1 && was.includes(i) ? [...was.filter((k) => k !== i), i] : [i];
    pickedVertices.value = { layer: id, prop, list };
    const inv = g.matrix.inverse();
    const a = inv.transformPoint(new DOMPoint(...toComp(e)));
    let last: PathValue | null = null;
    track((ev2) => {
      const q = inv.transformPoint(new DOMPoint(...toComp(ev2)));
      last = moveVertices(pv, list, [q.x - a.x, q.y - a.y]);
      draft(opsFor(id, prop, last));
    }, () => { if (last) commit(t('viewport.editName', { name: labelOf(g, prop) }), opsFor(id, prop, last)); else cancelDraft(); });
  };

  const dragTangent = (e: PointerEvent, g: Geo, prop: string, pv: PathValue, i: number, which: 'i' | 'o') => {
    const id = selected[0];
    if (!canEdit(id, prop)) return;
    e.stopPropagation();
    setVertex(i, prop);
    const inv = g.matrix.inverse();
    const a = inv.transformPoint(new DOMPoint(...toComp(e)));
    const t0 = (which === 'i' ? pv.i?.[i] : pv.o?.[i]) ?? [0, 0];
    let last: PathValue | null = null;
    track((ev2) => {
      const q = inv.transformPoint(new DOMPoint(...toComp(ev2)));
      // Shift keeps the two tangents mirrored
      last = setPathTangent(pv, i, which, [t0[0] + q.x - a.x, t0[1] + q.y - a.y], ev2.shiftKey);
      draft(opsFor(id, prop, last));
    }, () => { if (last) commit(t('viewport.editName', { name: labelOf(g, prop) }), opsFor(id, prop, last)); else cancelDraft(); });
  };

  /** the anchor cross: without Alt the layer stays put on screen (position compensates); Alt moves the anchor alone */
  const dragAnchor = (e: PointerEvent, g: Geo, alone: boolean) => {
    const id = selected[0];
    if (!canEdit(id, 'transform.anchor')) return;
    e.stopPropagation();
    const driven = ['transform.position', 'transform.rotation', 'transform.scale', 'transform.anchor']
      .some((n) => { const k = propKind(rawProp(S.doc.peek(), compId, id, n)); return k === 'keyframes' || k === 'expression' || k === 'link'; });
    if (driven && !alone) { toast(t('viewport.anchorStaysPut')); return; }
    const tr = g.layer.transform;
    const inv = g.matrix.inverse();
    const a = inv.transformPoint(new DOMPoint(...toComp(e)));
    let ops: ReturnType<typeof opsFor> | null = null;
    track((ev2) => {
      const q = inv.transformPoint(new DOMPoint(...toComp(ev2)));
      const d: Vec2 = [Math.round((q.x - a.x) * 10) / 10, Math.round((q.y - a.y) * 10) / 10];
      const anchor: Vec2 = [Math.round((tr.anchor[0] + d[0]) * 10) / 10, Math.round((tr.anchor[1] + d[1]) * 10) / 10];
      const s = anchorShift(tr.rotation, tr.scale, d);
      const position: Vec2 = [Math.round((tr.position[0] + s[0]) * 10) / 10, Math.round((tr.position[1] + s[1]) * 10) / 10];
      ops = [...opsFor(id, 'transform.anchor', anchor), ...(alone ? [] : opsFor(id, 'transform.position', position))];
      draft(ops);
    }, () => { if (ops) commit(t('viewport.moveAnchor'), ops); else cancelDraft(); });
  };

  /** a vertex's menu (plan J7.2): the chosen ones lined up, it turned smooth or a corner */
  const vertexMenu = (e: MouseEvent, g: Geo, prop: string, pv: PathValue, i: number) => {
    const id = selected[0];
    e.preventDefault(); e.stopPropagation();
    if (!canEdit(id, prop)) return;
    if (!pickedOn(id, prop).includes(i)) pickVertex(id, prop, i);
    const list = pickedOn(id, prop), edit = (next: PathValue) => commit(t('viewport.editName', { name: labelOf(g, prop) }), opsFor(id, prop, next));
    const ALIGN = { left: m('viewport.alignVerticesLeft'), center: m('viewport.alignVerticesCenter'), right: m('viewport.alignVerticesRight'), top: m('viewport.alignVerticesTop'), middle: m('viewport.alignVerticesMiddle'), bottom: m('viewport.alignVerticesBottom') };
    const ICON = { left: 'alignLeft', center: 'alignCenter', right: 'alignRight', top: 'alignTop', middle: 'alignMiddle', bottom: 'alignBottom' } as const;
    openMenu({ clientX: e.clientX, clientY: e.clientY }, [
      { label: isCorner(pv, i) ? t('viewport.vertexSmooth') : t('viewport.vertexCorner'), icon: 'curve', onClick: () => edit(toggleSmooth(pv, i)) },
      ...(list.length > 1 ? VERTEX_ALIGN.map((how): MenuItem => ({ label: t(ALIGN[how]), icon: ICON[how], onClick: () => edit(alignVertices(pv, list, how)) })) : []),
    ]);
  };

  /** Alt+click on the path's stroke adds a vertex there; Delete takes the selected one out */
  const addVertex = (e: PointerEvent, g: Geo, prop: string, pv: PathValue) => {
    if (!canEdit(selected[0], prop)) return;
    e.stopPropagation();
    const q = g.matrix.inverse().transformPoint(new DOMPoint(...toComp(e)));
    const hit = nearestOnPath(pv, [q.x, q.y]);
    if (!hit) return;
    commit(t('viewport.addAVertex'), opsFor(selected[0], prop, insertPathVertex(pv, hit.seg, hit.u)));
    setVertex(hit.seg + 1, prop);
  };

  // Delete takes the selected path vertex out, before the layers' own shortcut sees the key
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (vertex === null || !geo || e.key !== 'Delete' && e.key !== 'Backspace') return;
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable) return;
      const [prop, pv] = pathsOf(geo).find(([name]) => name === vertexPath) ?? pathsOf(geo)[0] ?? [];
      if (!prop || !pv) return;
      e.stopPropagation();
      commit(t('viewport.removeAVertex'), opsFor(selected[0], prop, removeVertices(pv, pickedOn(selected[0], prop))));
      setVertex(null);
    };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  });

  /** move the view; `tap` runs when the pointer was released without moving (a tap on the background) */
  const dragPan = (e: PointerEvent, tap?: () => void) => {
    const x0 = e.clientX, y0 = e.clientY, p0 = pan.value;
    let moved = false;
    track((ev2) => {
      if (!moved && Math.hypot(ev2.clientX - x0, ev2.clientY - y0) < 6) return;
      moved = true;
      pan.value = [p0[0] + ev2.clientX - x0, p0[1] + ev2.clientY - y0];
    }, () => { if (!moved) tap?.(); });
  };

  // ── touch: two fingers pinch to zoom and move the view ─────────
  const touches = useRef(new Map<number, Vec2>());
  const pinch = useRef<{ d0: number; s0: number; u: Vec2 } | null>(null);
  const mid = (): Vec2 => {
    const r = host.current!.getBoundingClientRect(), pts = [...touches.current.values()];
    return [pts.reduce((n, p) => n + p[0], 0) / pts.length - r.left, pts.reduce((n, p) => n + p[1], 0) / pts.length - r.top];
  };
  const dist = () => { const [a, b] = [...touches.current.values()]; return Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])); };
  const touchDown = (e: PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    touches.current.set(e.pointerId, [e.clientX, e.clientY]);
    if (touches.current.size < 2) return;
    // the first finger may have started a drag: drop it, the gesture is a pinch
    e.stopPropagation(); abortDrag?.();
    const m = mid();
    pinch.current = { d0: dist(), s0: scale, u: [(m[0] - left) / scale, (m[1] - top) / scale] };
  };
  const touchMove = (e: PointerEvent) => {
    if (!touches.current.has(e.pointerId)) return;
    touches.current.set(e.pointerId, [e.clientX, e.clientY]);
    const g = pinch.current;
    if (!g || touches.current.size < 2) return;
    const s = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, (g.s0 * dist()) / g.d0)), m = mid(), o = origin(c.width * s, c.height * s);
    zoom.value = s;
    pan.value = [m[0] - g.u[0] * s - o[0], m[1] - g.u[1] * s - o[1]];
  };
  const touchUp = (e: PointerEvent) => {
    touches.current.delete(e.pointerId);
    if (touches.current.size < 2) pinch.current = null;
  };

  // ── drawing in the picture (plan K12) ─────────────────────────
  /** the ops that add what a tool drew, as the editor makes a new layer of that kind, and its id */
  const drawnOps = (d: Drawn) => {
    const doc0 = S.doc.peek(), reg0 = S.registry.peek();
    const layer = drawnLayer(newLayer(doc0, compId, reg0.node(d.node)) as never, d, layerColors(doc0, compId).ink);
    return insertOps(doc0, compId, [], reg0, layer as never);
  };
  /** what a drawing made kept in one change, chosen, and the selection back */
  const keepDrawn = (d: Drawn, label: string) => {
    cancelDraft();
    const { id, ops } = drawnOps(d);
    S.tool.value = 'select';
    if (commit(label, ops)) select([id]);
    return id;
  };
  const toolLabel = (tl: DrawTool) => ({ select: t('viewport.tool_select'), text: t('viewport.tool_text'), rect: t('viewport.tool_rect'), ellipse: t('viewport.tool_ellipse'), line: t('viewport.tool_line'), arrow: t('viewport.tool_arrow'), pen: t('viewport.tool_pen'), pencil: t('viewport.tool_pencil'), hand: t('viewport.tool_hand'), camera: t('viewport.tool_camera'), dropper: t('viewport.tool_dropper') })[tl];
  // ── the composition's camera (plan K17) ──
  /** the camera as the composition has it at this instant */
  const camNow = (): Cam => {
    const read = (k: keyof Cam) => { try { return ev.value(`$comp.camera.${k}`, now, compId); } catch { return undefined; } };
    if (!c.camera) return CAMERA_DEFAULTS;
    return { pan: (read('pan') as Vec2) ?? CAMERA_DEFAULTS.pan, zoom: Number(read('zoom') ?? 1), perspective: Number(read('perspective') ?? 1000), focus: Number(read('focus') ?? 0), blur: Number(read('blur') ?? 0) };
  };
  const camOps = (k: keyof Cam, v: unknown) => editAtOps(S.doc.peek(), pointer('compositions', compId, 'camera', k), v, now, c.fps);
  /** the camera tool: a drag moves the camera (the picture follows the pointer), a click on a layer focuses it there */
  const dragCamera = (e: PointerEvent, a: Vec2) => {
    const cam = camNow();
    let moved = false, last: Vec2 | null = null;
    track((ev2) => {
      const b = toComp(ev2);
      if (!moved && Math.hypot(b[0] - a[0], b[1] - a[1]) * scale < CLICK_PX) return;
      moved = true;
      last = pannedBy(cam, [b[0] - a[0], b[1] - a[1]]);
      draft(camOps('pan', last));
    }, () => {
      if (moved && last) { commit(t('depth.moveCamera'), camOps('pan', last)); return; }
      const id = pick(a), d = id ? c.layers[id]?.transform?.depth : undefined;
      const depth = id ? (typeof d === 'number' ? d : Number(layerAt(id)?.transform.depth ?? 0)) : null;
      if (depth !== null) commit(t('depth.setFocus'), camOps('focus', depth));
    });
  };

  /** a drag or a click with a tool other than the selection */
  /** the pipette (plan K19): the colour under the pointer copied; with Shift, given to the chosen layers' colour too */
  const pickHere = (e: PointerEvent) => {
    try { preview.renderer?.render(uiTime.peek()); } catch { /* the last picture, then */ }
    const hex = pixelAt(preview.canvas, e.clientX, e.clientY);
    preview.invalidate();
    if (!hex) return;
    void navigator.clipboard?.writeText(hex).catch(() => {});
    const ops = e.shiftKey ? colourOps(S.doc.peek(), compId, selected, hex, S.time.peek(), reg) : [];
    if (ops.length) commit(t('viewport.colourPicked', { hex }), ops);
    toast(t('viewport.colourCopied', { hex }), 'info', 1500);
  };
  const drawWith = (tl: DrawTool, e: PointerEvent) => {
    const a = toComp(e);
    if (tl === 'hand') { dragPan(e); return; }
    if (tl === 'dropper') { pickHere(e); return; }
    if (tl === 'camera') { dragCamera(e, a); return; }
    if (tl === 'pen') { penDown(e, a); return; }
    if (tl === 'pencil') {
      const pts: Vec2[] = [a];
      setStroke(pts);
      track((ev2) => { pts.push(toComp(ev2)); setStroke([...pts]); }, () => {
        setStroke(null);
        const shape = pencilPath(pts, { eps: 1.5 / Math.max(scale, 0.05) });
        if (shape && Math.hypot(...([0, 1].map((k) => Math.max(...pts.map((q) => q[k])) - Math.min(...pts.map((q) => q[k]))) as [number, number])) * scale >= CLICK_PX) keepDrawn({ node: 'shape.path', ...shape, filled: !!shape.path.closed }, toolLabel('pencil'));
        else S.tool.value = 'select';
      });
      return;
    }
    // a drag draws at its size, a click lays the kind's own size there
    const shapeOf = (b: Vec2, ev: PointerEvent): Drawn => tl === 'line' || tl === 'arrow'
      ? { node: 'shape.path', ...lineShape(a, b, { arrow: tl === 'arrow', snap: ev.shiftKey }), filled: false }
      : tl === 'text' ? { node: 'text', position: a }
      : { node: tl === 'rect' ? 'shape.rect' : 'shape.ellipse', ...dragBox(a, b, { even: ev.shiftKey, fromMiddle: ev.altKey }) };
    let moved = false, last = e;
    track((ev2) => {
      const b = toComp(ev2);
      last = ev2;
      if (!moved && Math.hypot(b[0] - a[0], b[1] - a[1]) * scale < CLICK_PX) return;
      moved = true;
      if (tl !== 'text') draft(drawnOps(shapeOf(b, ev2)).ops);
    }, () => {
      // a text: written in at once (plan K6), once the picture knows where it is
      if (tl === 'text') { const id = keepDrawn({ node: 'text', position: a }, toolLabel('text')); setTimeout(() => setWriting({ id, compId }), 60); return; }
      if (moved) { keepDrawn(shapeOf(toComp(last), last), toolLabel(tl)); return; }
      // a click: the kind's own size, or a line of 200 px, from there
      const node = reg.node(tl === 'rect' ? 'shape.rect' : tl === 'ellipse' ? 'shape.ellipse' : 'shape.path');
      const size = ((newLayer(S.doc.peek(), compId, node).props ?? {}) as { size?: Vec2 }).size ?? [200, 200];
      keepDrawn(tl === 'line' || tl === 'arrow' ? { node: 'shape.path', ...lineShape([a[0] - 100, a[1]], [a[0] + 100, a[1]], { arrow: tl === 'arrow' }), filled: false } : { node: node.type as 'shape.rect', position: a, size }, toolLabel(tl));
    });
  };
  /** the pen: each press lays a point (dragged, its handle), a press on the first point closes the shape */
  const penDown = (e: PointerEvent, pressed: Vec2) => {
    const cur = pen?.points ?? [];
    if (cur.length >= 3 && Math.hypot(pressed[0] - cur[0].p[0], pressed[1] - cur[0].p[1]) * scale < 8) { finishPen(true); return; }
    // Shift: at a multiple of 45° from the point before
    const a = e.shiftKey && cur.length ? snap45(cur[cur.length - 1].p, pressed) : pressed;
    const pt: PenPoint = { p: a };
    const next = [...cur, pt];
    setPen({ points: next, at: a });
    track((ev2) => {
      const raw = toComp(ev2);
      if (Math.hypot(raw[0] - a[0], raw[1] - a[1]) * scale < CLICK_PX) return;
      // the handle at 45° with Shift; Alt breaks it from the curve coming in
      pt.out = ev2.shiftKey ? snap45(a, raw) : raw;
      pt.broken = ev2.altKey || pt.broken;
      setPen({ points: [...next], at: pt.out });
    }, () => {});
  };
  const finishPen = (closed: boolean) => {
    const pts = pen?.points ?? [];
    setPen(null);
    // a mask of the chosen layer: the shape closed, in the layer's own space
    if (penMask && geo && pts.length >= 3) {
      const { position, path } = penPath(pts, true), inv = geo.matrix.inverse();
      const masks = c.layers[geo.layer.id]?.masks ?? [], mid = freshId(Object.fromEntries(masks.map((x) => [x.id, 1])), 'mask');
      const value = { id: mid, props: { path: intoLayer(path, position, inv) } }, base = pointer('compositions', compId, 'layers', geo.layer.id);
      S.tool.value = 'select';
      commit(t('inspector.addAMask'), masks.length ? [{ op: 'add', path: `${base}/masks/-`, value }] : [{ op: 'add', path: `${base}/masks`, value: [value] }]);
      return;
    }
    if (pts.length < 2) { S.tool.value = 'select'; return; }
    keepDrawn({ node: 'shape.path', ...penPath(pts, closed), filled: closed }, toolLabel('pen'));
  };
  // a tool's key; Enter ends the pen's shape, Escape drops it and goes back to the selection
  useEffect(() => {
    if (bare) return;
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable || writing || cropping) return;
      if (pen && e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); finishPen(false); return; }
      if (e.key === 'Escape' && (pen || S.tool.peek() !== 'select')) { e.preventDefault(); e.stopPropagation(); setPen(null); setStroke(null); S.tool.value = 'select'; return; }
      // over the timeline, its own keys (the blade's C) win (plan L17)
      if (S.overTimeline.peek()) return;
      const next = toolForKey(e, S.tool.peek());
      if (next) { e.preventDefault(); e.stopPropagation(); if (next !== 'pen') setPen(null); S.tool.value = next; }
    };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  });

  const onPointerDown = (e: PointerEvent) => {
    // a colour field waiting: this click picks the pixel under it
    const waiting = picking.peek();
    if (waiting && e.button === 0) {
      e.preventDefault();
      e.stopPropagation();
      // drawn once more and read at once: the WebGL canvas keeps nothing between tasks
      try { preview.renderer?.render(uiTime.peek()); } catch { /* the last picture, then */ }
      waiting(pixelAt(preview.canvas, e.clientX, e.clientY));
      preview.invalidate();
      return;
    }
    if (e.button === 1 || (e.button === 0 && spaceDown)) { e.preventDefault(); if (spaceDown) spacePan.used = true; dragPan(e); return; }
    if (!bare && e.button === 0 && S.tool.peek() !== 'select') { e.preventDefault(); drawWith(S.tool.peek(), e); return; }
    if (e.button !== 0 || S.draft.peek()) return;
    const p = toComp(e);
    if (intercept?.(p, e, () => pick(p), toComp)) return;
    if (geo && selected.length === 1 && e.altKey && pusher(geo) && inside(geo, p)) { dragPush(e, geo); return; }
    if (geo && selected.length === 1 && inside(geo, p) && !e.altKey) { dragMove(e, selected[0], geo); return; }
    const id = pickAtLevel(p);
    if (!id && e.pointerType === 'touch') { dragPan(e, () => { if (!e.shiftKey) select([]); }); return; }
    if (!id) { dragMarquee(e); return; }
    if (e.shiftKey) { select(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]); return; }
    // a layer of a selection of several: all of them move, the selection stays (plan C13)
    if (selected.length > 1 && selected.includes(id) && !e.altKey) { dragMoveMany(e, selected); return; }
    select([id]);
    const g = geometry(layerAt, c, id, now);
    if (g) dragMove(e, id, g);
  };

  const onMove = (e: PointerEvent) => {
    pointerAt.value = { comp: toComp(e), client: [e.clientX, e.clientY] };
    if (e.altKey !== altDown) setAlt(e.altKey);
    if (pen && !e.buttons) { setPen({ ...pen, at: toComp(e) }); return; }
    if (e.buttons || bare) return;
    const id = pick(toComp(e));
    setHover(id && !selected.includes(id) ? id : null);
  };

  /** the zoom set, the point at `at` (the view's box; its middle by default) kept where it is (plan K11) */
  const zoomTo = (next: number, at?: Vec2) => {
    const n = clampZoom(next), a = at ?? [inLeft + (box.w - inLeft - inRight) / 2, inTop + (box.h - inTop - inBottom) / 2];
    pan.value = panAbout(a, scale, n, left, top, origin(c.width * n, c.height * n));
    zoom.value = n;
  };
  /** the chosen layers framed in the view, or the whole picture with nothing chosen */
  const frameSelection = () => {
    const items = selected.map((id) => geometry(layerAt, c, id, now)).filter((g): g is Geo => !!g);
    if (!items.length) { zoom.value = 'fit'; pan.value = [0, 0]; return; }
    const b = commonBox(items.map((g) => outline(g, c))), roomW = box.w - inLeft - inRight, roomH = box.h - inTop - inBottom;
    const v = frameBoxView(b, [c.width, c.height], { w: roomW, h: roomH, mid: [inLeft + roomW / 2, inTop + roomH / 2] }, origin);
    zoom.value = v.scale; pan.value = v.pan;
  };
  viewControl.fit = () => { zoom.value = 'fit'; pan.value = [0, 0]; };
  viewControl.frameSelection = frameSelection;
  viewControl.actual = () => zoomTo(1);
  viewControl.step = (dir) => zoomTo(zoomStep(scale, dir));
  useEffect(() => () => { delete viewControl.fit; delete viewControl.frameSelection; delete viewControl.actual; delete viewControl.step; }, []);

  /** Ctrl and the wheel (or a pinch on a touchpad) zoom about the pointer; the wheel alone, or two fingers on a touchpad, move the view; Shift moves it sideways */
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const r = host.current!.getBoundingClientRect(), at: Vec2 = [e.clientX - r.left, e.clientY - r.top];
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? box.h : 1;
    // the camera tool: the wheel zooms the composition's camera (plan K17)
    if (!bare && S.tool.peek() === 'camera' && !(e.ctrlKey || e.metaKey)) { const cam = camNow(); commit(t('depth.zoomCamera'), camOps('zoom', zoomedBy(cam, Math.exp(-e.deltaY * unit * 0.0015)))); return; }
    if (e.ctrlKey || e.metaKey) { zoomTo(scale * Math.exp(-e.deltaY * unit * 0.0015), at); return; }
    const dx = (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * unit, dy = (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * unit;
    pan.value = [pan.value[0] - dx, pan.value[1] - dy];
  };

  const zoomMenu = (e: MouseEvent) => openMenu((e.currentTarget as HTMLElement).getBoundingClientRect(), [
    { label: t('viewport.fit'), hint: t('viewport.shift1'), onClick: () => { zoom.value = 'fit'; pan.value = [0, 0]; } },
    { label: t('viewport.frameSelection'), hint: t('viewport.shift2'), onClick: frameSelection },
    ...[0.25, 0.5, 1, 2, 4, 8, 32].map((z) => ({ label: `${z * 100} %`, hint: z === 1 ? 'Ctrl+0' : undefined, onClick: () => zoomTo(z) })),
  ]);

  /** the onion skin of a selected drawn-animation layer: the drawings either side of the current one, tinted, at rest only */
  const onionSkin = () => {
    if (!onion || S.playing.value || S.draft.value || !geo) return null;
    const id = selected[0];
    if (c.layers[id]?.type !== 'sequence') return onionGhosts(id);
    const p = geo.layer.props as unknown as { frames: string[]; hold: number; sheet: string; loop: 'loop' | 'once' | 'pingpong'; offset: number; drawing: number; size: [number, number]; fit: 'contain' | 'cover' | 'fill' | 'none' };
    if (!Array.isArray(p.frames) || !p.frames.length) return null;
    const { prev, next } = neighbourDrawings({ ...p, count: p.frames.length }, localFrame(now, c.layers[id].in ?? 0, c.fps));
    const side = (di: number, filter: string, key: string) => {
      if (di < 0) return null;
      const asset = p.frames[di];
      const img = assetData(asset) as { width: number; height: number } | undefined;
      if (!img?.width || !img?.height) return null;
      let url: string;
      try { url = preview.renderer!.assets.url(asset); } catch { return null; }
      const r = drawingRect(p.fit, p.size[0], p.size[1], img.width, img.height);
      if (!r) return null;
      return <image key={key} href={url} x={r.x} y={r.y} width={r.w} height={r.h}
        transform={`matrix(${geo.matrix.a}, ${geo.matrix.b}, ${geo.matrix.c}, ${geo.matrix.d}, ${geo.matrix.e}, ${geo.matrix.f})`}
        style={{ opacity: 0.4, filter }} />;
    };
    // the convention: what came before in red, what comes next in green
    return <g>{side(prev, 'grayscale(1) sepia(1) hue-rotate(-45deg) saturate(5)', 'p')}{side(next, 'grayscale(1) sepia(1) hue-rotate(60deg) saturate(4)', 'n')}</g>;
  };

  /** any animated layer (plan L11): its outline a few frames before (red) and after (green), fainter further away, and the trace of its centre */
  const onionGhosts = (id: string) => {
    const l = c.layers[id];
    if (!l || isolated || !animatedProps(l).length) return null;
    const o = prefs.value.onion, ghosts = onionTimes(now, c.fps, o, l.in ?? 0, l.out ?? c.duration);
    const shapes = ghosts.map((g) => {
      const at = geometry((x) => ev.layerAt(x, g.t, compId), c, id, g.t);
      if (!at) return null;
      const pts = boxPoints(at.matrix, at.bounds), mid = pts.reduce((m, [x, y]) => [m[0] + x / 4, m[1] + y / 4], [0, 0]);
      return { ...g, pts, mid };
    }).filter((x): x is NonNullable<typeof x> => !!x);
    if (!shapes.length) return null;
    const here = geo ? boxPoints(geo.matrix, geo.bounds).reduce((m, [x, y]) => [m[0] + x / 4, m[1] + y / 4], [0, 0]) : null;
    const trace = [...shapes.filter((x) => x.side < 0).map((x) => x.mid), ...(here ? [here] : []), ...shapes.filter((x) => x.side > 0).map((x) => x.mid)];
    return (
      <g class="onion" pointer-events="none">
        {trace.length > 1 && <polyline class="onion-trace" points={trace.map(([x, y]) => `${x},${y}`).join(' ')} style={{ strokeWidth: 1 / scale }} />}
        {shapes.map((x) => <polygon key={x.t} class={`onion-ghost ${x.side < 0 ? 'before' : 'after'}`} points={x.pts.map(([px, py]) => `${px},${py}`).join(' ')} style={{ opacity: x.opacity, strokeWidth: 1.5 / scale }} />)}
      </g>
    );
  };

  const hoverGeo = hover ? geometry(layerAt, c, hover, now) : null;
  // Alt held over the picture with layers chosen: their gaps to the layer under the pointer, or to the frame (plan K19)
  const measured = (() => {
    if (bare || !altDown || !selected.length || !pointerAt.value) return null;
    const a = boxOfLayers(layerAt, c, selected, now), b = hover ? worldBox(layerAt, c, hover, now) : frameRect(c);
    return a && b ? measureGaps(a, b) : null;
  })();
  const pending = S.proposal.value?.status === 'pending' && previewDoc.value;
  const handleR = (coarse ? 11 : 5) / scale;
  const grid = S.grid.value, safe = S.safe.value, onion = S.onion.value;

  return (
    <div class={`viewport${bare ? ' bare' : ''}${watched ? ' watching' : ''}${S.recording.value && !bare ? ' recording' : ''}`} data-tour="viewport" ref={host} onWheel={onWheel}
      onDragOver={(e) => {
        // a Library entry: put where it is dropped, or on the layer under it (shown as the hover)
        const shelf = shelfDragged.peek();
        if (shelf && e.dataTransfer?.types.includes(SHELF_MIME) && stageRef.current) { takeDrag(e, actsOnLayers(shelf) ? t('shelf.dropOnLayer') : t('shelf.dropHere')); setHover(actsOnLayers(shelf) ? pick(toComp(e)) : null); return; }
        // a file, a picture or video of the project, or a composition: on a mockup frame, it covers its screen (plan F10.2)
        const ours = e.dataTransfer?.types.includes(ASSET_MIME) || e.dataTransfer?.types.includes(COMP_MIME);
        if ((!carriesFiles(e.dataTransfer) && !ours) || !stageRef.current) return;
        const frame = frameUnder(c, pick(toComp(e)));
        setHover(frame);
        if (frame) { takeDrag(e, t('viewport.dropOnFrame')); return; }
        if (ours) { if (e.dataTransfer?.types.includes(ASSET_MIME)) takeDrag(e, t('viewport.dropHere')); return; }
        const n = draggedCount(e.dataTransfer!); takeDrag(e, n > 1 ? t('viewport.dropHereMany', { n }) : t('viewport.dropHere')); }}
      onDragLeave={() => setHover(null)}
      onDrop={(e) => {
        const shelf = shelfDragged.peek();
        if (shelf && e.dataTransfer?.types.includes(SHELF_MIME) && stageRef.current) { e.preventDefault(); dropHint.value = null; setHover(null); const p = toComp(e); void dropShelf(shelf, p, pick(p)); return; }
        const asset = e.dataTransfer?.getData(ASSET_MIME), inner = e.dataTransfer?.getData(COMP_MIME);
        if ((!carriesFiles(e.dataTransfer) && !asset && !inner) || !stageRef.current) return;
        e.preventDefault(); setHover(null);
        const p = toComp(e), frame = frameUnder(c, pick(p));
        if (asset || inner) { dropHint.value = null; void dropOnFrame(frame, asset || inner!, p); return; }
        void dropOnPicture(e.dataTransfer!, p, frame); }} onPointerDownCapture={touchDown} onPointerMove={touchMove} onPointerUp={touchUp} onPointerCancel={touchUp} style={{ cursor: spaceDown ? 'grab' : undefined }}>
      {!bare && grading() && <Scopes />}
      {!bare && S.isolate.value?.some((x) => c.layers[x]) && <div class="hint isolated-hint" role="status">{t('viewport.isolatedHint', { name: S.isolate.value.filter((x) => c.layers[x]).map((x) => layerName(x, c.layers[x])).join(', ') })}</div>}
      {!bare && currentRemote?.error && <div class="hint" style={{ position: 'absolute', top: 48, right: 12, zIndex: 4 }}>{t('viewport.isolatedUnavailable', { error: plainRenderMessage(currentRemote.error) })}</div>}
      {!bare && <div class="toolbar" data-tour="viewport-tools" onPointerDown={(e) => e.stopPropagation()}>
        <button class="zoom" onClick={zoomMenu} title={t('viewport.zoomCtrlWheel')}>{Math.round(scale * 100)} %</button>
        {/* first after the zoom: still in sight where the toolbar scrolls (a phone) */}
        <ProblemsButton />
        <span class="sep" />
        <button class={`icon-btn sm round${safe ? ' on' : ''}`} title={t('viewport.safeZones')} onClick={() => { S.safe.value = !safe; }}><Icon name="safe" /></button>
        <button class={`icon-btn sm round${grid ? ' on' : ''}`} title={t('viewport.grid')} onClick={() => { S.grid.value = !grid; }}><Icon name="grid" /></button>
        <button class={`icon-btn sm round rulers${S.rulers.value ? ' on' : ''}`} title={t('viewport.rulers')} aria-pressed={S.rulers.value} onClick={() => { S.rulers.value = !S.rulers.peek(); }}><Icon name="ruler" /></button>
        <button class={`icon-btn sm round magnet${S.magnet.value ? ' on' : ''}`} title={t('viewport.magnet')} aria-pressed={S.magnet.value} onClick={() => { S.magnet.value = !S.magnet.peek(); }}><Icon name="magnet" /></button>
        <button class={`icon-btn sm round${onion ? ' on' : ''}`} data-onion title={t('viewport.onionSkin')} onClick={() => { S.onion.value = !onion; }} onContextMenu={(e) => { e.preventDefault(); onionMenu(e); }}><Icon name="onion" /></button>
        <button class={`icon-btn sm round depth-toggle${S.depthView.value ? ' on' : ''}`} title={t('depth.title')} aria-pressed={S.depthView.value} onClick={() => { S.depthView.value = !S.depthView.peek(); }}><Icon name="layers" /></button>
        <span class="sep" />
        <QualityButton />
      </div>}
      {!bare && S.rulers.value && <>
        <div class="ruler ruler-x" title={t('viewport.rulerHint')} onPointerDown={(e) => pullGuide(e as unknown as PointerEvent, 'y')} onContextMenu={guidesMenu}>
          {rulerMarks(c.width, scale).map((m) => <span key={m.at} class={`mark${m.label !== undefined ? ' major' : ''}`} style={{ left: left + m.at * scale }}>{m.label}</span>)}
        </div>
        <div class="ruler ruler-y" title={t('viewport.rulerHint')} onPointerDown={(e) => pullGuide(e as unknown as PointerEvent, 'x')} onContextMenu={guidesMenu}>
          {rulerMarks(c.height, scale).map((m) => <span key={m.at} class={`mark${m.label !== undefined ? ' major' : ''}`} style={{ top: top + m.at * scale }}>{m.label}</span>)}
        </div>
      </>}
      {!bare && selected.length > 1 && !snapped && (() => {
        // the bar by the selection (plan K4): align, space evenly, the same size, and what they line up on
        const items = manyItems();
        if (items.length < 2) return null;
        const box = commonBox(items.map(({ g }) => outline(g, c)));
        // under the box, clear of its turn handle above; above it when the box reaches the bottom of the view
        const below = top + (box.y + box.h) * scale + 14, x = left + (box.x + box.w / 2) * scale;
        const y = below + 40 < (host.current?.clientHeight ?? Infinity) ? below : Math.max(28, top + box.y * scale - (coarse ? 100 : 80));
        return <div class="align-bar" role="toolbar" aria-label={t('panel.alignBar')} style={{ left: x, top: y }} onPointerDown={(e) => e.stopPropagation()}>
          {ALIGN_WAYS.map((w) => <button key={w.how} class="icon-btn sm" title={w.label()} aria-label={w.label()} onClick={() => alignSelection(w.how)}><Icon name={w.icon} /></button>)}
          <span class="sep" />
          <button class="icon-btn sm" title={t('panel.distributeH')} aria-label={t('panel.distributeH')} onClick={() => distributeSelection('x')}><Icon name="distributeH" /></button>
          <button class="icon-btn sm" title={t('panel.distributeV')} aria-label={t('panel.distributeV')} onClick={() => distributeSelection('y')}><Icon name="distributeV" /></button>
          <button class="icon-btn sm" title={t('panel.sameWidth')} aria-label={t('panel.sameWidth')} onClick={() => sameSizeSelection('w')}><Icon name="sameWidth" /></button>
          <button class="icon-btn sm" title={t('panel.sameHeight')} aria-label={t('panel.sameHeight')} onClick={() => sameSizeSelection('h')}><Icon name="sameHeight" /></button>
          <span class="sep" />
          <button class="btn ghost sm align-to" title={t('panel.alignTo', { what: alignToLabel(S.alignTo.value) })} onClick={(e) => openMenu(e.currentTarget.getBoundingClientRect(), (['selection', 'frame', 'safe', 'key'] as const).map((to) => ({ label: `${S.alignTo.peek() === to ? '✓ ' : ''}${alignToLabel(to)}`, onClick: () => { S.alignTo.value = to; } })))}>{alignToLabel(S.alignTo.value)}</button>
        </div>;
      })()}
      {placing && <Popover anchor={placing.anchor} onClose={() => setPlacing(null)} class="guide-place">
        <div class="prop"><span /><span class="plabel static">{placing.axis === 'x' ? 'X' : 'Y'}</span><div class="pvalue">
          <NumberField value={c.guides?.[placing.axis]?.[placing.index] ?? 0} unit="px" step={1} onCommit={(v) => { commit(t('viewport.guideMove'), moveGuideOps(S.doc.peek(), compId, placing.axis, placing.index, v)); setPlacing(null); }} />
        </div><span /></div>
      </Popover>}
      {!bare && S.depthView.value && (() => {
        // the root layers by their depth, as the camera places them (plan K17)
        const items = c.order.filter((id) => c.layers[id] && c.layers[id].visible !== false && c.layers[id].type !== 'audio').map((id) => {
          const b = worldBox(layerAt, c, id, now), d = Number(layerAt(id)?.transform.depth ?? 0);
          return b ? { id, x0: b.x, x1: b.x + b.w, y0: b.y, y1: b.y + b.h, depth: d } : null;
        }).filter((x): x is NonNullable<typeof x> => !!x);
        return <DepthPanel items={items} cam={camNow()} compId={compId} comp={[c.width, c.height]} now={now} />;
      })()}
      {!bare && <PointerCoords />}
      {watched && <WatchControls />}
      {(picking.value || (!bare && S.tool.value === 'dropper')) && <Loupe canvas={() => preview.canvas} render={() => preview.renderer?.render(uiTime.peek())} />}
      {!bare && <div class="draw-bar" role="toolbar" aria-label={t('viewport.tools')}>
        {DRAW_TOOLS.map((x) => <button key={x.id} type="button" class={`icon-btn${S.tool.value === x.id ? ' on' : ''}`} data-tool={x.id} aria-pressed={S.tool.value === x.id} title={`${toolLabel(x.id)} (${shownKey(`${x.shift ? 'Shift+' : ''}${x.key.toUpperCase()}`)})`} onClick={() => { setPen(null); S.tool.value = x.id; }}><Icon name={({ select: 'cursor', text: 'text', rect: 'rect', ellipse: 'ellipse', line: 'line', arrow: 'arrow', pen: 'bezier', pencil: 'pencil', hand: 'hand', camera: 'film', dropper: 'dropper' } as const)[x.id]} /></button>)}
        {/* the pen on the chosen layer: a mask of it (plan J7.1) */}
        {S.tool.value === 'pen' && geo && <button type="button" class={`icon-btn${penMask ? ' on' : ''}`} data-pen-mask aria-pressed={penMask} title={t('viewport.penMask', { name: c.layers[geo.layer.id]?.name ?? geo.layer.id })} onClick={() => setPenMask(!penMask)}><Icon name="frame" /></button>}
      </div>}
      <div class={`stage${picking.value ? ' picking' : ''}${scale * (window.devicePixelRatio || 1) >= 2 ? ' pixels' : ''}${!bare && S.tool.value !== 'select' ? ` drawing tool-${S.tool.value}` : ''}`} ref={stageRef} style={{ left, top, width: sw, height: sh }} onContextMenu={onContextMenu} onDblClick={onDblClick} onPointerDown={onPointerDown} onPointerMove={onMove} onPointerLeave={() => { setHover(null); pointerAt.value = null; }}>
        <WebSceneFrames doc={doc} compId={compId} now={now} scale={scale} projectId={projectId} layerAt={layerAt} />
        {writing && writing.compId === compId && (() => {
          // its last place kept while the preview is made anew (a zoom, a quality change): the field is never taken away mid-word
          const g = geometry(layerAt, c, writing.id, now) ?? (writingGeo.current?.id === writing.id ? writingGeo.current.g : null);
          if (g) writingGeo.current = { id: writing.id, g };
          return g && <TextInPicture key={writing.id} w={writing} geo={g} scale={scale} path={propPath(compId, writing.id, 'text')} onDone={() => setWriting(null)} />;
        })()}
        {cropping && cropping.compId === compId && <CropInPicture key={cropping.id} crop={cropping} geo={cropping.g} scale={scale} onDone={() => setCropping(null)} />}
        {watched && <WatchInterface />}
        <svg class="overlay" ref={svgRef} viewBox={`0 0 ${c.width} ${c.height}`} preserveAspectRatio="none">
          {!bare && <ParentAround width={c.width} height={c.height} />}
          {grid && <g>
            {[1, 2].map((i) => <line key={`v${i}`} class="grid-line" x1={(c.width * i) / 3} y1={0} x2={(c.width * i) / 3} y2={c.height} />)}
            {[1, 2].map((i) => <line key={`h${i}`} class="grid-line" x1={0} y1={(c.height * i) / 3} x2={c.width} y2={(c.height * i) / 3} />)}
            <line class="grid-line" x1={c.width / 2 - 20 / scale} y1={c.height / 2} x2={c.width / 2 + 20 / scale} y2={c.height / 2} />
            <line class="grid-line" x1={c.width / 2} y1={c.height / 2 - 20 / scale} x2={c.width / 2} y2={c.height / 2 + 20 / scale} />
          </g>}
          {grid && c.layoutGrid && <g class="layout-grid">
            {gridColumns(c).map(([x0, x1], i) => <rect key={`c${i}`} class="grid-column" x={x0} y={c.layoutGrid?.margin ?? 0} width={x1 - x0} height={c.height - 2 * (c.layoutGrid?.margin ?? 0)} />)}
            {(c.layoutGrid.step ?? 0) >= 4 && c.width / c.layoutGrid.step! <= 200 && <path class="grid-step" d={[...Array.from({ length: Math.floor(c.width / c.layoutGrid.step!) }, (_, i) => `M${(i + 1) * c.layoutGrid!.step!} 0V${c.height}`), ...Array.from({ length: Math.floor(c.height / c.layoutGrid.step!) }, (_, i) => `M0 ${(i + 1) * c.layoutGrid!.step!}H${c.width}`)].join('')} />}
          </g>}
          {!bare && (['x', 'y'] as const).flatMap((axis) => (c.guides?.[axis] ?? []).map((v, i) => {
            const d = axis === 'x' ? { x1: v, y1: 0, x2: v, y2: c.height } : { x1: 0, y1: v, x2: c.width, y2: v };
            return <g key={`${axis}${i}`} class={`guide${c.guides?.locked ? ' locked' : ''}`}>
              <line class="guide-line" {...d} />
              <line class="guide-hit" {...d} style={{ cursor: c.guides?.locked ? 'default' : axis === 'x' ? 'ew-resize' : 'ns-resize', strokeWidth: 9 / scale }} onPointerDown={(e) => dragGuide(e as unknown as PointerEvent, axis, i)}><title>{t('viewport.guideHint', { at: v })}</title></line>
            </g>;
          }))}
          {pulling && <line class="guide-line pulling" {...(pulling.axis === 'x' ? { x1: pulling.at, y1: 0, x2: pulling.at, y2: c.height } : { x1: 0, y1: pulling.at, x2: c.width, y2: pulling.at })} />}
          {safe && safeZones(c).map((z) => <g key={z.label}>
            <rect class="safe-line" x={z.rect.x} y={z.rect.y} width={z.rect.w} height={z.rect.h} />
            <text class="safe-label" x={z.rect.x + 6 / scale} y={z.rect.y - 6 / scale} style={{ fontSize: 10 / scale }}>{z.label}</text>
          </g>)}
          {onionSkin()}
          {motion && <g class="motion-path">
            <polyline class="path-line" points={poly(motion.dots.map((d) => motion.toPic(d.p)))} />
            <polyline class="path-hit" points={poly(motion.dots.map((d) => motion.toPic(d.p)))} style={{ strokeWidth: 10 / scale }} onPointerDown={(e) => clickPath(e as unknown as PointerEvent)}><title>{t('viewport.pathHint')}</title></polyline>
            {motion.dots.map((d) => { const q = motion.toPic(d.p); return <circle key={`d${d.t}`} class="path-dot" cx={q[0]} cy={q[1]} r={1.6 / scale} />; })}
            {motion.keys.map((k, i) => {
              const at = motion.toPic(k.v), side = (s: 'in' | 'out') => k.bend?.[s] && motion.toPic([k.v[0] + k.bend[s]![0], k.v[1] + k.bend[s]![1]]);
              return <g key={`k${i}`}>
                {(['in', 'out'] as const).map((sd) => { const h = side(sd); return h && <g key={sd}><line class="path-tangent" x1={at[0]} y1={at[1]} x2={h[0]} y2={h[1]} /><circle class="gizmo-handle path-tangent-handle" cx={h[0]} cy={h[1]} r={handleR * 0.8} onPointerDown={(e) => dragPathTangent(e as unknown as PointerEvent, i, sd)} /></g>; })}
                <rect class={`gizmo-handle path-key${k.bend ? ' bent' : ''}`} x={at[0] - handleR * 0.8} y={at[1] - handleR * 0.8} width={handleR * 1.6} height={handleR * 1.6} onPointerDown={(e) => dragPathKey(e as unknown as PointerEvent, i)}><title>{t('viewport.pathKeyHint', { t: Math.round(k.t * 100) / 100 })}</title></rect>
              </g>;
            })}
          </g>}
          {stroke && stroke.length > 1 && <polyline class="draw-stroke" points={stroke.map((q) => q.join(',')).join(' ')} style={{ strokeWidth: 2 / scale }} />}
          {pen && pen.points.length > 0 && (() => {
            const d = pen.points.map((q, i) => { if (!i) return `M${q.p[0]},${q.p[1]}`; const pr = pen.points[i - 1], o = pr.out ?? pr.p, back: Vec2 = q.out && !q.broken ? [2 * q.p[0] - q.out[0], 2 * q.p[1] - q.out[1]] : q.p; return `C${o[0]},${o[1]} ${back[0]},${back[1]} ${q.p[0]},${q.p[1]}`; }).join(' ');
            const lastP = pen.points[pen.points.length - 1];
            return <g class="pen-draft">
              <path class="draw-stroke" d={d} style={{ strokeWidth: 2 / scale }} />
              {pen.at && <line class="pen-band" x1={lastP.p[0]} y1={lastP.p[1]} x2={pen.at[0]} y2={pen.at[1]} style={{ strokeWidth: 1 / scale }} />}
              {pen.points.map((q, i) => <rect key={i} class={`pen-point${i === 0 ? ' first' : ''}`} x={q.p[0] - 4 / scale} y={q.p[1] - 4 / scale} width={8 / scale} height={8 / scale} style={{ strokeWidth: 1 / scale }} />)}
            </g>;
          })()}
          {marquee && (() => { const r = rectBetween(marquee.a, marquee.b); return <rect class={`marquee${marquee.b[0] >= marquee.a[0] ? ' whole' : ''}`} x={r.x} y={r.y} width={r.w} height={r.h} />; })()}
          {!bare && S.entered.value && c.layers[S.entered.value] && (() => { const g = geometry(layerAt, c, S.entered.value!, now); return g && <polygon class="entered-group" points={poly(outline(g, c))} />; })()}
          {snapped && <g class="snap-guides">
            {snapped.lines.map((l, i) => l.axis === 'x' ? <line key={`l${i}`} class="snap-line" x1={l.at} y1={l.from} x2={l.at} y2={l.to} /> : <line key={`l${i}`} class="snap-line" x1={l.from} y1={l.at} x2={l.to} y2={l.at} />)}
            {snapped.gaps.map((g, i) => g.axis === 'x'
              ? <g key={`g${i}`}><line class="snap-gap" x1={g.from} y1={g.at} x2={g.to} y2={g.at} /><text class="snap-label" x={(g.from + g.to) / 2} y={g.at - 4 / scale} style={{ fontSize: 10 / scale }}>{Math.round(g.length)}</text></g>
              : <g key={`g${i}`}><line class="snap-gap" x1={g.at} y1={g.from} x2={g.at} y2={g.to} /><text class="snap-label" x={g.at + 4 / scale} y={(g.from + g.to) / 2} style={{ fontSize: 10 / scale }}>{Math.round(g.length)}</text></g>)}
          </g>}
          {hoverGeo && <polygon class="gizmo-hover" points={poly(outline(hoverGeo, c))} />}
          {measured && <g class="measure">
            {measured.map((g, i) => <g key={`m${i}`}><line class="measure-gap" x1={g.from[0]} y1={g.from[1]} x2={g.to[0]} y2={g.to[1]} /><text class="measure-label" x={(g.from[0] + g.to[0]) / 2 + (g.axis === 'y' ? 4 / scale : 0)} y={(g.from[1] + g.to[1]) / 2 - (g.axis === 'x' ? 4 / scale : 0)} style={{ fontSize: 11 / scale }}>{num(g.length, 1)}</text></g>)}
          </g>}
          {!bare && selected.length > 1 && selected.map((id) => { const g = geometry(layerAt, c, id, now); return g && <polygon key={id} class="gizmo-box" points={poly(outline(g, c))} />; })}
          {!bare && selected.length > 1 && (() => {
            // the common box (plan K1): its corners scale all of them, the handle above it turns them
            const items = manyItems();
            if (!items.length) return null;
            const box = commonBox(items.map(({ g }) => outline(g, c)));
            const pts: Vec2[] = [[box.x, box.y], [box.x + box.w, box.y], [box.x + box.w, box.y + box.h], [box.x, box.y + box.h]];
            const top: Vec2 = [box.x + box.w / 2, box.y], rot: Vec2 = [top[0], top[1] - (coarse ? 38 : 26) / scale];
            return <g class="group-box">
              <polygon class="gizmo-box group" points={poly(pts)} />
              <line class="gizmo-box" x1={top[0]} y1={top[1]} x2={rot[0]} y2={rot[1]} />
              <circle class="gizmo-handle group-rotate" cx={rot[0]} cy={rot[1]} r={handleR} style={{ cursor: 'grab' }} onPointerDown={(e) => dragRotateMany(e as unknown as PointerEvent)}><title>{t('viewport.rotateLayersHint')}</title></circle>
              {pts.map((p, i) => <rect key={i} class="gizmo-handle group-corner" x={p[0] - handleR} y={p[1] - handleR} width={handleR * 2} height={handleR * 2} style={{ cursor: i % 2 ? 'nesw-resize' : 'nwse-resize' }} onPointerDown={(e) => dragScaleMany(e as unknown as PointerEvent, i as 0 | 1 | 2 | 3)}><title>{t('viewport.scaleLayersHint')}</title></rect>)}
            </g>;
          })()}
          {geo && (() => {
            const pts = outline(geo, c);
            const tr = geo.layer.transform;
            const anchor = apply(geo.parent, tr.position);
            const topMid: Vec2 = [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2];
            const up = apply(geo.matrix, [geo.bounds.x + geo.bounds.w / 2, geo.bounds.y]);
            const dir = Math.hypot(up[0] - anchor[0], up[1] - anchor[1]) > 1 ? [up[0] - anchor[0], up[1] - anchor[1]] : [0, -1];
            const n = Math.hypot(dir[0], dir[1]);
            const rot: Vec2 = [topMid[0] + (dir[0] / n) * (coarse ? 38 : 26) / scale, topMid[1] + (dir[1] / n) * (coarse ? 38 : 26) / scale];
            return <g>
              <polygon class="gizmo-box" points={poly(pts)} />
              <line class="gizmo-box" x1={topMid[0]} y1={topMid[1]} x2={rot[0]} y2={rot[1]} />
              <circle class="gizmo-handle" cx={rot[0]} cy={rot[1]} r={handleR} style={{ cursor: 'grab' }} onPointerDown={(e) => dragRotate(e as unknown as PointerEvent, geo)} />
              {/* just outside a corner the layer turns (plan K16); inside the zone's part over the layer, it moves */}
              {pts.map((p, i) => <circle key={`rz${i}`} class="rotate-zone" cx={p[0]} cy={p[1]} r={handleR * 3} onPointerDown={(e) => { const pe = e as unknown as PointerEvent; if (inside(geo, toComp(pe))) { if (!c.layers[selected[0]]?.locked) dragMove(pe, selected[0], geo); return; } dragRotate(pe, geo); }}><title>{t('viewport.rotateHint')}</title></circle>)}
              {corners(geo.bounds).map((cn, i) => {
                const p = pts[i];
                return <rect key={i} class="gizmo-handle" x={p[0] - handleR} y={p[1] - handleR} width={handleR * 2} height={handleR * 2} style={{ cursor: i % 2 ? 'nesw-resize' : 'nwse-resize' }} onPointerDown={(e) => (columnText(geo) ? dragTextSize : dragScale)(e as unknown as PointerEvent, geo, cn)} />;
              })}
              {(() => { try { return geo.layer.node.handles?.(geo.layer.props as never) ?? []; } catch { return []; } })().map((h, i) => {
                const p = apply(geo.matrix, h.at);
                return <rect key={`h${i}`} class="gizmo-handle node-handle" data-handle-prop={h.prop} x={p[0] - handleR} y={p[1] - handleR} width={handleR * 2} height={handleR * 2} transform={`rotate(45 ${p[0]} ${p[1]})`} style={{ cursor: 'move' }} onPointerDown={(e) => dragHandle(e as unknown as PointerEvent, geo, h)}><title>{t(geo.layer.node.props[h.prop]?.label ?? h.prop)}</title></rect>;
              })}
              {/* the gradient edited in the picture (plan J9.4): its line or circle, its points, its stops */}
              {(() => {
                const pe = paintEdit.value;
                if (!pe || pe.layer !== geo.layer.id) return null;
                const paint = geo.layer.props[pe.prop] as Paint;
                if (!paint || typeof paint === 'string') return null;
                const guide = paintGuide(paint), M = geo.matrix;
                return <g class="paint-gizmo">
                  {guide?.line && (() => { const a = apply(M, guide.line[0]), b = apply(M, guide.line[1]); return <line class="gizmo-tangent" x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />; })()}
                  {guide?.circle && (() => { const ctr = apply(M, guide.circle.c), r = Math.hypot(M.a, M.b) * guide.circle.r; return <circle class="gizmo-tangent" cx={ctr[0]} cy={ctr[1]} r={r} fill="none" />; })()}
                  {paintHandles(paint).map((h) => { const p = apply(M, h.at); return <circle key={h.key} class={`gizmo-handle paint-handle${h.stop ? ' stop' : ''}`} data-paint-handle={h.key} cx={p[0]} cy={p[1]} r={handleR * (h.stop ? 0.8 : 1)} style={{ cursor: 'move' }} onPointerDown={(e) => { if (e.button === 0) dragPaint(e as unknown as PointerEvent, geo, pe.prop, paint, h.key); }} />; })}
                </g>;
              })()}
              {pathsOf(geo).map(([prop, pv]) => <g key={prop}>
                {/* the outline itself; a fat invisible stroke over it catches the Alt+click that adds a vertex */}
                <path class="gizmo-outline" d={pathD(pv)} transform={`matrix(${geo.matrix.a}, ${geo.matrix.b}, ${geo.matrix.c}, ${geo.matrix.d}, ${geo.matrix.e}, ${geo.matrix.f})`} />
                <path d={pathD(pv)} transform={`matrix(${geo.matrix.a}, ${geo.matrix.b}, ${geo.matrix.c}, ${geo.matrix.d}, ${geo.matrix.e}, ${geo.matrix.f})`}
                  fill="none" stroke="transparent" stroke-width={12} style={{ pointerEvents: 'stroke', cursor: 'crosshair' }}
                  onPointerDown={(e) => { if (e.altKey) addVertex(e as unknown as PointerEvent, geo, prop, pv); }} />
                {/* the tangents under the vertices: a corner's (none yet) is pulled out with Alt from its vertex */}
                {vertex !== null && vertexPath === prop && pv.v[vertex] && (['i', 'o'] as const).map((which) => {
                  const t = (which === 'i' ? pv.i?.[vertex] : pv.o?.[vertex]) ?? [0, 0];
                  const from = apply(geo.matrix, pv.v[vertex]);
                  const to = apply(geo.matrix, [pv.v[vertex][0] + t[0], pv.v[vertex][1] + t[1]]);
                  return <g key={which}>
                    <line class="gizmo-tangent" x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} />
                    <circle class="gizmo-handle tangent-handle" cx={to[0]} cy={to[1]} r={handleR * 0.8} style={{ cursor: 'move' }}
                      onPointerDown={(e) => dragTangent(e as unknown as PointerEvent, geo, prop, pv, vertex, which)} />
                  </g>;
                })}
                {pv.v.map((pt, i) => {
                  const p = apply(geo.matrix, pt);
                  return <rect key={`v${i}`} class={`gizmo-handle path-handle${pickedOn(geo.layer.id, prop).includes(i) ? ' on' : ''}${prop.startsWith('masks.') ? ' mask-handle' : ''}`} x={p[0] - handleR} y={p[1] - handleR} width={handleR * 2} height={handleR * 2} transform={`rotate(45 ${p[0]} ${p[1]})`} style={{ cursor: 'move' }}
                    onPointerDown={(e) => { e.stopPropagation(); if (e.button === 0) dragVertex(e as unknown as PointerEvent, geo, prop, pv, i); }}
                    onDblClick={(e) => { e.stopPropagation(); if (canEdit(selected[0], prop)) commit(t('viewport.editName', { name: labelOf(geo, prop) }), opsFor(selected[0], prop, toggleSmooth(pv, i))); }}
                    onContextMenu={(e) => vertexMenu(e as unknown as MouseEvent, geo, prop, pv, i)} data-vertex={i}><title>{`${prop} · ${i + 1}`}</title></rect>;
                })}
              </g>)}
              <g style={{ cursor: 'move' }} onPointerDown={(e) => dragAnchor(e as unknown as PointerEvent, geo, e.altKey)}>
                <circle class="gizmo-anchor" cx={anchor[0]} cy={anchor[1]} r={4 / scale} />
                <line class="gizmo-anchor" x1={anchor[0] - 7 / scale} y1={anchor[1]} x2={anchor[0] + 7 / scale} y2={anchor[1]} />
                <line class="gizmo-anchor" x1={anchor[0]} y1={anchor[1] - 7 / scale} x2={anchor[0]} y2={anchor[1] + 7 / scale} />
                <circle cx={anchor[0]} cy={anchor[1]} r={Math.max(handleR, 8 / scale)} fill="transparent" stroke="none" />
              </g>
              {/* an effect's points, over the anchor: a mesh's middle point sits on it (plan H8.4) */}
              {(() => { const b = boxOf(geo); return effectHandles(geo).map((h, i) => {
                const x = h.space === 'composition' ? h.at[0] : b.x + h.at[0] * b.w, y = h.space === 'composition' ? h.at[1] : b.y + h.at[1] * b.h;
                return <circle key={`fx${i}`} class="gizmo-handle effect-handle" cx={x} cy={y} r={handleR * 0.9} style={{ cursor: 'move' }} onPointerDown={(e) => dragEffectHandle(e as unknown as PointerEvent, geo, h)}><title>{h.label}</title></circle>;
              }); })()}
            </g>;
          })()}
        </svg>
        {/* a layer that waits for a setting (a transcript, an event list): a button that leads to it in the inspector (plan C6) */}
        {!bare && [...S.waiting.value].map(([id, prop]) => {
          const g = geometry(layerAt, c, id, now), L = g?.layer ?? layerAt(id);
          if (!L) return null;
          const own = g && !(g.bounds.w === c.width && g.bounds.h === c.height && !L.node.bounds);
          const [x, y] = own ? apply(g.matrix, [g.bounds.x + g.bounds.w / 2, g.bounds.y + g.bounds.h * 0.78]) : apply(g?.matrix ?? new DOMMatrix([1, 0, 0, 1, L.transform.position[0], L.transform.position[1]]), [0, 70]);
          return <button key={id} class="btn sm choose-setting" style={{ left: `${(x / c.width) * 100}%`, top: `${(y / c.height) * 100}%` }}
            onPointerDown={(e) => e.stopPropagation()} onClick={() => { select([id]); S.focusProp.value = `${id}.${prop}`; }}>
            {t('viewport.chooseNamed', { name: t(L.node.props[prop]?.label ?? prop) })}
          </button>;
        })}
        {overlay}
      </div>
      {!preview.renderer && !S.renderError.value && <div class="loading" role="status" style={{ left, top, width: sw, height: sh }}><Loader /><span>{t('viewport.loadingAssets')}</span></div>}
      {S.renderError.value && <div class="error" title={S.renderError.value}>{plainRenderMessage(S.renderError.value)}</div>}
      {pending && !bare && (hasVariants.value
        ? <VariantsView left={left} top={top} width={sw} height={sh} />
        : curtainOn.value && S.showProposal.value && <ProposalCurtain left={left} top={top} width={sw} height={sh} />)}
      {pending && !bare && (
        <div class="banner ai">
          <Icon name="chat" />
          <span class="label">{S.showProposal.value ? t('viewport.proposalPreview') : t('viewport.proposalHidden')} : {S.proposal.value!.label}</span>
          <button class="btn sm ghost" onClick={() => { S.showProposal.value = !S.showProposal.value; }}>{S.showProposal.value ? t('viewport.showOriginal') : t('viewport.showProposal')}</button>
          <ProposalTools />
          <button class="btn sm" onClick={() => decide(false)}>{t('common.decline')}</button>
          <button class="btn sm primary" onClick={() => decide(true)}>{t('common.apply')}</button>
        </div>
      )}
    </div>
  );
}

let abortDrag: (() => void) | null = null;

/** follow the pointer until release (or until the system takes the touch over) */
function track(move: (e: PointerEvent) => void, end: () => void) {
  const stop = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); abortDrag = null; };
  const up = () => { stop(); end(); };
  abortDrag = () => { stop(); cancelDraft(); };
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
}


/** the onion skin's settings, from the right click on its button (plan L11): frames before, after, between them, opacity */
function onionMenu(at: { clientX: number; clientY: number }) {
  const o = prefs.peek().onion, set = (patch: Partial<typeof o>) => { setPrefs({ onion: { ...o, ...patch } }); S.onion.value = true; };
  openMenu(at, [
    { section: t('onion.before') }, ...[1, 2, 3, 5].map((n) => ({ label: String(n), check: o.before === n, onClick: () => set({ before: n }) })),
    { section: t('onion.after') }, ...[0, 1, 2, 3, 5].map((n) => ({ label: String(n), check: o.after === n, onClick: () => set({ after: n }) })),
    { section: t('onion.step') }, ...[1, 2, 4, 8].map((n) => ({ label: t('onion.frames', { n }), check: o.step === n, onClick: () => set({ step: n }) })),
    { section: t('onion.opacity') }, ...[0.25, 0.5, 0.75].map((n) => ({ label: `${n * 100} %`, check: o.opacity === n, onClick: () => set({ opacity: n }) })),
  ]);
}
