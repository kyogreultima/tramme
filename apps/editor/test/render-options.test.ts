// Every renderer the editor opens draws the same way (render-options.ts): the export is the preview.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { editorRenderer } from '../src/render-options.ts';

describe('the editor\'s renderers', () => {
  it('draw the layers on the graphics card, with the plugins as the sandbox declares them', () => {
    expect(editorRenderer(false, 'main')).toMatchObject({ compId: 'main', raster: 'gpu', sandboxModules: false });
    expect(editorRenderer(true)).toMatchObject({ raster: 'gpu', sandboxModules: true, pluginModule: undefined });
    expect(editorRenderer(true).sandboxDeclarations).toBeTypeOf('function');
  });

  it('are all opened with those options: the preview, its stills and the export', () => {
    for (const file of ['preview.ts', 'frames.ts', 'webexport.ts']) {
      const text = fs.readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
      const opens = text.split('\n').filter((l) => l.includes('Renderer.open('));
      expect(opens.length, file).toBeGreaterThan(0);
      for (const line of opens) expect(line, `${file} opens a renderer with the editor's options`).toMatch(/editorRenderer\(/);
    }
  });
});
