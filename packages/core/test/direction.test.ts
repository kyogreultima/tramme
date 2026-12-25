import { describe, expect, it } from 'vitest';
import { layoutDirection, mirrorCanvas, mirroredLayer, physicalAlign, startsRtl, textDirection } from '../src/index.ts';

describe('writing from right to left (plan I11)', () => {
  it('tells the way a text runs, by its letters, then by the language', () => {
    expect(textDirection('auto', 'مرحبا بكم')).toBe('rtl');
    expect(textDirection('auto', '123 שלום')).toBe('rtl');
    expect(textDirection('auto', 'Hello')).toBe('ltr');
    expect(textDirection('auto', '123', 'ar')).toBe('rtl');
    expect(textDirection('ltr', 'مرحبا')).toBe('ltr');
    expect(startsRtl('« سلام »')).toBe(true);
    expect(layoutDirection('auto', 'he-IL')).toBe('rtl');
    expect(layoutDirection('auto', 'fr')).toBe('ltr');
  });
  it('makes start and end left or right', () => {
    expect(physicalAlign('start', 'rtl')).toBe('right');
    expect(physicalAlign('end', 'rtl')).toBe('left');
    expect(physicalAlign('start', 'ltr')).toBe('left');
    expect(physicalAlign('center', 'rtl')).toBe('center');
  });
  it('draws in a mirror, writing kept the right way round', () => {
    const calls: unknown[][] = [];
    const ctx = { textAlign: 'left', translate: (...a: unknown[]) => calls.push(['translate', ...a]), scale: (...a: unknown[]) => calls.push(['scale', ...a]), save: () => calls.push(['save']), restore: () => calls.push(['restore']), fillText: function (this: { textAlign: string }, s: string, x: number, y: number) { calls.push(['fillText', s, x, y, this.textAlign]); }, fillRect: (...a: unknown[]) => calls.push(['fillRect', ...a]) } as unknown as CanvasRenderingContext2D;
    const m = mirrorCanvas(ctx, 100);
    m.fillRect(10, 0, 20, 20);
    m.fillText('hi', 30, 5);
    // the whole flipped around x = 100; a text drawn at its anchor, unflipped, its alignment swapped
    expect(calls.slice(0, 2)).toEqual([['translate', 200, 0], ['scale', -1, 1]]);
    expect(calls).toContainEqual(['fillRect', 10, 0, 20, 20]);
    const i = calls.findIndex((c) => c[0] === 'fillText');
    expect(calls.slice(i - 3, i + 2)).toEqual([['save'], ['translate', 30, 5], ['scale', -1, 1], ['fillText', 'hi', 0, 0, 'right'], ['restore']]);
    expect(ctx.textAlign).toBe('left');
  });
  it('keeps a picture\'s face in its mirrored box', () => {
    const calls: unknown[][] = [];
    const ctx = { translate: (...a: unknown[]) => calls.push(['translate', ...a]), scale: (...a: unknown[]) => calls.push(['scale', ...a]), save: () => calls.push(['save']), restore: () => calls.push(['restore']), drawImage: (...a: unknown[]) => calls.push(['drawImage', ...a.slice(1)]) } as unknown as CanvasRenderingContext2D;
    const img = { width: 8, height: 4 } as unknown as CanvasImageSource;
    mirrorCanvas(ctx, 0).drawImage(img, 10, 2);
    expect(calls.slice(2)).toEqual([['save'], ['translate', 18, 0], ['scale', -1, 1], ['drawImage', 0, 2, 8, 4], ['restore']]);
  });
  it('lays a layer out for the other side', () => {
    const l = mirroredLayer({
      type: 'text', transform: { position: { $k: [{ t: 0, v: [100, 50] }, { t: 1, v: [300, 50] }] }, anchor: [-20, 4], rotation: 10 },
      props: { align: 'left', fill: { type: 'linear', from: [-50, 0], to: [50, 0] }, path: { v: [[1, 2], [3, 4]], closed: false } },
      effects: [{ id: 's', type: 'fx.shadow', props: { offset: [6, 8] } }],
    }, 1000);
    expect(l.transform).toEqual({ position: { $k: [{ t: 0, v: [900, 50] }, { t: 1, v: [700, 50] }] }, anchor: [20, 4], rotation: -10 });
    expect(l.props).toEqual({ align: 'right', fill: { type: 'linear', from: [50, 0], to: [-50, 0] }, path: { v: [[-1, 2], [-3, 4]], closed: false } });
    expect(l.effects).toEqual([{ id: 's', type: 'fx.shadow', props: { offset: [-6, 8] } }]);
    expect(mirroredLayer({ type: 'text', transform: { position: [0, 3] }, props: { align: 'center' } })).toEqual({ type: 'text', transform: { position: [0, 3] }, props: { align: 'center' } });
  });
});
