// Pixels known in advance (plan E3): for the basics, the value each pixel must have is written here,
// worked out by hand, not kept as a picture. Opacity, the seven blend modes over three grounds,
// masks (modes, feather, on a layer, a group and a turned layer), the camera, nested groups, a
// mirror, a hidden layer, cuts on exact frames, an adjustment layer, a gradient and a transform
// around its anchor; drawn on the processor and on the graphics card. Contributors without Chrome
// skip these.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const W = 160, H = 90;
type RGB = [number, number, number];
type Layers = Record<string, Record<string, unknown>>;

/** a document of these layers (bottom to top), on a ground, sampled at time t */
function scene(layers: Layers, opts: { ground?: string; camera?: unknown; fps?: number; duration?: number; order?: string[] } = {}) {
  return {
    schema: 'tramme/1', meta: { title: 'known' }, tokens: {}, assets: {}, root: 'main',
    compositions: { main: { name: 'main', width: W, height: H, fps: opts.fps ?? 30, duration: opts.duration ?? 1, background: opts.ground ?? '#000000', motionBlur: { samples: 1, shutter: 0 },
      ...(opts.camera ? { camera: opts.camera } : {}), layers, order: opts.order ?? Object.keys(layers).filter((id) => !Object.values(layers).some((l) => (l.children as string[] | undefined)?.includes(id))) } },
  };
}
const rect = (x: number, y: number, w: number, h: number, fill: string, extra: Record<string, unknown> = {}) => ({ type: 'shape.rect', ...extra, transform: { position: [x, y], ...(extra.transform as object) }, props: { size: [w, h], fill, ...(extra.props as object) } });
const square = (size: number) => ({ v: [[-size, -size], [size, -size], [size, size], [-size, size]], closed: true });

const hex = (c: string): RGB => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
/** the seven blend modes, by hand (backdrop b, source s, 0 to 255, in sRGB as the canvas blends) */
const BLEND: Record<string, (b: number, s: number) => number> = {
  normal: (_b, s) => s,
  multiply: (b, s) => (b * s) / 255,
  screen: (b, s) => 255 - ((255 - b) * (255 - s)) / 255,
  overlay: (b, s) => (b < 128 ? (2 * b * s) / 255 : 255 - (2 * (255 - b) * (255 - s)) / 255),
  darken: (b, s) => Math.min(b, s),
  lighten: (b, s) => Math.max(b, s),
  add: (b, s) => Math.min(255, b + s),
};

interface Probe { at: [number, number]; rgb: RGB; tol?: number; t?: number; why: string }
interface Case { name: string; doc: unknown; probes: Probe[] }

