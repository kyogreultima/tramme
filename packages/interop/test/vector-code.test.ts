import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { NodeType, TrammeDoc } from '@tramme/core';
import { builtinRegistry } from '@tramme/nodes';
import { animatedSvgProblem, lottiePictureEstimate, parseFont, readSvg, recordDrawing, RecordedPath, textOutline, toAnimatedSvg, toLottie, toSvg } from '../src/index.ts';

const root = path.resolve(import.meta.dirname, '../../..');
let ids = 0;
const opts = { id: (p: string) => `${p}${++ids}` };

describe('the recording 2D context', () => {
  it('writes paths, curves and arcs drawn through transforms as SVG paths', () => {
    const rec = recordDrawing((ctx) => {
      ctx.translate(10, 20);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(10, 0);
      ctx.quadraticCurveTo(20, 0, 20, 10);
      ctx.arc(0, 10, 5, 0, Math.PI);
      ctx.closePath();
      ctx.fillStyle = '#ff0000';
      ctx.fill();
    }, opts);
    expect(rec.lossy.size).toBe(0);
    const svg = rec.svg();
    expect(svg).toContain('transform="matrix(1 0 0 1 10 20)"');
    expect(svg).toContain('fill="#ff0000"');
    // the points written in the space of the fill (the transform kept beside them)
    expect(svg).toMatch(/d="M0 0L10 0C16\.667 0 20 3\.333 20 10L5 10C/);
    // the shape read back: a closed contour through the arc's far end (−5, 10), moved by the transform
    const shapes = readSvg(`<svg width="100" height="100">${svg}</svg>`).shapes;
    expect(shapes).toHaveLength(1);
    expect(shapes[0].path.closed).toBe(true);
    expect(shapes[0].path.v.some(([x, y]) => Math.abs(x - 5) < 1e-6 && Math.abs(y - 30) < 1e-6)).toBe(true);
  });

  it('keeps strokes, dashes, opacity, blending, gradients and clips', () => {
    const rec = recordDrawing((ctx) => {
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, 50, 50); ctx.clip();
      const g = ctx.createLinearGradient(0, 0, 100, 0);
      g.addColorStop(0, 'red'); g.addColorStop(1, 'blue');
      ctx.fillStyle = g;
      ctx.globalAlpha = 0.5;
      ctx.globalCompositeOperation = 'screen';
      ctx.fillRect(0, 0, 100, 100);
      ctx.restore();
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.8)';
      ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.setLineDash([2, 3]);
      ctx.strokeRect(10, 10, 20, 20);
    }, opts);
    expect(rec.lossy.size).toBe(0);
    const svg = rec.svg(), defs = rec.defs.join('');
    expect(defs).toMatch(/<clipPath id="rc\d+"><path d="M0 0L50 0L50 50L0 50Z"\/><\/clipPath>/);
    expect(defs).toMatch(/<linearGradient id="rg\d+" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="100" y2="0"><stop offset="0" stop-color="red"\/><stop offset="1" stop-color="blue"\/>/);
    expect(svg).toMatch(/<g opacity="0\.5" style="mix-blend-mode:screen;" clip-path="url\(#rc\d+\)"><path [^>]*fill="url\(#rg\d+\)"/);
    // after restore: no clip, no opacity on the stroke; the canvas's own mitre limit (10, where SVG's is 4)
    expect(svg).toMatch(/<path d="M10 10L30 10L30 30L10 30Z" fill="none" stroke="rgba\(0, 0, 0, 0\.8\)" stroke-width="4" stroke-linecap="round" stroke-miterlimit="10" stroke-dasharray="2 3"\/>$/);
  });

  it('writes text with its font, alignment and baseline', () => {
    const rec = recordDrawing((ctx) => {
      ctx.font = 'italic 700 32px "Inter", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff';
      ctx.fillText('Bonjour & <merci>', 0, 0);
    }, opts);
    expect(rec.svg()).toBe('<text x="0" y="0" font-family="&quot;Inter&quot;, sans-serif" font-size="32" font-weight="700" font-style="italic" text-anchor="middle" dominant-baseline="central" fill="#fff" xml:space="preserve">Bonjour &amp; &lt;merci&gt;</text>');
    expect([...rec.families]).toEqual(['Inter']);
    expect(parseFont('12pt serif')).toMatchObject({ family: 'serif', size: 16, weight: '400' });
  });

  it('reads the paths a node builds with Path2D while it is recorded', () => {
    const rec = recordDrawing((ctx) => {
      const p = new Path2D('M0 0 L10 0 L10 10 Z');
      const q = new Path2D();
      q.addPath(p, { a: 1, b: 0, c: 0, d: 1, e: 5, f: 5 });
      ctx.fillStyle = 'green';
      ctx.fill(q, 'evenodd');
    }, opts);
    expect(rec.svg()).toBe('<path d="M5 5L15 5L15 15L5 5Z" fill="green" fill-rule="evenodd"/>');
    // and puts the page's own Path2D back after
    expect((globalThis as { Path2D?: unknown }).Path2D).toBeUndefined();
    expect(new RecordedPath('M 1 2 L 3 4').toString()).toBe('M 1 2 L 3 4');
  });

  it('notes what an SVG cannot carry', () => {
    const rec = recordDrawing((ctx) => {
      ctx.fillRect(0, 0, 4, 4);
      ctx.getImageData(0, 0, 4, 4);
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillRect(0, 0, 2, 2);
      ctx.drawImage({ width: 2, height: 2 } as unknown as CanvasImageSource, 0, 0);
    }, opts);
    expect([...rec.lossy].sort()).toEqual(['a picture whose pixels cannot be read', 'reading pixels back (getImageData)', 'the compositing operation destination-out']);
  });

  it('embeds a picture it can read, once, and draws a part of it', () => {
    const img = { width: 2, height: 1 };
    const rec = recordDrawing((ctx) => {
      ctx.drawImage(img as unknown as CanvasImageSource, 0, 0);
      ctx.drawImage(img as unknown as CanvasImageSource, 1, 0, 1, 1, 10, 10, 8, 8);
    }, { ...opts, pixels: () => ({ rgba: new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255]), width: 2, height: 1 }) });
    expect(rec.lossy.size).toBe(0);
    expect(rec.defs.filter((d) => d.startsWith('<image'))).toHaveLength(1);
    expect(rec.defs[0]).toMatch(/^<image id="ri\d+" width="2" height="1" href="data:image\/png;base64,iVBORw0KGgo/);
    expect(rec.svg()).toMatch(/<svg x="10" y="10" width="8" height="8" viewBox="1 0 1 1" preserveAspectRatio="none" overflow="hidden"><use href="#ri\d+"\/><\/svg>/);
  });
});

