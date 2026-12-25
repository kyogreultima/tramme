// plan F9.1: forty more colour looks, by family, each made of the engine's own effects with every value in its bounds, and no brand's name
import { describe, expect, it } from 'vitest';
import { LOOK_FAMILIES, LOOK_PRESETS } from '../src/colour-looks.ts';
import { EDITOR_PRESETS } from '../src/presets.ts';
import { editorRegistry } from '../src/vocabulary.ts';
import { shelfEntries } from '../src/shelf.ts';

const reg = editorRegistry();

describe('the colour looks of plan F9', () => {
  it('are forty, in the families and counts the plan names, all in the editor presets', () => {
    const count: Record<string, number> = {};
    for (const p of LOOK_PRESETS) count[p.folder!] = (count[p.folder!] ?? 0) + 1;
    expect(count).toEqual({ [LOOK_FAMILIES.film]: 8, [LOOK_FAMILIES.time]: 6, [LOOK_FAMILIES.mood]: 6, [LOOK_FAMILIES.mono]: 4, [LOOK_FAMILIES.retro]: 4, [LOOK_FAMILIES.social]: 4, [LOOK_FAMILIES.fix]: 4, [LOOK_FAMILIES.travel]: 4 });
    const looks = EDITOR_PRESETS.filter((p) => p.name.startsWith('look-'));
    expect(looks).toHaveLength(48);
    expect(new Set(looks.map((p) => p.name)).size).toBe(48);
    expect(new Set(looks.map((p) => p.title)).size).toBe(48);
  });

  it('use only effects the engine has, with known settings inside their bounds', () => {
    const bad: string[] = [];
    for (const p of LOOK_PRESETS) for (const e of p.effects ?? []) {
      if (!reg.hasEffect(e.type)) { bad.push(`${p.name}: ${e.type}`); continue; }
      const schema = reg.effect(e.type).props;
      for (const [k, v] of Object.entries(e.props ?? {})) {
        const s = schema[k] as { type: string; min?: number; max?: number } | undefined;
        if (!s) { bad.push(`${p.name}: ${e.type}.${k} unknown`); continue; }
        if (s.type === 'number' && (typeof v !== 'number' || (s.min !== undefined && v < s.min) || (s.max !== undefined && v > s.max))) bad.push(`${p.name}: ${e.type}.${k} = ${v}`);
        if (s.type === 'vec2' && (!Array.isArray(v) || Math.hypot(v[0], v[1]) > 0.5)) bad.push(`${p.name}: ${e.type}.${k} = ${v}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('carry no brand: no maker, film stock or app is named', () => {
    const brands = /\b(kodak|fuji\w*|portra|velvia|ektar|ektachrome|kodachrome|polaroid|ilford|agfa|cinestill|lomo\w*|instagram|tiktok|vsco|youtube|snapchat|technicolor|super ?8|vhs)\b/i;
    for (const p of LOOK_PRESETS) expect(`${p.title} ${p.description}`, p.name).not.toMatch(brands);
  });

  it('show in the Colours tab of the library, each with its family', () => {
    const entries = shelfEntries(reg).filter((e) => e.category === 'colours');
    for (const p of LOOK_PRESETS) expect(entries.find((e) => e.id === `preset:${p.name}`), p.name).toMatchObject({ group: p.folder, detail: p.description });
  });
});
