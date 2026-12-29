import { describe, expect, it } from 'vitest';
import { pathD } from '@tramme/core';
import { parsePathData, readSvg } from '../src/svg.ts';
import type { PathValue } from '@tramme/core';

describe('the SVG path data parser', () => {
  it('reads a mixed path back exactly', () => {
    const pv: PathValue = { v: [[0, 0], [100, 0], [100, 100]], i: [[0, 0], [0, 10]], o: [[-20, 0], [10, 0]], closed: false };
    expect(parsePathData(pathD(pv))[0]).toEqual(pv);
  });

  it('splits contours at every move', () => {
    const out = parsePathData('M0,0L10,0M20,10L30,10Z M40,40L50,40');
    expect(out).toHaveLength(3);
    expect(out[1].closed).toBe(true);
    expect(out[2].v[0]).toEqual([40, 40]);
  });

  it('handles relative commands, shorthand and verticals', () => {
    const [p] = parsePathData('m10,10 l20,0 h5 v4 c1,1 2,2 3,3 s1,1 2,2 q1,1 2,2 t2,2 z');
    expect(p.v[0]).toEqual([10, 10]);
    expect(p.v.at(-1)).toEqual([10 + 20 + 5 + 3 + 2 + 2 + 2, 10 + 4 + 3 + 2 + 2 + 2]);
    expect(p.closed).toBe(true);
  });

  it('turns arcs into cubics that land on their end', () => {
    const [q] = parsePathData('M0,0 A25,25 0 0 1 25,25');
    expect(q.v.at(-1)).toEqual([25, 25]);
    // every vertex stays on the circle of radius 25 about its centre (25,0)
    for (const [x, y] of q.v) expect(Math.hypot(x - 25, y)).toBeCloseTo(25, 1);
    const [half] = parsePathData('M0,0 A50,50 0 0 1 100,0');
    expect(half.v.length).toBeGreaterThanOrEqual(3);
    expect(half.v.at(-1)).toEqual([100, 0]);
  });

  it('reads arc flags written against what follows them', () => {
    // svgo writes "0 012 2" for the flags 0 and 1 then x = 2: the L after it must stay a line
    const [p] = parsePathData('M2 2a2 2 0 012 2L8 8');
    expect(p.v.at(-1)).toEqual([8, 8]);
    expect(p.v.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
    expect(p.v).toContainEqual([4, 4]); // the arc lands two units on, as its spaced twin does
    expect(parsePathData('M2 2a2 2 0 0 1 2 2L8 8')).toEqual(parsePathData('M2 2a2 2 0 012 2L8 8'));
  });

  it('skips numbers after a close instead of looping on them', () => {
    const out = parsePathData('M0 0L10 0L10 10Z 5 5');
    expect(out).toHaveLength(1);
    expect(out[0].closed).toBe(true);
  });
});

/** the point halfway along segment a → a+1 of a path (a cubic's midpoint) */
function midOf(p: PathValue, a: number): [number, number] {
  const b = (a + 1) % p.v.length;
  const o = p.o?.[a] ?? [0, 0], i = p.i?.[b] ?? [0, 0];
  const P0 = p.v[a], P3 = p.v[b];
  const P1 = [P0[0] + o[0], P0[1] + o[1]], P2 = [P3[0] + i[0], P3[1] + i[1]];
  return [(P0[0] + 3 * P1[0] + 3 * P2[0] + P3[0]) / 8, (P0[1] + 3 * P1[1] + 3 * P2[1] + P3[1]) / 8];
}

describe('the SVG reader, shapes and sizes', () => {
  it('bends a circle round: every quarter passes through the circle', () => {
    const [{ path }] = readSvg('<svg width="24" height="24"><circle cx="12" cy="12" r="10"/></svg>').shapes;
    for (let a = 0; a < 4; a++) {
      const [x, y] = midOf(path, a);
      expect(Math.hypot(x - 12, y - 12)).toBeCloseTo(10, 1);
    }
  });

  it('keeps a rounded rectangle\'s edges straight and its corners round', () => {
    const [{ path }] = readSvg('<svg width="24" height="24"><rect x="2" y="2" width="20" height="20" rx="4"/></svg>').shapes;
    // the vertices run: top edge (0→1), corner (1→2), right edge (2→3), corner (3→4)…
    const centres = [[18, 6], [18, 18], [6, 18], [6, 6]];
    for (let c = 0; c < 4; c++) {
      const [x, y] = midOf(path, 2 * c + 1);
      expect(Math.hypot(x - centres[c][0], y - centres[c][1])).toBeCloseTo(4, 1);
    }
    expect(midOf(path, 0)).toEqual([12, 2]); // the top edge, straight
    expect(midOf(path, 2)).toEqual([22, 12]); // the right edge, straight
  });

  it('fills an unstyled shape in black, as SVG does', () => {
    const r = readSvg('<svg viewBox="0 0 24 24"><path d="M0 0L10 0L10 10Z"/><path d="M0 0L5 5" fill="none" stroke="red"/></svg>');
    expect(r.shapes[0].fill).toBe('#000000');
    expect(r.shapes[0].stroke).toBeNull();
    expect(r.shapes[1].fill).toBeNull();
  });

  it('maps the viewBox into the size, and reads the size from the root alone', () => {
    const big = readSvg('<svg width="32" height="32" viewBox="0 0 512 512"><rect x="0" y="0" width="512" height="512"/></svg>');
    expect(big.width).toBe(32);
    expect(Math.max(...big.shapes[0].path.v.map((q) => q[0]))).toBe(32);
    const moved = readSvg('<svg viewBox="100 100 50 50"><rect x="100" y="100" width="10" height="10"/></svg>');
    expect([moved.width, moved.height]).toEqual([50, 50]);
    expect(moved.shapes[0].path.v[0]).toEqual([0, 0]);
    const stroked = readSvg('<svg stroke-width="2" width="24" height="24"><rect width="4" height="4"/></svg>');
    expect(stroked.width).toBe(24);
    const one = readSvg('<svg width="48" viewBox="0 0 24 12"><rect width="24" height="12"/></svg>');
    expect([one.width, one.height]).toEqual([48, 24]);
  });
});

describe('the SVG reader', () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
    <g fill="red" stroke="blue" stroke-width="3" transform="translate(10,20)">
      <rect id="box" x="0" y="0" width="40" height="20" rx="5"/>
      <circle cx="10" cy="10" r="5" fill="none"/>
      <path d="M1 1C2 2 3 3 4 4" stroke="green"/>
      <rect x="0" y="0" width="5" height="5" display="none"/>
    </g>
    <defs><linearGradient id="g"><stop stop-color="white"/></linearGradient></defs>
    <rect x="70" y="0" width="10" height="10" fill="url(#g)"/>
    <polyline points="0,0 10,10 20,0" stroke="black" fill="none"/>
  </svg>`;

  it('reads the shapes with their inherited presentation and transforms', () => {
    const r = readSvg(svg);
    expect(r.width).toBe(200);
    expect(r.height).toBe(100);
    expect(r.shapes).toHaveLength(5); // the hidden rect and the defs are out; a gradient of one stop is its colour
    const [box, dot, line, , open] = r.shapes;
    expect(box.id).toBe('box');
    expect(box.fill).toBe('#ff0000'); // a colour name as its hex
    expect(box.stroke).toBe('#0000ff');
    expect(box.strokeWidth).toBe(3);
    expect(box.path.v[0]).toEqual([15, 20]); // the rounded corner, moved by the group
    expect(dot.fill).toBeNull();
    expect(dot.path.v).toHaveLength(4);
    expect(line.stroke).toBe('#008000');
    expect(line.fill).toBe('#ff0000'); // inherited from the group
    expect(open.stroke).toBe('#000000');
    expect(open.fill).toBeNull();
    expect(open.path.closed).toBe(false);
  });

  it('reports the paints it cannot carry', () => {
    const r = readSvg('<svg width="10" height="10"><defs><pattern id="p"/></defs><rect width="5" height="5" fill="url(#p)"/><rect width="5" height="5" fill="url(#p) red"/></svg>');
    expect(r.warnings.join(' ')).toContain('by reference');
    expect(r.shapes.map((s) => s.fill)).toEqual([null, '#ff0000']); // a pattern left out, its fallback colour drawn
  });

  it('applies a list of transforms right to left', () => {
    const r = readSvg('<svg width="10" height="10"><rect transform="translate(5 0) scale(2)" x="1" y="1" width="2" height="2"/></svg>');
    expect(r.shapes[0].path.v[0]).toEqual([7, 2]);
  });

  it('nests transforms down the groups', () => {
    const r = readSvg(`<svg width="10" height="10"><g transform="translate(5,0)"><g transform="scale(2)"><rect x="1" y="1" width="2" height="2"/></g></g></svg>`);
    expect(r.shapes[0].path.v[0]).toEqual([7, 2]); // (1,1) scaled by 2 then moved by 5
  });
});

describe('a line element', () => {
  it('is read from its two ends, as a contour of two points', () => {
    const { shapes } = readSvg('<svg width="24" height="24"><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>');
    expect(shapes.map((s) => s.path.v)).toEqual([[[12, 8], [12, 12]], [[12, 16], [12.01, 16]]]);
    expect(shapes.every((s) => s.path.closed === false)).toBe(true);
  });

  it('follows its transform like any other shape', () => {
    const { shapes } = readSvg('<svg width="24" height="24"><g transform="translate(10 0)"><line x1="0" y1="0" x2="4" y2="0"/></g></svg>');
    expect(shapes[0].path.v).toEqual([[10, 0], [14, 0]]);
  });
});

describe('the SVG reader, structure and styles (plan J12.1)', () => {
  it('applies the internal style sheet by specificity, under the inline style', () => {
    const { shapes } = readSvg(`<svg width="10" height="10"><style>/* x */ rect { fill: red } .b { fill: blue; stroke: #0f0 } #c { fill: green } g .d { stroke-width: 4 } @media print { rect { fill: black } }</style>
      <rect class="b" width="1" height="1"/><rect class="b" id="c" width="1" height="1"/><rect class="b" style="fill:pink" width="1" height="1"/><g><rect class="b d" width="1" height="1"/></g><rect width="1" height="1" fill="yellow"/></svg>`);
    expect(shapes.map((s) => s.fill)).toEqual(['#0000ff', '#008000', '#ffc0cb', '#0000ff', '#ff0000']);
    expect(shapes[3].strokeWidth).toBe(4);
    expect(shapes[0].stroke).toBe('#0f0');
  });
  it('copies what a use refers to, and a symbol into its box', () => {
    const { shapes } = readSvg(`<svg width="100" height="100"><defs><rect id="r" width="10" height="10" fill="red"/><symbol id="s" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5"/></symbol></defs>
      <use href="#r" x="20" y="30"/><use xlink:href="#s" x="50" y="50" width="20" height="20" fill="blue"/><use href="#nothing"/></svg>`);
    expect(shapes).toHaveLength(2);
    expect(shapes[0].path.v[0]).toEqual([20, 30]);
    expect(shapes[1].fill).toBe('#0000ff'); // inherited from the use
    expect(shapes[1].path.v[0]).toEqual([70, 60]); // the circle's right point, the 10-unit box mapped into 20 px at (50, 50)
  });
  it('reads lengths in any unit, and the viewBox as preserveAspectRatio maps it', () => {
    const sized = readSvg('<svg width="10mm" height="1in"></svg>');
    expect(sized.width).toBeCloseTo(37.795, 3);
    expect(sized.height).toBe(96);
    const r = readSvg('<svg width="200" height="100" viewBox="0 0 10 10" preserveAspectRatio="none"><rect x="0" y="0" width="10" height="10"/></svg>');
    expect(r.shapes[0].path.v[2]).toEqual([200, 100]);
    const left = readSvg('<svg width="200" height="100" viewBox="0 0 10 10" preserveAspectRatio="xMinYMid meet"><rect width="10" height="10"/></svg>');
    expect(left.shapes[0].path.v[0]).toEqual([0, 0]);
    const mid = readSvg('<svg width="200" height="100" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>');
    expect(mid.shapes[0].path.v[0]).toEqual([50, 0]);
  });
  it('scales strokes with their shapes, keeps dashes, currentColor and the shape\'s own opacity', () => {
    const { shapes } = readSvg('<svg width="48" height="48" viewBox="0 0 24 24" color="#123456"><path d="M0 0L10 10" stroke="currentColor" stroke-width="2" stroke-dasharray="3 1" opacity="0.5" fill="none"/></svg>');
    expect(shapes[0]).toMatchObject({ stroke: '#123456', strokeWidth: 4, dash: { length: 6, gap: 2, offset: 0 }, opacity: 0.5 });
  });
  it('keeps the tree: groups with their names, the hidden left out', () => {
    const r = readSvg('<svg width="10" height="10"><g id="a" opacity="0.4"><g data-name="Inner"><rect width="1" height="1"/></g><rect width="1" height="1" visibility="hidden"/></g><g/></svg>');
    expect(r.tree).toEqual([{ kind: 'group', name: 'a', opacity: 0.4, children: [{ kind: 'group', name: 'Inner', opacity: 1, children: [expect.objectContaining({ kind: 'shape' })] }] }]);
  });
  it('keeps a filled path\'s contours together, an outline\'s apart', () => {
    expect(readSvg('<svg width="10" height="10"><path d="M0 0H9V9Z M2 2H4V4Z"/></svg>').shapes).toHaveLength(1);
    expect(readSvg('<svg width="10" height="10"><path d="M0 0H9V9Z M2 2H4V4Z" fill="none" stroke="red"/></svg>').shapes).toHaveLength(2);
  });
});

describe('the SVG reader, gradients (plan J12.2)', () => {
  it('reads a linear gradient over the shape\'s box, with its stops and their opacities', () => {
    const { shapes } = readSvg(`<svg width="200" height="100"><defs><linearGradient id="g"><stop offset="0" stop-color="red"/><stop offset="50%" style="stop-color:#00f;stop-opacity:.5"/><stop offset="0.3" stop-color="lime"/></linearGradient></defs>
      <rect x="20" y="10" width="100" height="50" fill="url(#g)" fill-opacity="0.5"/></svg>`);
    expect(shapes[0].fill).toEqual({ type: 'linear', from: [20, 10], to: [120, 10], stops: [[0, 'rgba(255, 0, 0, 0.5)'], [0.5, 'rgba(0, 0, 255, 0.25)'], [0.5, 'rgba(0, 255, 0, 0.5)']] });
  });
  it('follows href for stops and attributes, maps user space through the transforms', () => {
    const { shapes } = readSvg(`<svg width="100" height="100"><linearGradient id="base"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#fff"/></linearGradient>
      <linearGradient id="g" href="#base" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="10"/>
      <g transform="translate(5 5) scale(2)"><rect width="10" height="10" fill="url(#g)" stroke="url('#g')"/></g></svg>`);
    expect(shapes[0].fill).toEqual({ type: 'linear', from: [5, 5], to: [5, 25], stops: [[0, '#000'], [1, '#fff']] });
    expect(shapes[0].stroke).toEqual(shapes[0].fill);
  });
  it('keeps a skewed linear gradient exact: its isolines follow the transform', () => {
    const { shapes } = readSvg(`<svg width="100" height="100"><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="10" y2="0" gradientTransform="skewX(45)"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#fff"/></linearGradient><rect width="10" height="10" fill="url(#g)"/></svg>`);
    const g = shapes[0].fill as { from: number[]; to: number[] };
    // the value at a point: its projection on from→to; (10, 10) is where (0, 10) was skewed from, so it has value 0
    const at = (x: number, y: number) => ((x - g.from[0]) * (g.to[0] - g.from[0]) + (y - g.from[1]) * (g.to[1] - g.from[1])) / ((g.to[0] - g.from[0]) ** 2 + (g.to[1] - g.from[1]) ** 2);
    expect(at(10, 10)).toBeCloseTo(0, 5);
    expect(at(20, 10)).toBeCloseTo(1, 5);
  });
  it('reads a radial gradient, its centre and radius in root coordinates, and warns for what it rounds', () => {
    const r = readSvg(`<svg width="100" height="100"><radialGradient id="g" cx="0.5" cy="0.5" r="0.5" fx="0.2"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient>
      <rect x="0" y="0" width="40" height="40" fill="url(#g)"/><rect x="0" y="0" width="80" height="40" fill="url(#g)"/></svg>`);
    expect(r.shapes[0].fill).toEqual({ type: 'radial', center: [20, 20], radius: 20, stops: [[0, '#fff'], [1, '#000']] });
    expect(r.warnings.join(' ')).toMatch(/focal/);
    expect(r.warnings.join(' ')).toMatch(/elliptical/);
  });
});

