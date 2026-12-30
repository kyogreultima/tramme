// An image into shapes (plan J13): a logo or a drawing traced by its colours, each colour one path layer with its
// holes, the layers stacked from the largest colour up, the group laid over the picture it comes from so the two can
// be compared before the change is taken. A tracer of our own: the colours reduced (gifenc's quantizer, already used
// for GIFs), each colour's pixels followed along their edges, the outlines simplified and smoothed with the path
// tools of the engine, corners kept sharp. No Potrace (GPL).

import { quantize, applyPalette } from 'gifenc';
import { applyOps, frameImage, simplifyPath, ToolError, type ImageFit, type Op, type PathValue, type ToolType, type Vec2 } from '@tramme/core';
import { loadImage } from './perception.ts';
import { insertOps } from './model.ts';
import { adder } from './templates.ts';
import { r } from './recipes.ts';

export interface TracedColour {
  /** #RRGGBB */
  color: string;
  /** its outlines, in the picture's pixels: the first, the others under `contours` (holes turn the other way) */
  path: PathValue;
  /** the share of the picture it covers */
  share: number;
}

export interface TraceOptions {
  /** how many colours, 2 to 16 */
  colours: number;
  /** 0 to 1: how closely the outlines follow the pixels (and how small a speck is kept) */
  detail: number;
}

const hex = (c: number[]) => `#${c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase()}`;

/** each pixel's colour, by its index in the palette; -1 where the picture is see-through */
function colourIndex(rgba: Uint8ClampedArray, k: number): { index: Int16Array; palette: number[][] } {
  const palette = quantize(rgba, k, { format: 'rgb565' }).slice(0, k);
  const raw = applyPalette(rgba, palette, 'rgb565');
  const index = new Int16Array(raw.length);
  // each colour as the one most of its pixels have exactly (a flat logo keeps its own colours, not their average with the smoothed edges)
  const seen = palette.map(() => new Map<number, number>());
  for (let p = 0; p < raw.length; p++) {
    index[p] = rgba[p * 4 + 3] < 128 ? -1 : raw[p];
    if (index[p] >= 0) { const key = (rgba[p * 4] << 16) | (rgba[p * 4 + 1] << 8) | rgba[p * 4 + 2], m = seen[raw[p]]; m.set(key, (m.get(key) ?? 0) + 1); }
  }
  const own = palette.map((c, k) => {
    let best = -1, most = 0;
    for (const [key, n] of seen[k]) if (n > most) { best = key; most = n; }
    return best < 0 ? c : [best >> 16, (best >> 8) & 255, best & 255];
  });
  return { index, palette: own };
}

/** lone pixels taken into what surrounds them, `passes` times: the majority of their 3 × 3 neighbourhood */
function smoothIndex(index: Int16Array, w: number, h: number, passes: number): Int16Array {
  let cur = index;
  for (let pass = 0; pass < passes; pass++) {
    const next = new Int16Array(cur);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const counts = new Map<number, number>();
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const v = cur[(y + dy) * w + x + dx]; counts.set(v, (counts.get(v) ?? 0) + 1); }
      let best = cur[y * w + x], most = counts.get(best) ?? 0;
      for (const [v, n] of counts) if (n > most) { best = v; most = n; }
      if (most >= 5) next[y * w + x] = best;
    }
    cur = next;
  }
  return cur;
}

/**
 * The outlines of a set of pixels, along their edges: the set on the right of each step (y down), so an outline turns
 * clockwise on screen and a hole the other way. Where two pixels touch by a corner only, the outline turns right and
 * keeps them apart. Each outline as the middles of its edges: a staircase becomes slopes.
 */
export function outlines(inside: (x: number, y: number) => boolean, w: number, h: number): Vec2[][] {
  const W = w + 1;
  // the edges leaving each lattice point: 0 right, 1 down, 2 left, 3 up
  const out = new Uint8Array(W * (h + 1));
  const has = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && inside(x, y);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!has(x, y)) continue;
    if (!has(x, y - 1)) out[y * W + x] |= 1; // top: (x, y) → (x + 1, y)
    if (!has(x + 1, y)) out[y * W + x + 1] |= 2; // right: (x + 1, y) → (x + 1, y + 1)
    if (!has(x, y + 1)) out[(y + 1) * W + x + 1] |= 4; // bottom: (x + 1, y + 1) → (x, y + 1)
    if (!has(x - 1, y)) out[(y + 1) * W + x] |= 8; // left: (x, y + 1) → (x, y)
  }
  const step = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const loops: Vec2[][] = [];
  for (let start = 0; start < out.length; start++) {
    while (out[start]) {
      let dir = Math.log2(out[start] & -out[start]);
      let x = start % W, y = Math.floor(start / W);
      const pts: Vec2[] = [];
      for (let guard = 0; guard < out.length * 4; guard++) {
        const at = y * W + x;
        if (!(out[at] & (1 << dir))) break;
        out[at] &= ~(1 << dir);
        const nx = x + step[dir][0], ny = y + step[dir][1];
        pts.push([(x + nx) / 2, (y + ny) / 2]);
        x = nx; y = ny;
        const here = out[y * W + x];
        if (!here) break;
        // the next edge: a right turn first, then straight on, then a left turn
        const right = (dir + 1) % 4, left = (dir + 3) % 4;
        dir = here & (1 << right) ? right : here & (1 << dir) ? dir : left;
      }
      if (pts.length >= 3) loops.push(pts);
    }
  }
  return loops;
}