const doc = (layers: Record<string, unknown>, order: string[], extra: Partial<TrammeDoc> = {}): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 'T' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'Main', width: 200, height: 100, fps: 10, duration: 1, order, layers } },
  ...extra,
} as unknown as TrammeDoc);

describe('layers drawn by code in an SVG', () => {
  const dot: NodeType = {
    type: 'demo.dot', title: 'Dot', category: 'Shapes', props: { r: { type: 'number', default: 10 } },
    render: { canvas2d(ctx, p) { ctx.fillStyle = '#123456'; ctx.beginPath(); ctx.arc(0, 0, p.r, 0, Math.PI * 2); ctx.fill(); } },
  };
  const noisy: NodeType = {
    type: 'demo.noisy', title: 'Noisy', category: 'Shapes', props: {},
    render: { canvas2d(ctx) { ctx.putImageData(ctx.createImageData(2, 2), 0, 0); } },
  };
  const reg = builtinRegistry().clone().use({ nodes: [dot, noisy] }, 'demo');
  const d = doc({ a: { type: 'demo.dot', name: 'Dot', transform: { position: [50, 50] }, props: { r: 20 } }, b: { type: 'demo.noisy', name: 'Noise' } }, ['a', 'b']);

  it('records a canvas drawing as shapes, with no warning', () => {
    const { svg, warnings } = toSvg(d, reg, 0);
    expect(svg).toMatch(/<g id="a" data-name="Dot"><g transform="matrix\(1 0 0 1 50 50\)"><path d="M20 0C20 11\.046 /);
    expect(warnings.filter((w) => w.includes('Dot'))).toEqual([]);
  });

  it('takes the picture the caller draws when the drawing has no vector form', () => {
    const { svg, warnings } = toSvg(d, reg, 0, { code: { picture: (L, _c, _t, area) => (L.id === 'b' ? { rgba: new Uint8Array(4 * 4), width: 2, height: 2, box: { x: area.x, y: area.y, w: 2, h: 2 } } : null) } });
    expect(svg).toMatch(/<g id="b" data-name="Noise"><g transform="matrix\(1 0 0 1 0 0\)"><image href="data:image\/png;base64,[^"]+" x="0" y="0" width="2" height="2"/);
    expect(warnings).toContain('"Noise" (demo.noisy) comes as a picture in the SVG (writing pixels (putImageData))');
  });

  it('keeps what was drawn and says what is missing when no picture can be drawn', () => {
    expect(toSvg(d, reg, 0).warnings).toContain('"Noise" (demo.noisy): drawn without writing pixels (putImageData) in the SVG');
  });

  it('turns text into outlines and leaves the font out on request', () => {
    const font = fs.readFileSync(path.join(root, 'examples/launch-film/assets/fonts/Inter.ttf'));
    const td = doc({ t: { type: 'text', name: 'Title', transform: { position: [100, 50] }, props: { text: 'Hi', font: 'inter', size: 40, weight: 400 } } }, ['t'], { assets: { inter: { type: 'font', src: 'Inter.ttf', family: 'Inter' } } } as Partial<TrammeDoc>);
    const readAsset = (id: string) => (id === 'inter' ? { data: new Uint8Array(font), mime: 'font/ttf', width: 0, height: 0 } : null);
    const outlined = toSvg(td, reg, 0, { readAsset, text: 'outline' });
    expect(outlined.svg).not.toContain('@font-face');
    expect(outlined.svg).not.toContain('<text');
    expect(outlined.svg).toMatch(/<path d="M[^"]{40,}" fill="#/);
    const embedded = toSvg(td, reg, 0, { readAsset });
    expect(embedded.svg).toContain('@font-face{font-family:"Inter"');
    // the outline lays its letters where the text sits: H starts near x = 0, the line ends before 2 ems
    const d = textOutline(new Uint8Array(font), ['Hi'], { size: 40 })!;
    const xs = [...d.matchAll(/[ML](-?\d+(?:\.\d+)?)/g)].map((m) => Number(m[1]));
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs)).toBeLessThan(80);
    expect(textOutline(new Uint8Array([1, 2, 3]), ['x'], { size: 10 })).toBeNull();
  });
});

