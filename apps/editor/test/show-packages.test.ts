// plan F12.3: six show packages (introduction, lower third, transition, end screen) in the brand's tokens and font
import { describe, expect, it } from 'vitest';
import { applyOps, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import { SHOW_PACKAGES, showOps, showTimes } from '../src/show-packages.ts';
import { editorRegistry } from '../src/vocabulary.ts';

const reg = editorRegistry();
const film = (duration = 30) => newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration }).doc;
const fields = { title: 'Tramme', subtitle: 'Episode 4', name: 'Alex Morgan', role: 'Host', handle: '@tramme', links: 'tramme.app\n@tramme' };
const colours = (doc: TrammeDoc) => JSON.stringify(Object.values(doc.compositions[doc.root].layers).map((l) => l.props ?? {})).match(/"#[0-9A-Fa-f]{6}"/g) ?? [];

describe('the show packages', () => {
  it('are six, each with its four parts in place', async () => {
    expect(SHOW_PACKAGES).toHaveLength(6);
    for (const x of SHOW_PACKAGES) {
      const doc = film(), { ops, times } = await showOps(doc, doc.root, reg, x.id, fields);
      const next = applyOps(doc, ops).doc, layers = Object.values(next.compositions[next.root].layers);
      const at = (t: number) => layers.filter((l) => (l.in ?? 0) <= t + 1e-6 && (l.out ?? Infinity) > t);
      expect(at(0.1).length, `${x.id} intro`).toBeGreaterThan(0);
      expect(layers.some((l) => /Transition/.test(l.name ?? '') && (l.in ?? 0) < times.cutAt && (l.out ?? 0) > times.cutAt), `${x.id} transition`).toBe(true);
      expect(layers.some((l) => Math.abs((l.in ?? 0) - times.endAt) < 1e-3 && l.out === 30), `${x.id} end`).toBe(true);
      expect(layers.some((l) => Math.abs((l.in ?? 0) - times.bandAt) < 1e-3), `${x.id} band`).toBe(true);
      expect(times.endLength).toBeGreaterThanOrEqual(5);
    }
  });

  it('draw everything in the tokens: a new palette restyles the whole set, and the project\'s own tokens win over the package\'s', async () => {
    for (const x of SHOW_PACKAGES) {
      const doc = film(), next = applyOps(doc, (await showOps(doc, doc.root, reg, x.id, fields)).ops).doc;
      expect(colours(next), x.id).toEqual([]);
      expect([next.tokens.accent.value, next.tokens.background.value], x.id).toEqual([x.palette.accent, x.palette.plate]);
    }
    // a project with a brand (a kit gives it a plate) keeps its colours, unless the package's are asked for
    const mine = applyOps(film(), [{ op: 'add', path: '/tokens/plate', value: { type: 'color', value: '#FAFAFA' } }, { op: 'replace', path: '/tokens/accent', value: { type: 'color', value: '#123456' } }]).doc;
    const kept = applyOps(mine, (await showOps(mine, mine.root, reg, 'vlog', fields)).ops).doc;
    expect([kept.tokens.accent.value, kept.tokens.plate.value, kept.tokens.background.value]).toEqual(['#123456', '#FAFAFA', '#0E0F12']);
    expect(applyOps(mine, (await showOps(mine, mine.root, reg, 'vlog', { ...fields, colours: 'package' })).ops).doc.tokens.accent.value).toBe('#FF6F91');
  });

  it('set every word in the project\'s font asset, so replacing its file restyles the set', async () => {
    const doc = applyOps(film(), [{ op: 'add', path: '/assets/brand-font', value: { type: 'font', src: 'fonts/brand.woff2', family: 'Brand' } }]).doc;
    const next = applyOps(doc, (await showOps(doc, doc.root, reg, 'editorial', fields)).ops).doc;
    const texts = Object.values(next.compositions[next.root].layers).filter((l) => l.type === 'text');
    expect(texts.length).toBeGreaterThan(4);
    for (const l of texts) expect((l.props as { font?: string }).font, l.name).toBe('brand-font');
  });

  it('fit a short film by lengthening it, and keep a cut that is given', async () => {
    const doc = film(6), { ops, times } = await showOps(doc, doc.root, reg, 'newsroom', fields);
    expect(applyOps(doc, ops).doc.compositions[doc.root].duration).toBe(times.length);
    expect(times.length).toBeGreaterThan(6);
    expect(showTimes(40, 3, 15).cutAt).toBe(15);
    expect(showTimes(40, 3, 1).cutAt).not.toBe(1);
  });
});
