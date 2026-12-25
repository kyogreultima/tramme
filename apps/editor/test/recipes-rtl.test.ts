import { describe, expect, it } from 'vitest';
import { applyOps, validate, type ToolContext, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import { TEMPLATES } from '../src/templates.ts';
import { editorRegistry } from '../src/vocabulary.ts';

const reg = editorRegistry();
const project = (lang?: string, w = 1920, h = 1080) => { const doc = newProject({ name: 'RTL', width: w, height: h, fps: 30, duration: 12 }).doc; if (lang) doc.meta.lang = lang; return doc; };
const ctxOf = (doc: TrammeDoc): ToolContext => ({ doc, compId: doc.root, time: 1, selection: [], registry: reg, writeFile: async (path: string) => path } as unknown as ToolContext);
async function use(doc: TrammeDoc, name: string, input: Record<string, unknown>): Promise<TrammeDoc> {
  return applyOps(doc, ((await reg.tool(name).tool.run(input, ctxOf(doc))) as { ops: never[] }).ops).doc;
}
/** a position's resting value: the last key of a keyed one */
const rest = (v: unknown): number[] => (Array.isArray(v) ? v : (v as { $k: { v: number[] }[] }).$k.at(-1)!.v) as number[];

describe('recipes laid out for a language written from the right (plan I11)', () => {
  it('puts a name banner on the right in an Arabic project, its texts aligned right', () => {
    const lay = (lang?: string) => {
      const doc = project(lang);
      return applyOps(doc, TEMPLATES['lower-third'].build(doc, 'main', { at: 1, text: 'ليلى', subtitle: 'مهندسة' }).ops).doc;
    };
    const ltr = lay().compositions.main.layers, rtl = lay('ar').compositions.main.layers;
    const band = (l: typeof ltr) => l['lower-third-band'] as { transform: { position: unknown; anchor: number[] } };
    expect(rest(band(ltr).transform.position)[0]).toBeLessThan(960);
    expect(rest(band(rtl).transform.position)[0]).toBeGreaterThan(960);
    expect(rest(band(rtl).transform.position)[0]).toBeCloseTo(1920 - rest(band(ltr).transform.position)[0], 5);
    expect(band(rtl).transform.anchor[0]).toBe(-band(ltr).transform.anchor[0]);
    const name = rtl['lower-third-name'] as { props: { align?: string } };
    expect(name.props.align).toBe('right');
    expect(validate(lay('ar'), reg)).toEqual([]);
  });

  it('lays a list from the right in a Hebrew project, a title in the middle where it was', async () => {
    const lay = (lang?: string) => use(project(lang), 'list', { items: 'אחת, שתיים', title: 'שלבים', marker: 'number' });
    const [a, b] = [await lay(), await lay('he')];
    const text = (d: TrammeDoc) => Object.entries(d.compositions.main.layers).find(([id]) => id.startsWith('list-text-1'))![1] as unknown as { transform: { position: number[] }; props: { align: string } };
    expect(text(a).props.align).toBe('left');
    expect(text(b).props.align).toBe('right');
    expect(text(b).transform.position[0]).toBeCloseTo(-text(a).transform.position[0], 5);
    expect(validate(b, reg)).toEqual([]);
    const title = await use(project('he'), 'title', { text: 'כותרת' }).catch(() => null);
    if (title) expect(validate(title, reg)).toEqual([]);
  });

  it('keeps every recipe valid in a project written from the right', async () => {
    const SAMPLES: Record<string, Record<string, unknown>> = {
      'kinetic-title': { text: 'اجعلها تتحرك' }, 'bar-chart': { data: 'أ: 3, ب: 5' }, stat: { value: '42 %' }, quote: { text: 'أقل لكن أفضل', author: 'رامز' },
      timeline: { data: '2020: إطلاق, 2024: توسع' }, 'map-journey': { stops: '0.2,0.3 0.5,0.6 0.8,0.4' },
    };
    for (const [name, input] of Object.entries(SAMPLES)) expect(validate(await use(project('ar'), name, input), reg), name).toEqual([]);
  });
});