describe('layers drawn by code in Lottie', () => {
  const spin: NodeType = { type: 'demo.spin', title: 'Spin', category: 'Shapes', props: {}, bounds: () => ({ x: -10, y: -10, w: 20, h: 20 }), render: { canvas2d() {} } };
  const reg = builtinRegistry().clone().use({ nodes: [spin] }, 'demo');
  const d = doc({ s: { type: 'demo.spin', name: 'Spin', transform: { position: [100, 50] } } }, ['s']);

  it('come as one still picture when they do not change', () => {
    const still = { rgba: new Uint8Array(4 * 4).fill(200), width: 2, height: 2, box: { x: -10, y: -10, w: 20, h: 20 } };
    const { lottie, warnings } = toLottie(d, reg, { code: { picture: () => still } });
    const pics = lottie.assets.filter((a: any) => a.p?.startsWith('data:image/png'));
    expect(pics).toHaveLength(1);
    const pre = lottie.assets.find((a: any) => a.id === 'pics_main_s');
    expect(pre.layers).toHaveLength(1);
    expect(pre.layers[0]).toMatchObject({ ty: 2, ip: 0, op: 10, ks: { p: { k: [0, 0, 0] }, s: { k: [1000, 1000, 100] } } });
    expect(lottie.layers[0]).toMatchObject({ ty: 0, refId: 'pics_main_s', w: 20, h: 20 });
    // the precomposition's corner on the box's corner: anchor (0, 0) moved by the box
    expect(lottie.layers[0].ks.a.k).toEqual([10, 10, 0]);
    expect(warnings.find((w) => w.includes('Spin'))).toMatch(/^"Spin" \(demo\.spin\) comes as a still picture in Lottie \(\d+ KB\)$/);
  });

  it('come as a picture per run of frames when they change', () => {
    let calls = 0;
    const { lottie, warnings } = toLottie(d, reg, { code: { picture: (_L, _c, t) => { calls++; return { rgba: new Uint8Array(4).fill(t < 0.5 ? 10 : 250), width: 1, height: 1, box: { x: 0, y: 0, w: 1, h: 1 } }; } } });
    expect(calls).toBe(10);
    const pre = lottie.assets.find((a: any) => a.id === 'pics_main_s');
    expect(pre.layers.map((l: any) => [l.ip, l.op])).toEqual([[0, 5], [5, 10]]);
    expect(warnings.find((w) => w.includes('Spin'))).toMatch(/comes as 2 pictures in Lottie/);
  });

  it('are left out, said so, where nothing can draw them', () => {
    expect(toLottie(d, reg).warnings).toContain('"Spin" (demo.spin) has no Lottie equivalent: left out');
  });

  it('are announced with their weight before the export', () => {
    expect(lottiePictureEstimate(d, reg)).toEqual([{ compId: 'main', id: 's', name: 'Spin', type: 'demo.spin', frames: 10, bytes: Math.round(10 * 400 * 0.05) }]);
  });
});