const FG = '#C08020';
const cases: Case[] = [
  { name: 'opacity', doc: scene({ a: rect(80, 45, 60, 60, '#FFFFFF', { transform: { opacity: 0.5 } }) }), probes: [
    { at: [80, 45], rgb: [128, 128, 128], why: 'white at half opacity over black' },
    { at: [5, 5], rgb: [0, 0, 0], why: 'the ground outside it' },
  ] },
  ...['#406080', '#FFFFFF', '#202020'].flatMap((ground) => Object.entries(BLEND).map(([mode, f]): Case => ({
    name: `blend ${mode} over ${ground}`, doc: scene({ a: rect(80, 45, 60, 60, FG, { blend: mode }) }, { ground }),
    probes: [{ at: [80, 45], rgb: hex(ground).map((b, i) => Math.round(f(b, hex(FG)[i]))) as RGB, tol: 2, why: `${mode} of ${FG} over ${ground}` }],
  }))),
  { name: 'mask add, subtract, intersect', doc: scene({
    add: rect(30, 45, 50, 50, '#FFFFFF', { masks: [{ id: 'm', props: { path: square(10) } }] }),
    sub: rect(80, 45, 50, 50, '#FFFFFF', { masks: [{ id: 'm', props: { path: square(10), mode: 'subtract' } }] }),
    int: rect(130, 45, 50, 50, '#FFFFFF', { masks: [{ id: 'a', props: { path: { v: [[-20, -20], [5, -20], [5, 20], [-20, 20]], closed: true } } }, { id: 'b', props: { path: { v: [[-5, -20], [20, -20], [20, 20], [-5, 20]], closed: true }, mode: 'intersect' } }] }),
  }), probes: [
    { at: [30, 45], rgb: [255, 255, 255], why: 'add: shown inside' }, { at: [30 + 18, 45], rgb: [0, 0, 0], why: 'add: hidden outside' },
    { at: [80, 45], rgb: [0, 0, 0], why: 'subtract: hidden inside' }, { at: [80 + 18, 45], rgb: [255, 255, 255], why: 'subtract: shown outside' },
    { at: [130, 45], rgb: [255, 255, 255], why: 'intersect: shown where both meet' }, { at: [130 - 12, 45], rgb: [0, 0, 0], why: 'intersect: hidden in the first alone' }, { at: [130 + 12, 45], rgb: [0, 0, 0], why: 'intersect: hidden in the second alone' },
  ] },
  { name: 'mask inverted, at half opacity, feathered', doc: scene({
    inv: rect(40, 45, 60, 60, '#FFFFFF', { masks: [{ id: 'm', props: { path: square(10), invert: true } }] }),
    half: rect(120, 45, 60, 60, '#FFFFFF', { masks: [{ id: 'm', props: { path: square(30), opacity: 0.5 } }] }),
  }), probes: [
    { at: [40, 45], rgb: [0, 0, 0], why: 'inverted: hidden inside' }, { at: [40 + 20, 45], rgb: [255, 255, 255], why: 'inverted: shown outside' },
    { at: [120, 45], rgb: [128, 128, 128], tol: 3, why: 'a mask at half opacity' },
  ] },
  { name: 'mask feather', doc: scene({ a: rect(80, 45, 160, 90, '#FFFFFF', { masks: [{ id: 'm', props: { path: { v: [[0, -60], [100, -60], [100, 60], [0, 60]], closed: true }, feather: 20 } }] }) }), probes: [
    { at: [80, 45], rgb: [128, 128, 128], tol: 12, why: 'on the feathered edge: half way' },
    { at: [80 + 30, 45], rgb: [255, 255, 255], tol: 3, why: 'well inside the feather' }, { at: [80 - 30, 45], rgb: [0, 0, 0], tol: 3, why: 'well outside the feather' },
  ] },
  { name: 'mask on a group', doc: scene({
    g: { type: 'group', transform: { position: [80, 45] }, children: ['a', 'b'], masks: [{ id: 'm', props: { path: square(15) } }] },
    a: rect(-20, 0, 40, 60, '#FF0000'), b: rect(20, 0, 40, 60, '#0000FF'),
  }), probes: [
    { at: [80 - 10, 45], rgb: [255, 0, 0], why: 'the group\'s first child inside its mask' }, { at: [80 + 10, 45], rgb: [0, 0, 255], why: 'its second child inside' },
    { at: [80 - 30, 45], rgb: [0, 0, 0], why: 'its children outside the mask' }, { at: [80 + 30, 45], rgb: [0, 0, 0], why: 'its children outside the mask' },
  ] },
  { name: 'mask on a turned layer', doc: scene({ a: rect(80, 45, 80, 80, '#FFFFFF', { transform: { rotation: 45 }, masks: [{ id: 'm', props: { path: { v: [[0, -40], [40, -40], [40, 40], [0, 40]], closed: true } } }] }) }), probes: [
    // the mask keeps the layer's right half, turned with it by 45°: towards the lower right
    { at: [80 + 12, 45 + 12], rgb: [255, 255, 255], why: 'the kept half, turned with the layer' },
    { at: [80 - 12, 45 - 12], rgb: [0, 0, 0], why: 'the masked half, turned with the layer' },
  ] },
  { name: 'camera zoom and pan', doc: scene({ a: rect(80, 45, 20, 20, '#FFFFFF') }, { camera: { zoom: 2, pan: [10, 0] } }), probes: [
    // zoom 2 around the centre, the camera 10 px to the right: the square of 20 px is 40 px wide, its centre 20 px to the left
    { at: [60, 45], rgb: [255, 255, 255], why: 'the square\'s centre, moved by the pan, doubled' },
    { at: [60 - 18, 45], rgb: [255, 255, 255], why: 'inside the doubled square' }, { at: [60 - 23, 45], rgb: [0, 0, 0], why: 'past the doubled square' },
    { at: [80 + 3, 45], rgb: [0, 0, 0], why: 'where the square would be without the camera, past its doubled edge' },
  ] },
  { name: 'nested groups', doc: scene({
    g1: { type: 'group', transform: { position: [40, 20] }, children: ['g2'] },
    g2: { type: 'group', transform: { position: [30, 10], scale: [2, 2] }, children: ['a'] },
    a: rect(5, 5, 10, 10, '#00FF00'),
  }), probes: [
    // the square: at (5,5) of g2, doubled: (10,10) from g2, which is at (30,10) of g1, at (40,20): (80,40); 20 px wide
    { at: [80, 40], rgb: [0, 255, 0], why: 'the centre through both groups' }, { at: [80 + 8, 40 + 8], rgb: [0, 255, 0], why: 'inside, the size doubled' },
    { at: [80 + 12, 40], rgb: [0, 0, 0], why: 'past the doubled edge' },
  ] },
  { name: 'mirror', doc: scene({ g: { type: 'group', transform: { position: [80, 45], scale: [-1, 1] }, children: ['a'] }, a: rect(-20, 0, 20, 20, '#FF00FF') }), probes: [
    { at: [80 + 20, 45], rgb: [255, 0, 255], why: 'a square on the left, mirrored to the right' }, { at: [80 - 20, 45], rgb: [0, 0, 0], why: 'nothing left where it was' },
  ] },
  { name: 'hidden layer', doc: scene({ a: rect(80, 45, 60, 60, '#FFFFFF', { visible: false }) }), probes: [{ at: [80, 45], rgb: [0, 0, 0], why: 'a hidden layer is not drawn' }] },
  { name: 'cuts on exact frames', doc: scene({ a: rect(80, 45, 60, 60, '#FFFFFF', { in: 0.5, out: 0.8 }) }, { fps: 10, duration: 1 }), probes: [
    { at: [80, 45], rgb: [0, 0, 0], t: 0.4, why: 'the frame before its in' }, { at: [80, 45], rgb: [255, 255, 255], t: 0.5, why: 'the frame of its in' },
    { at: [80, 45], rgb: [255, 255, 255], t: 0.7, why: 'the last frame before its out' }, { at: [80, 45], rgb: [0, 0, 0], t: 0.8, why: 'the frame of its out (out is exclusive)' },
  ] },
  { name: 'last frame', doc: scene({ a: rect(80, 45, 60, 60, '#FFFFFF') }, { fps: 10, duration: 1 }), probes: [{ at: [80, 45], rgb: [255, 255, 255], t: 0.9, why: 'the composition\'s last frame keeps its layers' }] },
  { name: 'adjustment layer', doc: scene({
    a: rect(40, 45, 60, 60, '#808080'), adj: { type: 'adjust', effects: [{ id: 'e', type: 'fx.color', props: { brightness: 0.5 } }] }, b: rect(120, 45, 60, 60, '#808080'),
  }, { order: ['a', 'adj', 'b'] }), probes: [
    { at: [40, 45], rgb: [64, 64, 64], tol: 2, why: 'under the adjustment: brightness halved' }, { at: [120, 45], rgb: [128, 128, 128], why: 'over the adjustment: untouched' },
  ] },
  { name: 'linear gradient', doc: scene({ g: rect(80, 45, 160, 90, '', { props: { fill: { type: 'linear', from: [-80, 0], to: [80, 0], stops: [[0, '#000000'], [1, '#FFFFFF']] } } }) }), probes: [
    { at: [2, 45], rgb: [3, 3, 3], tol: 4, why: 'black at the start' }, { at: [80, 45], rgb: [128, 128, 128], tol: 4, why: 'half way in sRGB' }, { at: [157, 45], rgb: [252, 252, 252], tol: 4, why: 'white at the end' },
  ] },
  { name: 'transform around the anchor', doc: scene({ a: { type: 'shape.rect', transform: { position: [80, 45], anchor: [-20, -10], rotation: 90 }, props: { size: [40, 20], fill: '#FFFFFF' } } }), probes: [
    // the rectangle's top left corner at (80,45); turned 90° clockwise about it: the rectangle hangs down and to the left
    { at: [80 - 10, 45 + 20], rgb: [255, 255, 255], why: 'inside the turned rectangle' },
    { at: [80 + 10, 45 + 5], rgb: [0, 0, 0], why: 'where it would be unturned' },
    { at: [80 - 10, 45 - 5], rgb: [0, 0, 0], why: 'above the anchor, nothing' },
  ] },
];

describe.skipIf(!CHROME)('pixels known in advance', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });

  for (const raster of ['cpu', 'gpu'] as const) for (const c of cases) {
    it(`${c.name} (${raster})`, async () => {
      await page.call('open', c.doc, { raster });
      for (const p of c.probes) {
        const r = await page.call('still', p.t ?? 0.5);
        expect(r.errors).toEqual([]);
        const px = await page.pixels(r.url, W, H), [x, y] = p.at;
        const got = [...px.subarray((y * W + x) * 3, (y * W + x) * 3 + 3)];
        got.forEach((v, i) => expect(Math.abs(v - p.rgb[i]), `${p.why}: ${got} at ${x},${y}, ${p.rgb} expected`).toBeLessThanOrEqual(p.tol ?? 1));
      }
    }, 60_000);
  }
});
