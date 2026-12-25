import { describe, expect, it } from 'vitest';
import { applyOps, validate, type ToolContext, type ToolOutput, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import { SURFACES, SURFACE_TOOLS, surfaceLayer, surfaceNames, type SurfaceKind } from '../src/surfaces.ts';
import { editorRegistry } from '../src/vocabulary.ts';

const reg = editorRegistry();
const kinds = Object.keys(SURFACES) as SurfaceKind[];
const tool = SURFACE_TOOLS[0];

function project(w = 1080, h = 1920, tokens = true): TrammeDoc {
  const doc = newProject({ name: 'Surface', width: w, height: h, fps: 30, duration: 8 }).doc;
  if (tokens) doc.tokens = { ...doc.tokens, plate: { type: 'color', value: '#101820' }, accent: { type: 'color', value: '#F2AA4C' } };
  return doc;
}
const run = (doc: TrammeDoc, input: Record<string, unknown>) => tool.run(input as never, { doc, compId: doc.root, time: 0, selection: [], registry: reg } as unknown as ToolContext) as Promise<ToolOutput>;

describe('the surface presets', () => {
  it('are the nine of before and the nineteen animated backgrounds, each with a shade function and the line of when it fits', () => {
    expect(kinds.slice(0, 9)).toEqual(['grain', 'paper', 'halftone', 'gradient', 'glow', 'ribbons', 'grid', 'bokeh', 'caustics']);
    expect(kinds.slice(9, 28)).toEqual(['mesh', 'aurora', 'waves', 'dots', 'contours', 'softNoise', 'shapes', 'cutout', 'confetti', 'rain', 'snow', 'bokehNight', 'stars', 'tunnel', 'retro', 'fluid', 'stripes', 'smoke', 'window']);
    expect(kinds.slice(28)).toEqual(['dust', 'scratches', 'filmGrain', 'flicker', 'glints', 'leaks', 'paperOver', 'haze', 'sparks']);
    for (const k of kinds.slice(9)) expect(SURFACES[k].loop, k).toBe(true);
    for (const k of kinds) {
      expect(SURFACES[k].code, k).toContain('vec4 shade(vec2 uv)');
      expect(SURFACES[k].line.length, k).toBeGreaterThan(20);
    }
  });

  it('name the settings they read and hide the others (plan H10.3)', () => {
    expect(surfaceNames(SURFACES.halftone)).toEqual(['Amount', 'Speed', 'Cell', null]);
    expect(surfaceNames(SURFACES.paper)).toEqual(['Amount', null, null, null]);
    expect(surfaceNames(SURFACES.stripes)).toEqual(['Amount', 'Cycles', 'Width', 'Loop (s)']);
    // a named setting is one the code reads, an unread one is hidden
    for (const k of kinds) {
      const names = surfaceNames(SURFACES[k]), code = SURFACES[k].code;
      if (!SURFACES[k].loop) ['x', 'y', 'z', 'w'].forEach((c, i) => expect(names[i] !== null, `${k} p${i + 1}`).toBe(code.includes(`uParams.${c}`)));
    }
    const layer = surfaceLayer('halftone', { width: 100, height: 100 }, ['#000000', '#FFFFFF']) as { props: { names: unknown } };
    expect(layer.props.names).toEqual(['Amount', 'Speed', 'Cell', null]);
  });

  it('use only the uniforms the node gives', () => {
    const allowed = new Set(['uTime', 'uSize', 'uColorA', 'uColorB', 'uParams']);
    for (const k of kinds) for (const u of SURFACES[k].code.match(/\bu[A-Z]\w*/g) ?? []) expect(allowed.has(u), `${k}: ${u}`).toBe(true);
  });

  it('are pure functions of time: no clock, no random state, no window coordinates', () => {
    for (const k of kinds) for (const bad of ['Date', 'random(', 'gl_FragCoord']) expect(SURFACES[k].code, `${k}: ${bad}`).not.toContain(bad);
  });

  it('read the size of the layer when they draw a pattern in pixels, so no format is assumed', () => {
    for (const k of ['grain', 'halftone', 'grid', 'paper'] as const) expect(SURFACES[k].code, k).toContain('uSize');
    for (const k of kinds) expect(SURFACES[k].code, k).not.toMatch(/16\.0\s*\/\s*9\.0|1\.7778/);
  });
});

describe('the surface tool', () => {
  it('lays a glow over the content, in the palette, covering a vertical frame', async () => {
    const doc = project();
    const out = await run(doc, { kind: 'glow' });
    const applied = applyOps(doc, out.ops!).doc, c = applied.compositions[applied.root];
    const id = c.order.at(-1)!;
    expect(c.layers[id]).toMatchObject({ type: 'shader', blend: 'add', transform: { position: [540, 960] }, props: { size: [1080, 1920], colorA: '@plate', colorB: '@accent' } });
    expect(validate(applied, reg)).toEqual([]);
  });

  it('lays paper under the content, with the normal blend', async () => {
    const doc = project(1080, 1080);
    const applied = applyOps(doc, (await run(doc, { kind: 'paper' })).ops!).doc, c = applied.compositions[applied.root];
    expect(c.layers[c.order[0]]).toMatchObject({ type: 'shader', blend: 'normal', props: { size: [1080, 1080] } });
    expect(validate(applied, reg)).toEqual([]);
  });

  it('puts the amount and the speed in the first two settings, and its own colours without tokens', async () => {
    const doc = project(1920, 1080, false);
    const applied = applyOps(doc, (await run(doc, { kind: 'gradient', colors: ['#112233', '#ffcc00'], amount: 0.8, speed: 2 })).ops!).doc, c = applied.compositions[applied.root];
    expect(c.layers[c.order[0]].props).toMatchObject({ colorA: '#112233', colorB: '#ffcc00', p1: 0.8, p2: 2 });
    const plain = applyOps(doc, (await run(doc, { kind: 'grain' })).ops!).doc;
    expect(plain.compositions[plain.root].layers[plain.compositions[plain.root].order.at(-1)!].props!.colorA).toBeDefined();
  });

  it('places it for a span of the film when asked', async () => {
    const doc = project();
    const applied = applyOps(doc, (await run(doc, { kind: 'bokeh', at: 2, duration: 3 })).ops!).doc, c = applied.compositions[applied.root];
    expect(c.layers[c.order.at(-1)!]).toMatchObject({ in: 2, out: 5 });
  });

  it('lists the kinds, and changes nothing, when none is named', async () => {
    const out = await run(project(), {});
    expect(out.ops ?? []).toEqual([]);
    for (const k of kinds) expect(out.text).toContain(SURFACES[k].line);
  });

  it('every kind lays a valid layer', async () => {
    for (const k of kinds) {
      const doc = project();
      expect(validate(applyOps(doc, (await run(doc, { kind: k })).ops!).doc, reg), k).toEqual([]);
    }
  });
});

describe('the animated backgrounds (plan F6)', () => {
  const loops = kinds.filter((k) => SURFACES[k].loop);
  it('move only by whole turns of their loop: time enters through turns(), never on its own', () => {
    for (const k of loops) {
      const body = SURFACES[k].code.split('vec4 shade(vec2 uv)')[1];
      expect(body, k).not.toMatch(/uTime/);
      expect(body, k).toMatch(/turns\(\)/);
    }
  });

  it('loop over the layer by default, or over the time asked', async () => {
    const doc = project(1920, 1080);
    const whole = applyOps(doc, (await run(doc, { kind: 'aurora' })).ops!).doc, c = whole.compositions[whole.root];
    expect(c.layers[c.order[0]].props).toMatchObject({ p4: 8 });
    const span = applyOps(doc, (await run(doc, { kind: 'snow', at: 1, duration: 3 })).ops!).doc, s = span.compositions[span.root];
    expect(s.layers[s.order.at(-1)!].props).toMatchObject({ p4: 3 });
    const asked = applyOps(doc, (await run(doc, { kind: 'tunnel', loop: 2 })).ops!).doc, a = asked.compositions[asked.root];
    expect(a.layers[a.order[0]].props).toMatchObject({ p4: 2 });
    expect(validate(asked, reg)).toEqual([]);
  });

  it('a texture of before keeps its own fourth setting', async () => {
    const doc = project();
    const applied = applyOps(doc, (await run(doc, { kind: 'halftone' })).ops!).doc, c = applied.compositions[applied.root];
    expect(c.layers[c.order[0]].props).toMatchObject({ p4: 0 });
  });
});

describe('the overlays (plan F11)', () => {
  const overlays = kinds.filter((k) => SURFACES[k].overlay);
  it('are the nine of the plan and the rain, all over the picture', () => {
    expect(overlays).toEqual(['rain', 'dust', 'scratches', 'filmGrain', 'flicker', 'glints', 'leaks', 'paperOver', 'haze', 'sparks']);
    for (const k of overlays) expect(SURFACES[k].under, k).toBe(false);
  });

  it('go in screen mode with their light marks, or in multiply mode with their ink, never in the palette', async () => {
    const doc = project();
    for (const k of overlays) {
      const screen = applyOps(doc, (await run(doc, { kind: k, mode: 'screen' })).ops!).doc, c = screen.compositions[screen.root];
      expect(c.layers[c.order.at(-1)!], k).toMatchObject({ blend: 'screen', props: { colorB: SURFACES[k].colors[1] } });
      const multiply = applyOps(doc, (await run(doc, { kind: k, mode: 'multiply' })).ops!).doc, m = multiply.compositions[multiply.root];
      expect(m.layers[m.order.at(-1)!], k).toMatchObject({ blend: 'multiply', props: { colorB: SURFACES[k].overlay!.ink } });
      expect(validate(multiply, reg), k).toEqual([]);
    }
    // their own mode by default: paper multiplies, dust lightens
    const paper = applyOps(doc, (await run(doc, { kind: 'paperOver' })).ops!).doc, pc = paper.compositions[paper.root];
    expect(pc.layers[pc.order.at(-1)!].blend).toBe('multiply');
  });
});
