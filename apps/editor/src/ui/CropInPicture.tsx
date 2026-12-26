// Cropping in the picture (plan K10): a double click on an image or a video shows its whole picture, the part outside
// the frame dimmed, with handles on the frame's edges and corners; a drag inside the frame slides the picture under it.
// A ratio is free or fixed (the picture's own, 1:1, 4:5, 4:3, 16:9, 9:16). Enter, or Done, keeps the crop in one change;
// Escape leaves the layer as it was. What it computes is in crop.ts.

import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { applyOps, type Vec2 } from '@tramme/core';
import { t } from '../i18n/index.ts';
import { cancelDraft, commit, draft, S } from '../state.ts';
import { cropOps, cropResult, dragFrame, frameAtRatio, frameBox, HANDLES, panPicture, pictureBox, RATIOS, type Box, type CropProps, type Handle } from '../crop.ts';
import { setAtOps, propPath } from '../model.ts';
import type { Geo } from './geometry.ts';

export interface Cropping { id: string; compId: string }

/** the source's width and height, read from its file */
function sourceSize(src: string, video: boolean): Promise<Vec2> {
  return new Promise((ok, fail) => {
    if (video) {
      const v = document.createElement('video');
      v.preload = 'metadata'; v.muted = true;
      v.onloadedmetadata = () => ok([v.videoWidth, v.videoHeight]);
      v.onerror = () => fail(new Error('video'));
      v.src = src;
    } else {
      const i = new Image();
      i.onload = () => ok([i.naturalWidth, i.naturalHeight]);
      i.onerror = () => fail(new Error('image'));
      i.src = src;
    }
  });
}

