// The checks of the ten defects (plan R10, docs/ten-defects.md): each one's bad example is found, its good one is not.
import { describe, expect, it } from 'vitest';
import { BUILTIN_CHECKS, accentHue, runChecks, type Layer, type TrammeDoc } from '../src/index.ts';
import { builtinRegistry } from '@tramme/nodes';

const reg = builtinRegistry();
const film = (layers: Record<string, Partial<Layer>>, duration = 6): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 'x' }, tokens: {}, assets: { a: { type: 'font', family: 'Inter', src: 'a.woff2' }, b: { type: 'font', family: 'Lora', src: 'b.woff2' }, c: { type: 'font', family: 'Mono', src: 'c.woff2' } }, root: 'main',
  compositions: { main: { name: 'Main', width: 1280, height: 720, fps: 30, duration, background: '#101010', order: Object.keys(layers), layers: layers as Record<string, Layer> } },
} as unknown as TrammeDoc);
const text = (o: Record<string, unknown> = {}, extra: Partial<Layer> = {}) => ({ type: 'text', transform: { position: [640, 360] }, props: { text: 'Bonjour', size: 64, color: '#ffffff', ...o }, ...extra } as Partial<Layer>);
const found = async (doc: TrammeDoc, check: string) => (await runChecks(doc, reg, 'main', { only: [check] })).filter((i) => i.check === check);

describe('the ten defects, measured', () => {
  it('are all checks of the registry', () => {
    const names = BUILTIN_CHECKS.map((c) => c.name);
    for (const n of ['empty-frame', 'flat-plate', 'same-entrance', 'type-sprawl', 'palette-sprawl']) expect(names).toContain(n);
  });
  it('an empty frame', async () => {
    expect(await found(film({ t: text({}, { in: 2.5 }) }), 'empty-frame')).toHaveLength(1);
    expect(await found(film({ t: text({}, { in: 0.5 }) }), 'empty-frame')).toHaveLength(0);
  });
  it('a flat plate', async () => {
    expect(await found(film({ t: text() }), 'flat-plate')).toHaveLength(1);
    const lit = film({ bg: { type: 'shape.rect', transform: { position: [640, 360] }, props: { size: [1280, 720], fill: { type: 'linear', from: [-640, -360], to: [640, 360], stops: [[0, '#101040'], [1, '#401010']] } } } as Partial<Layer>, t: text() });
    expect(await found(lit, 'flat-plate')).toHaveLength(0);
  });
  it('the same entrance on every layer', async () => {
    const enter = (kind: string, i: number) => text({ text: `w${i}` }, { transform: { position: { $v: [200 + i * 200, 360], $mod: [{ type: 'motion', role: 'in', kind, duration: 0.5 }] } } as unknown as Layer['transform'] });
    expect(await found(film(Object.fromEntries([0, 1, 2, 3].map((i) => [`w${i}`, enter('rise', i)]))), 'same-entrance')).toHaveLength(1);
    expect(await found(film(Object.fromEntries(['rise', 'fade', 'rise', 'wipe'].map((k, i) => [`w${i}`, enter(k, i)]))), 'same-entrance')).toHaveLength(0);
  });
  it('type that sprawls', async () => {
    const sprawl = film({ a: text({ font: 'a' }), b: text({ font: 'b', size: 30 }), c: text({ font: 'c', size: 120 }) });
    expect((await found(sprawl, 'type-sprawl')).map((i) => i.message)).toEqual([expect.stringMatching(/^3 typefaces \(Inter, Lora, Mono\)/)]);
    const sizes = film(Object.fromEntries([24, 36, 48, 64, 96].map((s) => [`s${s}`, text({ font: 'a', size: s })])));
    expect((await found(sizes, 'type-sprawl')).map((i) => i.message)).toEqual([expect.stringMatching(/^5 sizes of type at once/)]);
    // sizes within 15 % read as one
    expect(await found(film(Object.fromEntries([60, 64, 68, 96, 24].map((s) => [`s${s}`, text({ font: 'a', size: s })]))), 'type-sprawl')).toHaveLength(0);
    expect(await found(film({ a: text({ font: 'a' }), b: text({ font: 'b', size: 32 }) }), 'type-sprawl')).toHaveLength(0);
  });
  it('a palette that sprawls', async () => {
    expect(accentHue('#ffffff')).toBe(null);
    expect(accentHue('#ff0000')).toBe(0);
    const loud = film({ a: text({ color: '#ff3355' }), b: text({ color: '#33aaff' }), c: text({ color: '#22cc55' }) });
    expect(await found(loud, 'palette-sprawl')).toHaveLength(1);
    expect(await found(film({ a: text({ color: '#ff3355' }), b: text({ color: '#eeeeee' }), c: text({ color: '#222222' }) }), 'palette-sprawl')).toHaveLength(0);
  });
});

describe('the list of the ten defects', () => {
  it('names only checks of the registry', async () => {
    const fs = await import('node:fs'), path = await import('node:path');
    const doc = fs.readFileSync(path.join(import.meta.dirname, '../../../docs/ten-defects.md'), 'utf8');
    const rows = doc.split('\n').filter((l) => /^\| \d+ \|/.test(l));
    expect(rows).toHaveLength(10);
    const names = new Set(BUILTIN_CHECKS.map((c) => c.name));
    for (const row of rows) {
      const rule = row.split('|')[3];
      const ids = [...rule.matchAll(/`([a-z-]+)`/g)].map((m) => m[1]);
      expect(ids.length, row).toBeGreaterThan(0);
      for (const id of ids) expect(names.has(id), id).toBe(true);
    }
  });
});
