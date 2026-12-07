import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ToolContext, ToolOutput } from '@tramme/core';

vi.stubGlobal('window', { matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }), addEventListener: () => {} });
vi.stubGlobal('document', { hidden: true, hasFocus: () => false, documentElement: { dataset: {} }, querySelector: () => null });
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
vi.stubGlobal('addEventListener', () => {});

vi.mock('../src/perception.ts', async (original) => {
  const real = await original<typeof import('../src/perception.ts')>();
  const data = new Uint8ClampedArray(96 * 96 * 4);
  for (let i = 0; i < 96 * 96; i++) data.set(i % 96 < 48 ? [0x09, 0x09, 0x0b, 255] : [0xff, 0x4d, 0x1f, 255], i * 4);
  return { ...real, jpegOf: () => 'data:image/jpeg;base64,ref', canvas: () => ({ c: {}, g: { drawImage() {}, getImageData: () => ({ data }) } }) };
});

import type { MoodboardDirection } from '../src/moodboard.ts';

const confirm = await import('../src/confirm.ts');
const { MOODBOARD_PATH, MOODBOARD_TOOLS, moodboardText, parseMoodboard } = await import('../src/moodboard.ts');

const extractTool = MOODBOARD_TOOLS.find((t) => t.name === 'extract-moodboard')!;
const moodboardTool = MOODBOARD_TOOLS.find((t) => t.name === 'moodboard')!;

const dirs: MoodboardDirection[] = [
  {
    name: 'Obsidian & Vermilion',
    mood: 'Architectural dark studio with sharp signal accents',
    palette: [{ role: 'plate', hex: '#09090B' }, { role: 'ink', hex: '#F3EFE6' }, { role: 'accent', hex: '#FF4D1F' }],
    typography: 'Heavy grotesque display + clean monospace metadata',
    materials: 'Brushed titanium, matte obsidian, optical bloom',
    motion: '60 fps snappy ease.out with whip cuts on 128 BPM',
  },
  {
    name: 'Alabaster Editorial',
    mood: 'Gallery daylight print with kinetic cobalt geometry',
    palette: [{ role: 'plate', hex: '#F4F1EA' }, { role: 'ink', hex: '#14151A' }, { role: 'accent', hex: '#1D4ED8' }],
    typography: 'Editorial italic serif + tight geometric sans',
    materials: 'Cotton paper grain and frosted glass',
    motion: 'Smooth emphasized sweeps and deliberate holds',
  },
];

function ctxOf(written: Map<string, string> = new Map()) {
  const doc = {
    root: 'main',
    compositions: { main: { width: 1920, height: 1080, fps: 60, duration: 15, layers: {}, order: [] } },
    assets: { ref1: { type: 'image', src: 'assets/ref1.png', name: 'Reference 1' } },
    tokens: {},
  };
  const ctx = {
    doc,
    compId: 'main',
    time: 0,
    signal: new AbortController().signal,
    assetUrl: (id: string) => `/assets/${id}`,
    fileUrl: (p: string) => `/files/${p}`,
    readText: async (p: string) => written.get(p) ?? null,
    writeFile: async (p: string, data: string | Blob) => {
      written.set(p, typeof data === 'string' ? data : '');
      return p;
    },
  } as unknown as ToolContext;
  return { ctx, written };
}

beforeEach(() => {
  vi.stubGlobal('createImageBitmap', async () => ({ width: 800, height: 450, close() {} }));
  vi.stubGlobal('fetch', async () => ({ ok: true, blob: async () => new Blob(['img'], { type: 'image/png' }) }));
});
afterEach(() => {
  vi.restoreAllMocks();
  confirm.turnEnds();
});

describe('moodboard exploration & validation', () => {
  it('presents directions to the user and saves validated choice + palette tokens', async () => {
    const { ctx, written } = ctxOf();
    const pending = moodboardTool.run({ directions: dirs }, ctx) as Promise<ToolOutput>;
    await vi.waitFor(() => expect(confirm.question.peek()?.moodboard).toBeTruthy());
    expect(confirm.question.peek()!.moodboard!.directions).toHaveLength(2);
    confirm.question.peek()!.pickMoodboard!({ chosen: 'Alabaster Editorial', notes: 'Make it warmer' });
    const out = await pending;

    const saved = parseMoodboard(written.get(MOODBOARD_PATH))!;
    expect(saved.validated).toBe(true);
    expect(saved.chosen).toBe('Alabaster Editorial');
    expect(saved.userNotes).toBe('Make it warmer');
    expect(moodboardText(saved)).toContain('validated by user (Alabaster Editorial)');
    expect(moodboardText(saved)).toContain('Make it warmer');
    expect(out.ops!.map((o) => o.path)).toEqual(expect.arrayContaining(['/assets/moodboard', '/tokens/plate', '/tokens/ink', '/tokens/accent']));
  });

  it('saves user feedback and asks assistant to explore other directions when declined', async () => {
    const { ctx, written } = ctxOf();
    const pending = moodboardTool.run({ directions: dirs }, ctx) as Promise<ToolOutput>;
    await vi.waitFor(() => expect(confirm.question.peek()?.moodboard).toBeTruthy());
    confirm.question.peek()!.pickMoodboard!({ chosen: null, notes: 'Too dark, try emerald neon' });
    const out = await pending;

    const saved = parseMoodboard(written.get(MOODBOARD_PATH))!;
    expect(saved.validated).toBe(false);
    expect(saved.userNotes).toBe('Too dark, try emerald neon');
    expect(out.text).toContain('Too dark, try emerald neon');
    expect(out.ops).toHaveLength(1);
  });

  it('auto-selects recommended direction when running unattended (alone)', async () => {
    const { ctx, written } = ctxOf();
    confirm.turnBegins(true);
    const out = await (moodboardTool.run({ directions: dirs, chosen: 'Alabaster Editorial' }, ctx) as Promise<ToolOutput>);
    const saved = parseMoodboard(written.get(MOODBOARD_PATH))!;
    expect(saved.validated).toBe(true);
    expect(saved.chosen).toBe('Alabaster Editorial');
    expect(out.text).toContain('Alabaster Editorial');
  });

  it('extracts colour DNA and preview frames from reference images', async () => {
    const { ctx } = ctxOf();
    const out = await (extractTool.run({ assets: ['ref1'], notes: 'Like this contrast' }, ctx) as Promise<ToolOutput>);
    expect(out.text).toContain('ref1 (image)');
    expect(out.text).toContain('Like this contrast');
    expect(out.images).toHaveLength(1);
    expect(out.images![0].url).toBe('data:image/jpeg;base64,ref');
  });
});