export function CropInPicture({ crop, geo, scale, onDone }: { crop: Cropping; geo: Geo; scale: number; onDone: () => void }) {
  const doc = S.doc.peek(), c = doc.compositions[crop.compId], layer = c.layers[crop.id];
  const L = geo.layer, p = { ...(L.props as Record<string, unknown>) } as unknown as CropProps, type = layer.type;
  const assetId = String((layer.props as Record<string, unknown>)?.[type === 'video' ? 'video' : 'image'] ?? '');
  const [src, setSrc] = useState<Vec2 | null>(null);
  const [pic, setPic] = useState<Box | null>(null);
  const [frame, setFrame] = useState<Box>(frameBox(p.size));
  const [ratio, setRatio] = useState<string>('free');
  const done = useRef(false);
  // the latest frame and picture, read by a key pressed before the page is drawn again
  const now = useRef<{ frame: Box; pic: Box | null }>({ frame, pic });
  now.current = { frame, pic };
  const m = geo.matrix, k = 1 / (scale * Math.hypot(m.a, m.b) || 1);
  const at = { t: S.time.peek(), position: L.transform.position as Vec2, rotation: L.transform.rotation, scale: L.transform.scale as Vec2 };

  useEffect(() => {
    const a = doc.assets[assetId];
    if (!a) { onDone(); return; }
    sourceSize(new URL(a.src, new URL(S.docUrl.peek(), location.href)).href, type === 'video').then((s) => {
      setSrc(s);
      setPic(pictureBox(type, { ...p, box: p.box ?? a.box ?? null }, s[0], s[1]));
    }).catch(() => onDone());
  }, []);
  // the layer as the crop leaves it, its whole picture shown, while the crop is made
  const result = (f: Box, pc: Box) => cropResult(type, { ...p, box: p.box ?? doc.assets[assetId]?.box ?? null }, pc, f, src![0], src![1]);
  const show = (f: Box, pc: Box) => {
    const ops = cropOps(doc, crop.compId, crop.id, result(f, pc), at);
    draft([...ops, ...setAtOps(applyOps(doc, ops).doc, propPath(crop.compId, crop.id, 'crop'), false)]);
  };
  useLayoutEffect(() => { if (src && pic) show(frame, pic); }, [src]);
  const keep = () => {
    const { frame, pic } = now.current;
    if (done.current || !src || !pic) return;
    done.current = true;
    cancelDraft();
    const f0 = frameBox(p.size), same = Math.abs(f0.x - frame.x) + Math.abs(f0.y - frame.y) + Math.abs(f0.w - frame.w) + Math.abs(f0.h - frame.h) < 1e-6;
    const start = pictureBox(type, { ...p, box: p.box ?? doc.assets[assetId]?.box ?? null }, src[0], src[1]);
    if (!same || Math.abs(start.x - pic.x) + Math.abs(start.y - pic.y) > 1e-6) commit(t('viewport.crop'), cropOps(doc, crop.compId, crop.id, result(frame, pic), at));
    onDone();
  };
  const leave = () => { if (done.current) return; done.current = true; cancelDraft(); onDone(); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); keep(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); leave(); }
    };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  });
  // taken away mid-crop (another composition, the layer gone): the layer as it was
  useEffect(() => () => { if (!done.current) cancelDraft(); }, []);

  /** a screen move as a move in the layer's own space */
  const toLayer = (dx: number, dy: number): Vec2 => {
    const x = dx / scale, y = dy / scale, det = m.a * m.d - m.b * m.c || 1;
    return [(m.d * x - m.c * y) / det, (-m.b * x + m.a * y) / det];
  };
  const ratioValue = (id: string) => { const r = RATIOS.find((x) => x.id === id)?.ratio ?? null; return r === 'source' ? (src ? src[0] / src[1] : null) : r; };
  const drag = (what: Handle | 'pan') => (e: PointerEvent) => {
    if (!pic) return;
    e.preventDefault(); e.stopPropagation();
    const x0 = e.clientX, y0 = e.clientY, f0 = frame, p0 = pic, r = ratioValue(ratio);
    let f = f0, pc = p0;
    const move = (ev: PointerEvent) => {
      const d = toLayer(ev.clientX - x0, ev.clientY - y0);
      if (what === 'pan') pc = panPicture(p0, d, f0); else f = dragFrame(f0, what, d, p0, r);
      now.current = { frame: f, pic: pc };
      setFrame(f); setPic(pc); show(f, pc);
    };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  };
  const pickRatio = (id: string) => {
    setRatio(id);
    const r = ratioValue(id);
    if (r && pic) { const f = frameAtRatio(frame, pic, r); now.current = { frame: f, pic }; setFrame(f); show(f, pic); }
  };
  if (!pic) return null;
  // where the buttons go: above the highest corner of the picture, on the screen's axes
  const pts = [[pic.x, pic.y], [pic.x + pic.w, pic.y], [pic.x, pic.y + pic.h], [pic.x + pic.w, pic.y + pic.h]].map(([x, y]) => [(m.a * x + m.c * y + m.e) * scale, (m.b * x + m.d * y + m.f) * scale]);
  const barAt = { left: Math.max(4, Math.min(...pts.map((q) => q[0]))), top: Math.max(4, Math.min(...pts.map((q) => q[1])) - 44) };
  const hs = 10 * k, rect = (b: Box) => `M${b.x},${b.y}h${b.w}v${b.h}h${-b.w}Z`;
  const handleAt = (h: Handle): Vec2 => [h.includes('w') ? frame.x : h.includes('e') ? frame.x + frame.w : frame.x + frame.w / 2, h.includes('n') ? frame.y : h.includes('s') ? frame.y + frame.h : frame.y + frame.h / 2];
  return (
    <>
      <div class="crop-bar" style={{ left: barAt.left, top: barAt.top }} onPointerDown={(e) => e.stopPropagation()}>
        {RATIOS.map((r) => <button key={r.id} type="button" class={`btn xs${ratio === r.id ? ' on' : ''}`} data-ratio={r.id} aria-pressed={ratio === r.id} onClick={() => pickRatio(r.id)}>{r.id === 'free' ? t('viewport.cropFree') : r.id === 'source' ? t('viewport.cropSource') : r.id}</button>)}
        <button type="button" class="btn xs crop-cancel" onClick={leave}>{t('common.cancel')}</button>
        <button type="button" class="btn xs primary crop-done" onClick={keep}>{t('viewport.cropDone')}</button>
      </div>
      <svg class="overlay crop-overlay" viewBox={`0 0 ${S.doc.peek().compositions[crop.compId].width} ${S.doc.peek().compositions[crop.compId].height}`} preserveAspectRatio="none" onPointerDown={(e) => e.stopPropagation()} onDblClick={(e) => { e.stopPropagation(); keep(); }}>
        <g transform={`matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`}>
          <path class="crop-dim" d={rect(pic) + rect(frame)} fill-rule="evenodd" />
          <path class="crop-picture" d={rect(pic)} style={{ strokeWidth: 1 * k }} />
          <path class="crop-frame" d={rect(frame)} style={{ strokeWidth: 1.5 * k }} onPointerDown={drag('pan')} />
          {[1, 2].map((i) => <line key={`v${i}`} class="crop-third" x1={frame.x + (frame.w * i) / 3} y1={frame.y} x2={frame.x + (frame.w * i) / 3} y2={frame.y + frame.h} style={{ strokeWidth: k }} />)}
          {[1, 2].map((i) => <line key={`h${i}`} class="crop-third" x1={frame.x} y1={frame.y + (frame.h * i) / 3} x2={frame.x + frame.w} y2={frame.y + (frame.h * i) / 3} style={{ strokeWidth: k }} />)}
          {HANDLES.map((h) => { const [x, y] = handleAt(h); return <rect key={h} class="crop-handle" data-h={h} x={x - hs / 2} y={y - hs / 2} width={hs} height={hs} style={{ strokeWidth: k }} onPointerDown={drag(h)} />; })}
        </g>
      </svg>
    </>
  );
}
