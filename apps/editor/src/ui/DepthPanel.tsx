// Camera and depth (plan K17): the composition's root layers seen from above and from the side by their depth, the
// camera with what it frames and the depth it keeps sharp; a layer dragged up or down there changes its depth, the
// focus line dragged changes the focus; each layer's blur in its tip; the camera moves of the gallery (plan F14).

import { useState } from 'preact/hooks';
import { pointer, propPath, type Op, type Vec2 } from '@tramme/core';
import { t } from '../i18n/index.ts';
import { cancelDraft, commit, draft, S, select } from '../state.ts';
import { editAtOps, layerName } from '../model.ts';
import { depthView, type Cam, type DepthItem } from '../depth-view.ts';
import { CAMERA_MOVES, CAMERA_MOVE_NAMES, cameraMoveOps, movable } from '../camera-moves.ts';
import { openMenu } from './controls.tsx';
import { Icon } from './icons.tsx';

const W = 220, H = 150;

export function DepthPanel({ items, cam, compId, comp, now }: { items: DepthItem[]; cam: Cam; compId: string; comp: Vec2; now: number }) {
  const [, setTick] = useState(0);
  const selected = S.selection.value;
  const fps = S.doc.peek().compositions[compId]?.fps ?? 30;
  /** a layer's depth, or the focus, dragged in a view */
  const drag = (e: PointerEvent, view: ReturnType<typeof depthView>, what: { layer: string } | 'focus') => {
    e.preventDefault(); e.stopPropagation();
    const svg = (e.currentTarget as SVGElement).ownerSVGElement!, r = svg.getBoundingClientRect(), k = H / r.height;
    const path = what === 'focus' ? pointer('compositions', compId, 'camera', 'focus') : propPath(compId, what.layer, 'transform.depth');
    if (what !== 'focus') select([what.layer]);
    let last: number | null = null;
    const ops = (v: number): Op[] => editAtOps(S.doc.peek(), path, v, now, fps);
    const move = (ev: PointerEvent) => { last = Math.round(view.fromView(0, (ev.clientY - r.top) * k) / 10) * 10; draft(ops(last)); };
    const up = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up);
      if (last === null) { cancelDraft(); return; }
      commit(what === 'focus' ? t('depth.setFocus') : t('depth.setDepth'), ops(last));
      setTick((x) => x + 1);
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  };
  const view = (axis: 'x' | 'y') => {
    const v = depthView(items, cam, comp, axis, [W, H]);
    return (
      <svg class={`depth-view depth-${axis}`} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={axis === 'x' ? t('depth.fromAbove') : t('depth.fromSide')}>
        <line class="depth-frame" x1={v.frame[0][0][0]} y1={v.frame[0][0][1]} x2={v.frame[0][1][0]} y2={v.frame[0][1][1]} />
        <line class="depth-frame" x1={v.frame[1][0][0]} y1={v.frame[1][0][1]} x2={v.frame[1][1][0]} y2={v.frame[1][1][1]} />
        <line class="depth-screen" x1={v.screen[0][0]} y1={v.screen[0][1]} x2={v.screen[1][0]} y2={v.screen[1][1]} />
        <line class="depth-focus" x1={v.focus[0][0]} y1={v.focus[0][1]} x2={v.focus[1][0]} y2={v.focus[1][1]} onPointerDown={(e) => drag(e as unknown as PointerEvent, v, 'focus')}><title>{t('depth.focusHint', { depth: Math.round(cam.focus) })}</title></line>
        {v.layers.map((l) => (
          <line key={l.id} class={`depth-layer${selected.includes(l.id) ? ' on' : ''}`} data-depth-layer={l.id} x1={l.a[0]} y1={l.a[1]} x2={l.b[0]} y2={l.b[1]} style={{ opacity: l.blur > 0.25 ? Math.max(0.35, 1 - l.blur / 40) : 1 }}
            onPointerDown={(e) => drag(e as unknown as PointerEvent, v, { layer: l.id })}>
            <title>{t('depth.layerHint', { name: layerName(l.id, S.doc.peek().compositions[compId].layers[l.id]), depth: Math.round(l.depth), blur: Math.round(l.blur * 10) / 10 })}</title>
          </line>
        ))}
        <circle class="depth-camera" cx={v.camera[0]} cy={v.camera[1]} r={4} />
      </svg>
    );
  };
  const moves = (e: MouseEvent) => {
    const doc = S.doc.peek(), c = doc.compositions[compId], id = selected.find((x) => movable(c.layers[x]));
    openMenu((e.currentTarget as HTMLElement).getBoundingClientRect(), id
      ? CAMERA_MOVES.map((m) => ({ label: t(CAMERA_MOVE_NAMES[m]), onClick: () => { const ops = cameraMoveOps(S.doc.peek(), compId, id, m, { at: now }); if (ops.length) commit(t(CAMERA_MOVE_NAMES[m]), ops); } }))
      : [{ label: t('depth.movesNeedShot'), disabled: true, onClick: () => {} }]);
  };
  return (
    <div class="depth-panel" onPointerDown={(e) => e.stopPropagation()}>
      <div class="depth-head"><span>{t('depth.title')}</span><button type="button" class="btn xs" onClick={moves}><Icon name="film" />{t('depth.cameraMoves')}</button></div>
      <div class="depth-views">
        <figure>{view('x')}<figcaption>{t('depth.fromAbove')}</figcaption></figure>
        <figure>{view('y')}<figcaption>{t('depth.fromSide')}</figcaption></figure>
      </div>
      <p class="hint">{t('depth.hint', { zoom: Math.round(cam.zoom * 100), focus: Math.round(cam.focus), blur: cam.blur })}</p>
    </div>
  );
}
