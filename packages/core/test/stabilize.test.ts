import { describe, expect, it } from 'vitest';
import { correctionAt, corrections, coverZoom, frameMotion, regionToPicture, visibleRegion, type GrayFrame, type Stabilization } from '../src/index.ts';

/** a textured picture (smooth noise), seen through a frame of w × h moved by (dx, dy) and turned by a about its centre */
function view(w: number, h: number, dx: number, dy: number, a = 0): GrayFrame {
  const data = new Float32Array(w * h), cx = w / 2, cy = h / 2, c = Math.cos(a), s = Math.sin(a);
  const tex = (x: number, y: number) => 0.5 + 0.25 * Math.sin(x * 0.31 + Math.sin(y * 0.17) * 3) * Math.cos(y * 0.23 + Math.sin(x * 0.13) * 2) + 0.1 * Math.sin(x * 0.9 + y * 0.7);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // the point of the scene shown here: undo the frame's move
      const ux = x - cx - dx, uy = y - cy - dy;
      data[y * w + x] = tex(c * ux + s * uy + cx, -s * ux + c * uy + cy);
    }
  }
  return { width: w, height: h, data };
}

describe('stabilisation', () => {
  it('reads how the picture moved between two frames', () => {
    const m = frameMotion(view(160, 90, 0, 0), view(160, 90, 3, -2));
    expect(m.dx).toBeCloseTo(3, 0);
    expect(m.dy).toBeCloseTo(-2, 0);
    expect(m.a).toBeCloseTo(0, 2);
    expect(m.s).toBeCloseTo(1, 2);
  });

  it('follows the scene, not a subject crossing it: the moving part set aside even when it is large', () => {
    // the camera moves by (3, -2); a subject over the left 40 % of the frame (legs walking past) moves by (-7, 0)
    const w = 240, h = 135, before = view(w, h, 0, 0), after = view(w, h, 3, -2), walker = view(w, h, -7, 0);
    const subject = (frame: GrayFrame, mover: GrayFrame) => {
      const data = Float32Array.from(frame.data);
      for (let y = 0; y < h; y++) for (let x = 0; x < w * 0.4; x++) data[y * w + x] = 0.3 + 0.6 * mover.data[y * w + x];
      return { ...frame, data };
    };
    const m = frameMotion(subject(before, view(w, h, 0, 0)), subject(after, walker));
    expect(m.dx).toBeCloseTo(3, 0);
    expect(m.dy).toBeCloseTo(-2, 0);
  });

  it('reads where a layer shows its file: all of it, or the part a cover crop keeps', () => {
    expect(visibleRegion('contain', [1920, 1080], 960, 360)).toEqual({ x: 0, y: 0, w: 960, h: 360 });
    // the left half of a 960 × 360 file in a frame of its half's proportions, the focus on the left
    const r = visibleRegion('cover', [1280, 960], 960, 360, [0, 0.5]);
    expect(r.x).toBeCloseTo(0, 6);
    expect(r.y).toBeCloseTo(0, 6);
    expect(r.w).toBeCloseTo(480, 6);
    expect(r.h).toBeCloseTo(360, 6);
  });

  it('carries a correction read on a region to the whole picture: the same move of every point', () => {
    const fileW = 960, fileH = 360, region = { x: 0, y: 0, w: 480, h: 360 };
    const c = { x: 0.01, y: -0.02, a: 0.03, s: 1.01 };
    const p = regionToPicture(c, region, fileW, fileH);
    // a point of the file moved by each form: about the region's centre, then about the picture's
    const move = (k: { x: number; y: number; a: number; s: number }, cx: number, cy: number, w: number, h: number, [x, y]: number[]) => {
      const cos = k.s * Math.cos(k.a), sin = k.s * Math.sin(k.a);
      return [cos * (x - cx) - sin * (y - cy) + cx + k.x * w, sin * (x - cx) + cos * (y - cy) + cy + k.y * h];
    };
    for (const pt of [[100, 50], [400, 300], [800, 10]]) {
      const a = move(c, 240, 180, 480, 360, pt), b = move(p, 480, 180, fileW, fileH, pt);
      expect(b[0]).toBeCloseTo(a[0], 6);
      expect(b[1]).toBeCloseTo(a[1], 6);
    }
  });

  it('reads a small turn', () => {
    const m = frameMotion(view(200, 120, 0, 0), view(200, 120, 0, 0, 0.02));
    expect(m.a).toBeCloseTo(0.02, 2);
  });

  it('locks a shot where it starts, and starts again at a cut', () => {
    const moves = [{ dx: 2, dy: 0, a: 0, s: 1 }, { dx: 2, dy: 1, a: 0, s: 1 }, { dx: 5, dy: 0, a: 0, s: 1 }];
    const c = corrections(moves, 100, 50, null, [false, false, false, true]);
    expect(c.map((x) => [+x.x.toFixed(3), +x.y.toFixed(3)])).toEqual([[0, 0], [-0.02, 0], [-0.04, -0.02], [0, 0]]);
  });

  it('smooths a shake and keeps a steady pan', () => {
    // a pan of 2 px a frame with a shake of ±3 px on top
    const moves = Array.from({ length: 40 }, (_, i) => ({ dx: 2 + (i % 2 ? 6 : -6), dy: 0, a: 0, s: 1 }));
    const c = corrections(moves, 100, 100, 4);
    const middle = c.slice(10, 30).map((x) => Math.abs(x.x * 100));
    // the shake taken out (about 3 px each way), the pan left in (no drift)
    expect(Math.max(...middle)).toBeLessThan(4);
    expect(Math.max(...middle)).toBeGreaterThan(2);
  });

  it('zooms just enough to keep the edges out, for the whole clip', () => {
    expect(coverZoom([{ x: 0, y: 0, a: 0, s: 1 }], 100, 100)).toBe(1);
    // moved 5 % to the right: 10 % of zoom covers it
    expect(coverZoom([{ x: 0.05, y: 0, a: 0, s: 1 }, { x: -0.02, y: 0, a: 0, s: 1 }], 100, 100)).toBeCloseTo(1.111, 2);
    expect(coverZoom([{ x: 0.4, y: 0, a: 0, s: 1 }], 100, 100)).toBe(1.5);
  });

  it('reads the correction between two looks', () => {
    const s: Stabilization = { version: 1, kind: 'stabilize', width: 100, height: 100, zoom: 1.1, frames: [{ t: 0, x: 0, y: 0, a: 0, s: 1 }, { t: 1, x: 0.1, y: -0.1, a: 0.02, s: 1 }] };
    expect(correctionAt(s, 0.5)).toEqual({ x: 0.05, y: -0.05, a: 0.01, s: 1 });
    expect(correctionAt(s, 5)).toEqual({ x: 0, y: 0, a: 0, s: 1 });
  });
});
