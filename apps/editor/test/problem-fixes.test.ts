// "Fix" in the problems panel (plan R2.2): offered only when the checks, read again, find the problem gone and
// nothing new for the layer; one step that touches the one layer.
import { describe, expect, it } from 'vitest';
import { applyOps, runChecks, type Layer, type TrammeDoc } from '@tramme/core';
import { builtinRegistry } from '@tramme/nodes';
import { fixCandidates, safeFix } from '../src/problem-fixes.ts';
import { problemsOf } from '../src/problems.ts';

const reg = builtinRegistry();
function doc(layers: Record<string, Partial<Layer>>, background = '#101418'): TrammeDoc {
  return {
    schema: 'tramme/1', meta: { title: 'Fixes' }, tokens: {}, assets: {}, root: 'main',
    compositions: { main: { name: 'Main', width: 1920, height: 1080, fps: 30, duration: 6, background, layers: layers as Record<string, Layer>, order: Object.keys(layers) } },
  } as TrammeDoc;
}
const text = (s: string, props: Record<string, unknown> = {}, extra: Partial<Layer> = {}): Partial<Layer> =>
  ({ type: 'text', transform: { position: [960, 540] }, props: { text: s, size: 72, align: 'center', baseline: 'middle', color: '#ffffff', ...props }, ...extra });
const problemOf = async (d: TrammeDoc, check: string) => problemsOf(await runChecks(d, reg)).find((p) => p.check === check)!;
async function fixed(d: TrammeDoc, check: string, place?: Parameters<typeof fixCandidates>[3]) {
  const p = await problemOf(d, check);
  expect(p, check).toBeTruthy();
  const fix = await safeFix(d, reg, 'main', p, fixCandidates(d, 'main', p, place));
  return { fix, after: fix ? applyOps(d, fix.ops).doc : d };
}

describe('the safe fixes', () => {
  it('writes a text hard to read in the colour opposite its ground', async () => {
    const { fix, after } = await fixed(doc({ t: text('Bienvenue', { color: '#f2f2f2' }) }, '#ffffff'), 'text-contrast');
    expect(fix?.label).toBe('Write the text in near black');
    expect(after.compositions.main.layers.t.props!.color).toBe('#111111');
    expect(problemsOf(await runChecks(after, reg)).some((p) => p.check === 'text-contrast')).toBe(false);
  });

  it('keeps a brief text on screen long enough to be read', async () => {
    const { fix, after } = await fixed(doc({ t: text('Trois mots seulement ici', {}, { in: 1, out: 1.3 }) }), 'text-time');
    expect(fix).toBeTruthy();
    const l = after.compositions.main.layers.t;
    expect((l.out ?? 0) - (l.in ?? 0)).toBeGreaterThanOrEqual(1.5);
  });

  it('shrinks a block that runs past its box', async () => {
    const { fix, after } = await fixed(doc({ t: text('Une offre valable pour tous les nouveaux abonnés jusqu’à la fin du mois', { width: 700, height: 160, size: 72, minSize: 12 }) }), 'text-overflow');
    expect(fix?.label).toBe('Shrink the text to fit its box');
    expect(after.compositions.main.layers.t.props!.fit).toBe('shrink');
  });

  it('moves a text past the safe zone inside it, with the editor placing it', async () => {
    const d = doc({ t: text('Coin', {}, { transform: { position: [60, 540] } }) });
    // a box of 200 x 80 around its position (the editor measures it on the picture)
    const place = {
      box: (id: string) => { const [x, y] = d.compositions.main.layers[id].transform!.position as number[]; return { x: x - 100, y: y - 40, w: 200, h: 80 }; },
      move: (id: string, _t: number, [dx, dy]: [number, number]) => { const [x, y] = d.compositions.main.layers[id].transform!.position as number[]; return [{ op: 'replace' as const, path: `/compositions/main/layers/${id}/transform/position`, value: [x + dx, y + dy] }]; },
    };
    const { fix, after } = await fixed(d, 'safe-zone', place);
    expect(fix?.label).toBe('Move the text inside the safe zone');
    expect((after.compositions.main.layers.t.transform!.position as number[])[0]).toBeGreaterThan(60);
  });

  it('offers nothing when the fix would not hold', async () => {
    // a block far too long for its box at any size it may shrink to: shrinking alone does not fix it
    const d = doc({ t: text('mot '.repeat(400), { width: 300, height: 40, size: 72, minSize: 60 }) });
    const p = await problemOf(d, 'text-overflow');
    expect(await safeFix(d, reg, 'main', p, fixCandidates(d, 'main', p))).toBeNull();
  });
});
