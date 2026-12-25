// The words of a caption set apart (plan I8): the said word filling, underlined, bolder or alone; key words, words
// already said and each speaker in their colours; an emoji over a word; words coming in by a text animation; and
// the caption moving off a face.

import { describe, expect, it } from 'vitest';
import { captions } from '../src/captions.ts';

type Call = { m: string; a: unknown[]; fill: unknown; font: string; alpha: number };
function recorder() {
  const calls: Call[] = [];
  const st = { fillStyle: '#000' as unknown, font: '', globalAlpha: 1, strokeStyle: '', lineWidth: 1, lineJoin: '', textBaseline: '', textAlign: '' };
  const stack: typeof st[] = [];
  const ctx = new Proxy(st as Record<string, unknown>, {
    get(target, k: string) {
      if (k in target) return target[k];
      if (k === 'measureText') return (s: string) => ({ width: [...s].length * 40 });
      if (k === 'save') return () => stack.push({ ...st });
      if (k === 'restore') return () => Object.assign(st, stack.pop());
      return (...a: unknown[]) => calls.push({ m: k, a, fill: st.fillStyle, font: st.font, alpha: st.globalAlpha });
    },
    set(target, k: string, v) { target[k] = v; return true; },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

const transcript = { version: 1, duration: 9, language: 'fr', words: [{ w: 'Le', s: 0, e: 0.3, speaker: 'A' }, { w: 'feu', s: 0.3, e: 0.8, speaker: 'A' }, { w: 'brûle', s: 0.8, e: 1.4, speaker: 'B' }, { w: 'en', s: 1.4, e: 1.6, speaker: 'B' }] };
const defaults = Object.fromEntries(Object.entries(captions.props).map(([k, d]) => [k, (d as { default: unknown }).default]));
function draw(props: Record<string, unknown>, t: number, assets: Record<string, unknown> = {}, layers: Record<string, unknown> = {}) {
  const { ctx, calls } = recorder();
  const host = { t, layerIn: 0, layerId: 'c', height: 1000, width: 1000, asset: (id: string) => { if (id === 'tr') return transcript; if (id in assets) return assets[id]; throw new Error('no ' + id); }, layer: (id: string) => (layers[id] ?? null) } as never;
  captions.render.canvas2d!(ctx, { ...defaults, transcript: 'tr', maxWords: 4, maxChars: 40, animation: 'none', ...props } as never, host);
  return calls;
}
const texts = (calls: Call[]) => calls.filter((c) => c.m === 'fillText').map((c) => [c.a[0], c.fill]);

describe('caption highlights (plan I8)', () => {
  it('fills the said word as it is said, the words before it filled', () => {
    const c = draw({ highlight: 'fill', activeColor: '#FF0000', color: '#FFFFFF' }, 1.1);
    const t = texts(c);
    expect(t).toContainEqual(['feu', '#FF0000']);
    // the word being said: drawn plain, then its share in the accent colour inside a clip
    expect(t.filter((x) => x[0] === 'brûle').map((x) => x[1])).toEqual(['#FFFFFF', '#FF0000']);
    const clip = c.find((x) => x.m === 'rect')!.a as number[];
    expect(clip[2]).toBeGreaterThan(0.3 * 200); expect(clip[2]).toBeLessThan(0.7 * 230);
    expect(t).toContainEqual(['en', '#FFFFFF']);
  });
  it('underlines it, sets it bolder, or shows it alone', () => {
    const u = draw({ highlight: 'underline', activeColor: '#00FF00' }, 0.5);
    expect(u.some((x) => x.m === 'fillRect' && x.fill === '#00FF00')).toBe(true);
    const b = draw({ highlight: 'bold', weight: 600 }, 0.5);
    expect(b.find((x) => x.m === 'fillText' && x.a[0] === 'feu')!.font).toMatch(/^900 /);
    expect(b.find((x) => x.m === 'fillText' && x.a[0] === 'Le')!.font).toMatch(/^600 /);
    const one = draw({ highlight: 'one-word' }, 0.5);
    expect(texts(one).map((x) => x[0])).toEqual(['feu']);
  });
  it('colours key words, words said and speakers', () => {
    expect(texts(draw({ highlight: 'none', keywords: 'Brûle', keywordColor: '#FFC857' }, 0.1))).toContainEqual(['brûle', '#FFC857']);
    expect(texts(draw({ highlight: 'none', saidColor: '#888888' }, 1.0))).toContainEqual(['feu', '#888888']);
    const sp = texts(draw({ highlight: 'none', speakerColors: '#111111, #222222' }, 0.1));
    expect(sp).toContainEqual(['Le', '#111111']);
    expect(sp).toContainEqual(['en', '#222222']);
  });
  it('shows a word\'s emoji while it is said', () => {
    expect(texts(draw({ emojis: { feu: '🔥' } }, 0.5)).map((x) => x[0])).toContain('🔥');
    expect(texts(draw({ emojis: { feu: '🔥' } }, 1.0)).map((x) => x[0])).not.toContain('🔥');
  });
  it('brings the words in by a text animation, then leaves them at rest', () => {
    const early = texts(draw({ highlight: 'none', wordAnimation: 'fade-letters' }, 0.05)).length;
    const late = texts(draw({ highlight: 'none', wordAnimation: 'fade-letters' }, 1.5)).length;
    expect(early).toBeLessThan(late);
    expect(late).toBe(4);
  });
  it('moves off a face of the followed video', () => {
    const subjects = { version: 1, kind: 'subjects', width: 1, height: 1, frames: [{ t: 0, boxes: [{ x: 0.3, y: 0.7, w: 0.4, h: 0.3, label: 'person', score: 1 }] }] };
    const layers = { v: { props: { video: 'clip' }, transform: { position: [500, 500], anchor: [0, 0], scale: [1, 1], rotation: 0, opacity: 1 }, in: 0, out: 9 }, c: { props: {}, transform: { position: [500, 820], anchor: [0, 0], scale: [1, 1], rotation: 0, opacity: 1 }, in: 0, out: 9 } };
    const moved = draw({ avoidFaces: true, follow: 'v' }, 0.5, { 'subjects-clip': subjects }, layers).find((x) => x.m === 'translate')!.a as number[];
    expect(moved[1]).toBeLessThan(-400);
    const still = draw({ avoidFaces: false, follow: 'v' }, 0.5, { 'subjects-clip': subjects }, layers).find((x) => x.m === 'translate')!.a as number[];
    expect(still[1]).toBe(0);
  });
});

describe('a translation under the captions (plan I9)', () => {
  it('shows the line of the group being said, smaller, under the words', () => {
    const tr = { version: 1, duration: 2, language: 'en', words: [{ w: 'The fire burns', s: 0, e: 1.6 }] };
    const c = draw({ translation: 'en', translationColor: '#AAAAAA', translationSize: 0.5 }, 0.5, { en: tr });
    const line = c.find((x) => x.m === 'fillText' && x.a[0] === 'The fire burns')!;
    expect(line.fill).toBe('#AAAAAA');
    expect(line.font).toMatch(/ 36px /);
    expect(texts(draw({ translation: 'en' }, 1.8, { en: tr })).map((x) => x[0])).not.toContain('The fire burns');
  });
});