describe('an animated SVG', () => {
  const reg = builtinRegistry();
  const moving = doc({
    box: { type: 'shape.rect', name: 'Box', props: { size: [20, 20], fill: '#ff0000' }, transform: { position: { $k: [{ t: 0, v: [20, 50] }, { t: 1, v: [180, 50] }] } } },
    late: { type: 'shape.ellipse', name: 'Late', in: 0.5, props: { size: [10, 10], fill: '#00ff00' }, transform: { position: [100, 20] } },
  }, ['box', 'late']);

  it('carries each layer\'s moves as CSS keyframes, its content written once', () => {
    expect(animatedSvgProblem(moving, reg)).toBeNull();
    const { svg } = toAnimatedSvg(moving, reg);
    expect(svg.match(/<rect /g)).toHaveLength(1);
    expect(svg).toMatch(/@keyframes a1\{0%\{transform:matrix\(1,0,0,1,20,50\);opacity:1\}100%\{transform:matrix\(1,0,0,1,180,50\);opacity:1\}\}\.a1\{animation:a1 1s linear infinite\}/);
    // a layer that comes in halfway shows at once, not faded in over a sample
    expect(svg).toMatch(/@keyframes a2\{0%\{transform:matrix\(1,0,0,1,100,20\);opacity:0\}40%\{transform:matrix\(1,0,0,1,100,20\);opacity:0\}49\.999%\{transform:matrix\(1,0,0,1,100,20\);opacity:0\}50%\{transform:matrix\(1,0,0,1,100,20\);opacity:1\}100%\{transform:matrix\(1,0,0,1,100,20\);opacity:1\}\}/);
  });

  it('is refused, with the layer named, for a film whose content changes', () => {
    const growing = doc({ box: { type: 'shape.rect', name: 'Grows', props: { size: { $k: [{ t: 0, v: [10, 10] }, { t: 1, v: [90, 90] }] } } } }, ['box']);
    expect(animatedSvgProblem(growing, reg)).toEqual({ layer: 'Grows', type: 'shape.rect', kind: 'content' });
    expect(() => toAnimatedSvg(growing, reg)).toThrow(/not a simple film: "Grows"/);
  });
});
