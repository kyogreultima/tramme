// The volume of a time field: a property's value over time (across) for
// every element the field spreads it
// over (down, from the first to run to the last), so the cut of the field
// shows as the slant of the picture; the playhead crosses it. For a field
// along a direction, a dial beside it sets the angle by dragging.

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { angleOfDrag, timeVolume } from '@tramme/core';
import { t } from '../i18n/index.ts';

/** a colour token of the theme as RGB, read from the page (the volume is drawn on a canvas) */
function tokenRgb(name: string, fallback: [number, number, number]): [number, number, number] {
  const probe = document.createElement('span');
  probe.style.color = `var(${name})`;
  document.body.appendChild(probe);
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(getComputedStyle(probe).color);
  probe.remove();
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : fallback;
}

export interface VolumeRows {
  /** each element's values at `times`, raw (volumeNumber) */
  rows: number[][];
  delays: number[];
  times: number[];
}

/** the volume drawn: low values in the panel's ground, high ones in the accent; the playhead in the text's colour */
export function TimeVolumeView({ data, now, angle, onAngle }: { data: VolumeRows; now: number; angle?: number; onAngle?: (deg: number, live: boolean) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const vol = useMemo(() => timeVolume(data.rows, data.delays), [data]);
  const cols = data.times.length, n = vol.cells.length;
  useEffect(() => {
    const c = canvas.current;
    if (!c || !n || !cols) return;
    c.width = cols; c.height = n;
    const g = c.getContext('2d')!, img = g.createImageData(cols, n);
    const lo = tokenRgb('--surface', [24, 24, 28]), hi = tokenRgb('--accent', [232, 163, 61]);
    vol.cells.forEach((row, r) => row.forEach((v, k) => {
      const at = (r * cols + k) * 4;
      for (let ch = 0; ch < 3; ch++) img.data[at + ch] = Math.round(lo[ch] + (hi[ch] - lo[ch]) * v);
      img.data[at + 3] = 255;
    }));
    g.putImageData(img, 0, 0);
  }, [vol, cols, n]);
  const [t0, t1] = [data.times[0] ?? 0, data.times.at(-1) ?? 1];
  const head = t1 > t0 ? Math.min(1, Math.max(0, (now - t0) / (t1 - t0))) : 0;
  const spread = n ? Math.max(...data.delays) - Math.min(...data.delays) : 0;
  return (
    <div class="time-volume">
      <div class="time-volume-row">
        <div class="time-volume-map" title={t('inspector.volumeHint')}>
          <canvas ref={canvas} style={{ height: `${Math.min(140, Math.max(36, n * 6))}px` }} />
          <i class="time-volume-head" style={{ left: `${head * 100}%` }} />
        </div>
        {onAngle && angle !== undefined && <AngleDial angle={angle} onAngle={onAngle} />}
      </div>
      <div class="time-volume-legend faint">{t('inspector.volumeLegend', { n, spread: +spread.toFixed(2) })}</div>
    </div>
  );
}

/** the field's direction as a needle in the frame, turned by dragging (live while held, kept on release) */
function AngleDial({ angle, onAngle }: { angle: number; onAngle: (deg: number, live: boolean) => void }) {
  const [held, setHeld] = useState(false);
  const turn = (e: PointerEvent, live: boolean) => {
    const r = (e.currentTarget as SVGElement).getBoundingClientRect();
    onAngle(angleOfDrag(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2)), live);
  };
  const a = (angle * Math.PI) / 180, x = 24 + Math.cos(a) * 17, y = 18 + Math.sin(a) * 13;
  return (
    <svg class={`angle-dial${held ? ' held' : ''}`} viewBox="0 0 48 36" role="slider" aria-label={t('inspector.fieldDirection')} aria-valuenow={angle} aria-valuemin={0} aria-valuemax={359} tabIndex={0}
      onPointerDown={(e) => { (e.currentTarget as SVGElement).setPointerCapture(e.pointerId); setHeld(true); turn(e, true); }}
      onPointerMove={(e) => { if (held) turn(e, true); }}
      onPointerUp={(e) => { setHeld(false); turn(e, false); }}
      onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); onAngle((angle + (e.key === 'ArrowRight' ? 15 : 345)) % 360, false); } }}>
      <rect x="2" y="2" width="44" height="32" rx="3" />
      <line x1="24" y1="18" x2={x} y2={y} />
      <circle cx={x} cy={y} r="2.6" />
    </svg>
  );
}
