// What the picture shows to measure and inspect (plan K19): the pointer's place in the composition, and the loupe that
// follows the pointer while a colour is picked (the pipette tool, or a colour field's own pipette).

import { signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import type { Vec2 } from '@tramme/core';
import { num } from '../i18n/index.ts';
import { pixelAt } from '../dropper.ts';

/** the pointer over the picture: its place in the composition and on the page; null when it is elsewhere */
export const pointerAt = signal<{ comp: Vec2; client: Vec2 } | null>(null);

/** the pointer's place in the composition, in a corner of the view */
export function PointerCoords() {
  const p = pointerAt.value;
  if (!p) return null;
  return <div class="pointer-coords" aria-live="off">X {num(Math.round(p.comp[0]), 0)} · Y {num(Math.round(p.comp[1]), 0)}</div>;
}

/** how many pixels of the picture the loupe shows across, and how big it is on the page */
const SPAN = 15, SIZE = 120;

/** the loupe: the pixels around the pointer, enlarged, with the one under it framed and its colour */
export function Loupe({ canvas, render }: { canvas: () => HTMLCanvasElement | null; render: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null), hex = useRef<HTMLSpanElement>(null);
  const p = pointerAt.value;
  useEffect(() => {
    const src = canvas(), out = ref.current;
    if (!p || !src || !out) return;
    const raf = requestAnimationFrame(() => {
      // drawn once more and read at once: the WebGL canvas keeps nothing between tasks
      try { render(); } catch { /* the last picture, then */ }
      const r = src.getBoundingClientRect();
      if (!r.width) return;
      const k = src.width / r.width, cx = (p.client[0] - r.left) * k, cy = (p.client[1] - r.top) * k;
      const g = out.getContext('2d')!;
      g.imageSmoothingEnabled = false;
      g.clearRect(0, 0, SIZE, SIZE);
      g.drawImage(src, Math.floor(cx) - (SPAN >> 1), Math.floor(cy) - (SPAN >> 1), SPAN, SPAN, 0, 0, SIZE, SIZE);
      const cell = SIZE / SPAN;
      g.strokeStyle = '#fff';
      g.lineWidth = 1.5;
      g.strokeRect((SPAN >> 1) * cell, (SPAN >> 1) * cell, cell, cell);
      if (hex.current) hex.current.textContent = pixelAt(src, p.client[0], p.client[1]) ?? '';
    });
    return () => cancelAnimationFrame(raf);
  }, [p?.client[0], p?.client[1]]);
  if (!p) return null;
  return (
    <div class="loupe" style={{ left: p.client[0] + 18, top: p.client[1] + 18 }}>
      <canvas ref={ref} width={SIZE} height={SIZE} />
      <span ref={hex} class="loupe-hex" />
    </div>
  );
}
