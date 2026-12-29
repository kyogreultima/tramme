import { describe, expect, it } from 'vitest';
import { applyOps, toolInputIssues, validate, type TrammeDoc } from '@tramme/core';
import { builtinRegistry } from '@tramme/nodes';
import { SVG_TOOLS } from '../src/svgpaths.ts';

const reg = builtinRegistry();
const docWith = (): TrammeDoc => ({ schema: 'tramme/1', meta: { title: 'd' }, tokens: {}, assets: { logo: { type: 'image', src: 'logo.svg', name: 'Logo' } }, root: 'main', compositions: { main: { name: 'Main', width: 1280, height: 720, fps: 30, duration: 4, order: [], layers: {} } } } as never);
const run = async (svg: string) => {
  const d = docWith();
  const r = await SVG_TOOLS[0].run({ asset: 'logo' }, { doc: d, compId: 'main', selection: [], time: 0, registry: reg, readText: async () => svg } as never) as { ops: never[]; text: string };
  return { doc: applyOps(d, r.ops).doc, text: r.text };
};

describe('SVG to paths keeps the drawing\'s groups (plan J12.1)', () => {
  it('nests the groups, with their names and opacities', async () => {
    const { doc } = await run(`<svg width="100" height="100" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape">
      <g id="face" inkscape:label="Visage" opacity="0.5"><circle cx="50" cy="50" r="40" fill="gold"/><g data-name="Yeux"><circle cx="35" cy="40" r="5"/><circle cx="65" cy="40" r="5"/></g></g>
      <path id="smile" d="M30 60Q50 80 70 60" stroke="black" fill="none"/></svg>`);
    const L = doc.compositions.main.layers;
    const root = L[doc.compositions.main.order[0]];
    expect(root.children!.map((id) => L[id].name)).toEqual(['Visage', 'smile']);
    const face = L[root.children![0]];
    expect(face.transform?.opacity).toBe(0.5);
    expect(face.children!.map((id) => L[id].type)).toEqual(['shape.path', 'group']);
    expect(L[face.children![1]].name).toBe('Yeux');
    expect(L[face.children![1]].children).toHaveLength(2);
    expect(validate(doc, reg)).toEqual([]);
  });

  it('keeps a letter\'s hole in its shape', async () => {
    const { doc } = await run('<svg width="100" height="100"><path fill-rule="evenodd" d="M10 10H90V90H10Z M30 30H70V70H30Z"/></svg>');
    const L = doc.compositions.main.layers;
    const path = Object.values(L).find((l) => l.type === 'shape.path')!;
    const p = (path.props as any).path;
    expect(p.contours).toHaveLength(1);
    // even-odd: the inner square turns the other way, so the non-zero fill leaves it empty
    const area = (v: number[][]) => v.reduce((s, q, k) => { const r = v[(k + 1) % v.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0);
    expect(Math.sign(area(p.v))).toBe(-Math.sign(area(p.contours[0].v)));
  });
});

describe('SVG to paths, the rest of the drawing (plan J12.3)', () => {
  it('makes text and image layers, clips, masks and effects that validate', async () => {
    const d = docWith();
    const written: string[] = [];
    const svg = `<svg width="100" height="100"><clipPath id="c"><circle cx="50" cy="50" r="40"/></clipPath><mask id="m"><rect width="100" height="100" fill="#fff"/></mask><filter id="f"><feGaussianBlur stdDeviation="2"/></filter>
      <g clip-path="url(#c)"><rect width="100" height="100" fill="teal" mask="url(#m)" filter="url(#f)"/></g>
      <text x="50" y="90" text-anchor="middle" font-size="12">Logo</text>
      <image href="data:image/png;base64,iVBORw0KGgo=" x="0" y="0" width="10" height="10"/></svg>`;
    const r = await SVG_TOOLS[0].run({ asset: 'logo' }, { doc: d, compId: 'main', selection: [], time: 0, registry: reg, readText: async () => svg, writeFile: async (p: string) => { written.push(p); return p; } } as never) as { ops: never[]; text: string };
    const doc = applyOps(d, r.ops).doc, L = doc.compositions.main.layers;
    expect(validate(doc, reg)).toEqual([]);
    const byType = (t: string) => Object.values(L).filter((l) => l.type === t);
    expect(byType('text')[0].props).toMatchObject({ text: 'Logo', size: 12, align: 'center' });
    const img = byType('image')[0];
    expect(doc.assets[img.props!.image as string]).toMatchObject({ type: 'image', src: written[0] });
    const rect = Object.values(L).find((l) => l.type === 'shape.path' && l.visible !== false)!;
    expect(rect.masks).toHaveLength(1);
    expect(rect.effects).toEqual([{ id: 'fx1', type: 'fx.blur', props: { radius: 2 } }]);
    const group = Object.values(L).find((l) => l.type === 'group' && l.clip)!;
    expect(L[group.clip!].visible).toBe(false);
    expect(r.text).toMatch(/1 text\(s\), 1 picture\(s\)/);
  });
});

describe('SVG to paths, its input (plan J12.4)', () => {
  it('takes a draw-on of true, false or auto', () => {
    for (const drawOn of [true, false, 'auto']) expect(toolInputIssues(SVG_TOOLS[0].input, { asset: 'logo', drawOn })).toEqual([]);
    expect(toolInputIssues(SVG_TOOLS[0].input, { asset: 'logo', drawOn: 'sometimes' })).not.toEqual([]);
  });
});