const area = (pts: Vec2[]) => pts.reduce((s, q, k) => { const n = pts[(k + 1) % pts.length]; return s + q[0] * n[1] - n[0] * q[1]; }, 0) / 2;

/** a smoothed outline whose sharp turns (over about 50°) are corners again, each tangent no longer than 0.4 of its side (no loop where a short side meets long ones) */
function keepCorners(p: PathValue): PathValue {
  const n = p.v.length;
  if (!p.i || !p.o || n < 3) return p;
  const i = p.i.map((q) => [...q] as Vec2), o = p.o.map((q) => [...q] as Vec2);
  for (let k = 0; k < n; k++) {
    const a = p.v[(k - 1 + n) % n], b = p.v[k], c = p.v[(k + 1) % n];
    const u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]];
    const cos = (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(u[0], u[1]) * Math.hypot(v[0], v[1]) || 1);
    if (cos < 0.64) { i[k] = [0, 0]; o[k] = [0, 0]; continue; }
    const clamp = (t: Vec2, side: number): Vec2 => { const l = Math.hypot(t[0], t[1]), most = 0.4 * side; return l > most && l > 0 ? [(t[0] * most) / l, (t[1] * most) / l] : t; };
    i[k] = clamp(i[k], Math.hypot(u[0], u[1]));
    o[k] = clamp(o[k], Math.hypot(v[0], v[1]));
  }
  return { ...p, i, o };
}

/** a picture's pixels (w × h, RGBA) traced into one path per colour, the largest colour first */
export function traceColours(rgba: Uint8ClampedArray, w: number, h: number, o: TraceOptions): TracedColour[] {
  const k = Math.max(2, Math.min(16, Math.round(o.colours))), detail = Math.max(0, Math.min(1, o.detail));
  const { index: raw, palette } = colourIndex(rgba, k);
  // one pass at least: the smoothed edges' lone pixels go to a side, so an outline does not notch
  const index = smoothIndex(raw, w, h, detail > 0.4 ? 1 : 2);
  const counts = new Map<number, number>();
  for (const v of index) if (v >= 0) counts.set(v, (counts.get(v) ?? 0) + 1);
  const order = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const rankOf = new Map(order.map(([c], k) => [c, k]));
  const total = w * h, minArea = 2 + (1 - detail) * 0.002 * total, tolerance = 0.6 + (1 - detail) * 1.6;
  const out: TracedColour[] = [];
  order.forEach(([c, n], rank) => {
    // a colour grows by a pixel under the colours drawn over it (never over those under it), so no seam shows between two colours
    const mine = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && index[y * w + x] === c;
    const grown = (x: number, y: number) => {
      if (mine(x, y)) return true;
      const other = index[y * w + x];
      if (other < 0 || rankOf.get(other)! < rank) return false;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (mine(x + dx, y + dy)) return true;
      return false;
    };
    const loops = outlines(grown, w, h).filter((pts) => Math.abs(area(pts)) >= minArea);
    if (!loops.length) return;
    // outer outlines (clockwise) before holes, the largest first
    loops.sort((a, b) => area(b) - area(a));
    const paths = loops.map((pts) => keepCorners(simplifyPath({ v: pts, closed: true }, tolerance)));
    const round = (p: PathValue): PathValue => ({ v: p.v.map((q) => [r(q[0]), r(q[1])] as Vec2), ...(p.i ? { i: p.i.map((q) => [r(q[0]), r(q[1])] as Vec2) } : {}), ...(p.o ? { o: p.o.map((q) => [r(q[0]), r(q[1])] as Vec2) } : {}), closed: true });
    const [first, ...rest] = paths.map(round);
    out.push({ color: hex(palette[c]), path: rest.length ? { ...first, contours: rest } : first, share: n / total });
  });
  return out;
}

/** a path moved from the picture's pixels into a layer's space: scaled by s, moved by (x, y) */
const placed = (p: PathValue, x: number, y: number, sx: number, sy: number): PathValue => ({
  v: p.v.map((q) => [r(x + q[0] * sx), r(y + q[1] * sy)] as Vec2),
  ...(p.i ? { i: p.i.map((q) => [r(q[0] * sx), r(q[1] * sy)] as Vec2) } : {}),
  ...(p.o ? { o: p.o.map((q) => [r(q[0] * sx), r(q[1] * sy)] as Vec2) } : {}),
  closed: p.closed,
  ...(p.contours ? { contours: p.contours.map((c) => placed(c, x, y, sx, sy)) } : {}),
});

