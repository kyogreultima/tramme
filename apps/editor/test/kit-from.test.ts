// plan F15.3: a kit made from a logo or a picture, or from a web page
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { applyOps, type ToolContext, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';

// a logo: a white ground (60 %), a red mark (25 %) and a dark blue word (15 %), as the picture's pixels
vi.mock('../src/perception.ts', async (load) => {
  const real = await load<typeof import('../src/perception.ts')>();
  const pixels = new Uint8ClampedArray(96 * 96 * 4);
  for (let i = 0; i < 96 * 96; i++) { const [r, g, b] = i < 96 * 96 * 0.6 ? [255, 255, 255] : i < 96 * 96 * 0.85 ? [230, 57, 70] : [29, 53, 87]; pixels.set([r, g, b, 255], i * 4); }
  return { ...real, pictureCanvas: async () => ({ getImageData: () => ({ data: pixels }) }) as unknown as CanvasRenderingContext2D };
});

const { catalogueFont, contrast, kitFromColours, nearestKit, pageBrand, KIT_FROM_TOOLS } = await import('../src/kit-from.ts');
const { editorRegistry } = await import('../src/vocabulary.ts');
const reg = editorRegistry();
const catalogue = JSON.parse(readFileSync(new URL('../data/typefaces.json', import.meta.url), 'utf8'));
const project = () => { const d = newProject({ name: 'K', width: 1920, height: 1080, fps: 30, duration: 6 }).doc; d.assets.logo = { type: 'image', src: 'assets/logo.png' } as never; return d; };
const run = async (doc: TrammeDoc, input: Record<string, unknown>) => {
  const r = await KIT_FROM_TOOLS[0].run(input, { doc, compId: doc.root, time: 0, selection: [], registry: reg, writeFile: async (p: string) => p } as unknown as ToolContext) as { ops: never[]; text: string };
  return { doc: applyOps(doc, r.ops).doc, text: r.text };
};

const PAGE = `<!doctype html><html><head>
<meta name="theme-color" content="#2A9D8F">
<link href="https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;700&family=Inter&display=swap" rel="stylesheet">
<style>:root { --brand-primary: #2A9D8F; } body { background: #FAF7F2; color: #1F2421; font-family: "Inter", system-ui, sans-serif; }
h1 { font-family: 'Playfair Display', serif; color: #E76F51; } .btn { background: #2A9D8F; } .tag { color: #E76F51; }</style></head>
<body><h1>Hello</h1></body></html>`;

describe('a kit made from brand material', () => {
  it('reads a page: its theme colour, background, text, second colour and typefaces', () => {
    const b = pageBrand(PAGE);
    expect(b.colours).toEqual({ plate: '#FAF7F2', ink: '#1F2421', accent: '#2A9D8F', accent2: '#E76F51' });
    expect(b.families.slice(0, 2)).toEqual(['Playfair Display', 'Inter']);
    expect(catalogueFont(b.families, catalogue)).toEqual({ family: 'Playfair Display', url: 'https://cdn.jsdelivr.net/fontsource/fonts/playfair-display:vf@5.3.0/latin-wght-normal.woff2', weight: '400 900' });
    expect(catalogueFont(['Some Private Face'], catalogue)).toBeUndefined();
  });

  it('gives a readable kit in both versions, the rest from the nearest built-in kit', () => {
    for (const c of [{ plate: '#FFFFFF', ink: '#222222', accent: '#E63946' }, { plate: '#0B0B12', ink: '#777777', accent: '#7CFF4F' }, { plate: '#FAF7F2', ink: '#D0D0D0', accent: '#2A9D8F' }]) {
      const k = kitFromColours('Brand', c);
      expect(k.tokens.accent.value).toBe(c.accent);
      expect(contrast(String(k.tokens.plate.value), String(k.tokens.ink.value)), JSON.stringify(c)).toBeGreaterThanOrEqual(7);
      expect(contrast(String(k.other!.plate.value), String(k.other!.ink.value)), JSON.stringify(c)).toBeGreaterThanOrEqual(7);
      const near = nearestKit(c);
      expect(k.tokens.enter).toEqual(near.tokens.enter);
      expect(k.with).toEqual(near.with);
    }
    expect(kitFromColours('B', { plate: '#0B0B12', ink: '#EEEEEE', accent: '#7CFF4F' }).scheme).toBe('dark');
  });

  it('puts a kit from a page on the project, with its typeface', async () => {
    const was = globalThis.fetch, asked: string[] = [];
    // the editor's typeface catalogue, then the font file
    globalThis.fetch = (async (url: string | URL | Request) => { asked.push(String(url)); return String(url).endsWith('catalogue.json') ? new Response(JSON.stringify(catalogue), { status: 200 }) : new Response(new Blob([new Uint8Array([1, 2, 3])]), { status: 200 }); }) as typeof fetch;
    try {
      const { doc, text } = await run(project(), { page: PAGE, name: 'Acme' });
      expect([doc.tokens.plate.value, doc.tokens.accent.value]).toEqual(['#FAF7F2', '#2A9D8F']);
      expect(doc.assets['font-playfair-display']).toMatchObject({ type: 'font', family: 'Playfair Display' });
      expect(text).toMatch(/Acme/);
      expect(asked.at(-1)).toBe('https://cdn.jsdelivr.net/fontsource/fonts/playfair-display:vf@5.3.0/latin-wght-normal.woff2');
    } finally { globalThis.fetch = was; }
  });

  it('puts a kit from a logo on the project: its accent comes from the logo', async () => {
    const { doc } = await run(project(), { asset: 'logo', name: 'Logo', font: false });
    expect(doc.tokens.plate.value).toBe('#FFFFFF');
    expect(doc.tokens.accent.value).toBe('#E63946');
    expect(contrast('#FFFFFF', String(doc.tokens.ink.value))).toBeGreaterThanOrEqual(7);
    const dark = await run(project(), { asset: 'logo', font: false, scheme: 'dark' });
    expect(contrast(String(dark.doc.tokens.plate.value), '#000000')).toBeLessThan(2);
  });

  it('says what it needs', async () => {
    await expect(run(project(), {})).rejects.toThrow(/logo or a picture/);
  });
});
