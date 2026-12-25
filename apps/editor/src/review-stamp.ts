// The burn-in of a film sent for review (plan D18): a band along the bottom
// of the picture with the project's name on its left and the time on its
// right, so a reviewer can say "at 00:12:05" and name the film. Drawn for
// each frame's time and laid over it by the renderer (Renderer.stamp), above
// the watermark when there is one.

import { timecode } from './model.ts';

/** what the band carries: the project's name, the time (MM:SS:FF at the film's rate) */
export interface ReviewBurn { name?: string; timecode?: boolean }

/** the band's box in a frame of w × h: 6 % of the shorter side high, along the bottom */
export function reviewBand(w: number, h: number) {
  const u = Math.min(w, h), height = Math.max(14, Math.round(u * 0.06));
  return { x: 0, y: h - height, w, h: height, pad: Math.round(height * 0.4), font: Math.round(height * 0.55) };
}

/**
 * The stamp of a film for review, by time: a transparent picture of w × h
 * holding the band, and under it what the export already stamps (the
 * watermark). Null when the band carries nothing.
 */
export function reviewStamp(w: number, h: number, burn: ReviewBurn, fps: number, under?: ((t: number) => CanvasImageSource) | null): ((t: number) => HTMLCanvasElement) | null {
  if (!burn.name && !burn.timecode) return null;
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d')!;
  const b = reviewBand(w, h);
  return (t) => {
    g.clearRect(0, 0, w, h);
    if (under) g.drawImage(under(t), 0, 0, w, h);
    g.fillStyle = 'rgba(0, 0, 0, 0.6)';
    g.fillRect(b.x, b.y, b.w, b.h);
    g.fillStyle = '#fff';
    g.textBaseline = 'middle';
    const y = b.y + b.h / 2;
    let right = w - b.pad;
    if (burn.timecode) {
      g.font = `600 ${b.font}px ui-monospace, monospace`;
      g.textAlign = 'right';
      const tc = timecode(t, fps);
      g.fillText(tc, right, y);
      right -= g.measureText(tc).width + b.pad;
    }
    if (burn.name) {
      g.font = `500 ${b.font}px sans-serif`;
      g.textAlign = 'left';
      g.fillText(burn.name, b.pad, y, Math.max(0, right - 2 * b.pad));
    }
    return c;
  };
}