describe('the SVG reader, clips, masks, texts, pictures and filters (plan J12.3)', () => {
  it('reads a clipPath as an outline in root coordinates, in the shape\'s box when its units say so', () => {
    const r = readSvg(`<svg width="100" height="100"><clipPath id="c"><rect width="10" height="10"/><circle cx="30" cy="5" r="5"/></clipPath><clipPath id="b" clipPathUnits="objectBoundingBox"><rect width="0.5" height="1"/></clipPath>
      <g transform="translate(10 0)" clip-path="url(#c)"><rect width="50" height="50"/></g><rect x="20" y="20" width="40" height="40" clip-path="url(#b)"/></svg>`);
    const [g, rect] = r.tree;
    expect(g.kind).toBe('group');
    expect(g.clip!.v[0]).toEqual([10, 0]);
    expect(g.clip!.contours).toHaveLength(1);
    expect(rect.clip!.v).toEqual([[20, 20], [40, 20], [40, 60], [20, 60]]);
  });
  it('reads a mask\'s shapes: light ones show, dark ones hide', () => {
    const r = readSvg(`<svg width="100" height="100"><mask id="m"><rect width="100" height="100" fill="white"/><circle cx="50" cy="50" r="10" fill="black"/><rect width="5" height="5" fill="#808080"/></mask><rect width="100" height="100" fill="red" mask="url(#m)"/></svg>`);
    expect(r.tree[0].masks!.map((m) => [m.mode, m.opacity])).toEqual([['add', 1], ['subtract', 1], ['add', 0.502]]);
  });
  it('reads a text as a text layer: its lines, its type, its anchor', () => {
    const r = readSvg(`<svg width="200" height="100"><text x="10" y="40" font-family="'Inter', sans-serif" font-size="20" font-weight="bold" fill="navy" text-anchor="middle" letter-spacing="2" transform="scale(2)">Hello <tspan x="10" dy="24">world</tspan></text></svg>`);
    expect(r.tree[0]).toEqual({ kind: 'text', text: { text: 'Hello\nworld', at: [20, 80], rotation: 0, size: 40, family: 'Inter', weight: 700, italic: false, tracking: 0.1, fill: '#000080', align: 'center' } });
  });
  it('reads an embedded picture, and leaves a linked one out', () => {
    const r = readSvg(`<svg width="200" height="100"><image href="data:image/png;base64,iVBORw0KGgo=" x="10" y="10" width="40" height="20" preserveAspectRatio="none"/><image href="https://example.com/a.png" width="4" height="4"/></svg>`);
    expect(r.tree).toEqual([{ kind: 'image', image: { href: 'data:image/png;base64,iVBORw0KGgo=', center: [30, 20], size: [40, 20], rotation: 0, fit: 'fill' } }]);
    expect(r.warnings.join(' ')).toMatch(/linked outside/);
  });
  it('reads a blur and drop shadows as the project\'s effects', () => {
    const r = readSvg(`<svg width="100" height="100" viewBox="0 0 50 50"><filter id="b"><feGaussianBlur stdDeviation="3"/></filter>
      <filter id="d"><feDropShadow dx="1" dy="2" stdDeviation="1.5" flood-color="#ff0000" flood-opacity="0.5"/></filter>
      <filter id="s"><feGaussianBlur in="SourceAlpha" stdDeviation="2"/><feOffset dx="3" dy="3"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.35 0"/><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <filter id="x"><feTurbulence/></filter>
      <rect width="5" height="5" filter="url(#b)"/><rect width="5" height="5" filter="url(#d)"/><rect width="5" height="5" filter="url(#s)"/><rect width="5" height="5" filter="url(#x)"/></svg>`);
    expect(r.tree.map((it) => it.effects)).toEqual([
      [{ type: 'fx.blur', props: { radius: 6 } }],
      [{ type: 'fx.shadow', props: { color: 'rgba(255, 0, 0, 0.5)', blur: 6, offset: [2, 4] } }],
      [{ type: 'fx.shadow', props: { color: 'rgba(0, 0, 0, 0.35)', blur: 8, offset: [6, 6] } }],
      undefined,
    ]);
    expect(r.warnings.join(' ')).toMatch(/no effect/);
  });
});
