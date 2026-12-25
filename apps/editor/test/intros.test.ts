// plan F12.1: twelve introductions of 3 to 6 s, in the brand's tokens and font, the logo clear of the title
import { describe, expect, it } from 'vitest';
import { applyOps, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import { BRAND_DEFAULTS, INTROS, introOps } from '../src/intros.ts';
import { editorRegistry } from '../src/vocabulary.ts';

const reg = editorRegistry();
const film = (w = 1920, h = 1080): TrammeDoc => {
  const doc = newProject({ name: 'T', width: w, height: h, fps: 30, duration: 8 }).doc;
  doc.assets.logo = { type: 'image', src: 'assets/logo.png' } as never;
  doc.compositions[doc.root].layers.shot = { type: 'shape.rect', props: { size: [10, 10] } } as never;
  doc.compositions[doc.root].order.push('shot');
  return doc;
};

describe('the introductions', () => {
  it('are twelve, of 3 to 6 seconds', () => {
    expect(INTROS).toHaveLength(12);
    expect(new Set(INTROS.map((x) => x.id)).size).toBe(12);
    for (const x of INTROS) expect(x.duration >= 3 && x.duration <= 6, x.id).toBe(true);
  });

  it('give the project the brand tokens it lacks, and keep the ones it has', () => {
    const doc = film();
    doc.tokens = { ...doc.tokens, accent: { type: 'color', value: '#FF0000' } };
    const next = applyOps(doc, introOps(doc, doc.root, reg, 'logo-pop', { text: 'Hello' }).ops).doc;
    expect(next.tokens).toMatchObject({ plate: { value: BRAND_DEFAULTS.plate }, ink: { value: BRAND_DEFAULTS.ink }, accent: { value: '#FF0000' } });
  });

  it('play over what the composition had, in the brand colours, all gone at their end', () => {
    for (const x of INTROS) {
      const doc = film();
      const next = applyOps(doc, introOps(doc, doc.root, reg, x.id, { text: 'Hello', subtitle: 'World', logo: 'logo' }, 1).ops).doc, c = next.compositions[next.root];
      expect(c.order[0], x.id).toBe('shot');
      const added = Object.entries(c.layers).filter(([k]) => k !== 'shot');
      for (const [, l] of added) expect(l.out ?? 0, x.id).toBeLessThanOrEqual(1 + x.duration + 1e-6);
      const colours = JSON.stringify(added.map(([, l]) => l.props));
      expect(colours, x.id).toMatch(/@(plate|accent|ink)/);
      expect(added.some(([, l]) => l.type === 'image' && (l.props as { image?: string }).image === 'logo'), x.id).toBe(true);
    }
  });

  it('refuses an introduction it does not have', () => {
    const doc = film();
    expect(() => introOps(doc, doc.root, reg, 'nope', { text: 'x' })).toThrow(/no such introduction/);
  });
});