const vectorize: ToolType<{ layer?: string; asset?: string; colours?: number; detail?: number; name?: string }> = {
  name: 'vectorize', title: 'Image to shapes',
  description: 'traces a logo or a drawing (an image) into vector shapes by its colours: one path layer per colour, with its holes, laid over the picture so the two can be compared',
  input: {
    type: 'object',
    properties: {
      layer: { type: 'string', format: 'layer', title: 'Image layer', description: 'the image layer to trace (the selected one by default); the shapes go over it, in its place' },
      asset: { type: 'string', format: 'asset', assetType: 'image', title: 'Image', description: 'an image of the project, when no layer is given: the shapes go in the middle of the frame' },
      colours: { type: 'number', minimum: 2, maximum: 16, title: 'Colours', description: '6 by default: the number of colours the picture is reduced to, each its own layer' },
      detail: { type: 'number', minimum: 0, maximum: 1, title: 'Detail', description: '0.5 by default: higher follows the pixels more closely and keeps smaller specks, lower gives smoother, simpler outlines' },
      name: { type: 'string', title: 'Name' },
    },
  },
  ai: {
    when: 'a logo, an icon, a flat drawing or a scan of one given as a picture that has to move or be recoloured: its colours become path layers that can be animated, recoloured and edited vertex by vertex',
    avoid: 'a photograph: hundreds of colours make blotches; an SVG of the logo, when there is one: svg-paths reads it exactly',
    example: { colours: 4, detail: 0.6 },
  },
  run(a, ctx) {
    const c = ctx.doc.compositions[ctx.compId];
    const layerId = a.layer ?? (a.asset ? undefined : ctx.selection.find((id) => c.layers[id]?.type === 'image'));
    const layer = layerId ? c.layers[layerId] : undefined;
    if (layerId && layer?.type !== 'image') throw new Error(`${layerId}: an image layer is expected`);
    const asset = layer ? String(layer.props?.image ?? '') : a.asset ?? Object.entries(ctx.doc.assets).find(([, x]) => x.type === 'image')?.[0];
    if (!asset || ctx.doc.assets[asset]?.type !== 'image') throw new ToolError('needs-image', 'no image to trace: select an image layer or give an image of the project');
    return (async () => {
      const img = await loadImage(ctx.assetUrl(asset));
      // traced at most 640 px across (360 for little detail): enough for a logo, quick enough
      const detail = a.detail ?? 0.5, side = 360 + Math.round(detail * 280);
      const k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
      const cv = new OffscreenCanvas(w, h), g = cv.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(img, 0, 0, w, h);
      const traced = traceColours(g.getImageData(0, 0, w, h).data, w, h, { colours: a.colours ?? 6, detail });
      if (!traced.length) throw new Error('nothing to trace: the picture is empty or see-through');
      // where the picture shows: framed in the layer as the image layer frames it, else fitted in the middle of the frame
      const iw = img.naturalWidth, ih = img.naturalHeight;
      let frame: { x: number; y: number; sx: number; sy: number }, transform: Record<string, unknown>;
      if (layer) {
        const size = (layer.props?.size as Vec2 | undefined) ?? [400, 400];
        frame = frameImage(iw, ih, { x: -size[0] / 2, y: -size[1] / 2, w: size[0], h: size[1] }, ((layer.props?.fit as ImageFit | undefined) ?? 'cover'), (layer.props?.focus as Vec2 | undefined) ?? [0.5, 0.5]);
        transform = { ...(layer.transform ?? {}) };
      } else {
        const s = Math.min((c.width * 0.8) / iw, (c.height * 0.8) / ih);
        frame = { x: -iw * s / 2, y: -ih * s / 2, sx: s, sy: s };
        transform = { position: [r(c.width / 2), r(c.height / 2)] };
      }
      const name = a.name ?? `${ctx.doc.assets[asset].name ?? asset} (shapes)`;
      const { add, done } = adder(ctx.doc, ctx.compId);
      const ids = traced.map((t, i) => add(`trace-${i + 1}`, { type: 'shape.path', name: t.color, props: { path: placed(t.path, frame.x, frame.y, frame.sx / k, frame.sy / k), fill: t.color, stroke: null } }, false));
      const children = done().filter((op) => !op.path.endsWith('/order')) as Op[];
      const d1 = applyOps(ctx.doc, children).doc;
      // the group in the image's place, over it (inside its group when it has one)
      const { id, ops } = insertOps(d1, ctx.compId, layerId ? [layerId] : [], ctx.registry, { type: 'group', name, transform, children: ids } as never, 'traced');
      return {
        ops: [...children, ...ops], label: name,
        text: `"${name}": ${traced.length} colour(s) traced from ${ctx.doc.assets[asset].name ?? asset} (${iw}×${ih} px, at detail ${detail}): ${traced.map((t) => `${t.color} ${Math.round(t.share * 100)} %`).join(', ')}; each a path layer with its holes, in the group "${id}"${layer ? ` over "${layerId}"` : ''}. Hide the picture to see the shapes alone; recolour a layer's fill, or edit its vertices.`,
      };
    })();
  },
};

export const VECTORIZE_TOOLS: ToolType[] = [vectorize];
