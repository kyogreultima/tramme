// The extrude pack's type tables, converted from the fontTools dump
// (scripts/packs/extrude_glyphs.py writes it) through the SVG reader: each
// glyph's outline as PathValues on the font's units (y up), with its advance,
// its bounds and the face's kerning. Writes plugins/extrude/<face>.json.
//
//   node scripts/packs/extrude.ts

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parsePathData } from '../../packages/interop/src/svg.ts';

interface RawFace { name: string; upem: number; ascent: number; descent: number; glyphs: Record<string, { adv: number; d: string; bounds: number[] }>; kern: Record<string, number> }
const raw = JSON.parse(readFileSync(join(import.meta.dirname, 'extrude-glyphs-raw.json'), 'utf8')) as Record<string, RawFace>;
const dir = join(import.meta.dirname, '../../plugins/extrude');
mkdirSync(dir, { recursive: true });
for (const [key, face] of Object.entries(raw)) {
  const glyphs: Record<string, { adv: number; bounds: number[]; v: unknown[] }> = {};
  for (const [ch, g] of Object.entries(face.glyphs)) glyphs[ch] = { adv: g.adv, bounds: g.bounds, v: g.d ? parsePathData(g.d) : [] };
  writeFileSync(join(dir, `${key}.json`), JSON.stringify({ name: face.name, upem: face.upem, ascent: face.ascent, descent: face.descent, glyphs, kern: face.kern }));
  console.log(`${face.name}: ${Object.keys(glyphs).length} glyphs -> plugins/extrude/${key}.json`);
}
