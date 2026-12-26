// Colour looks (plan F9): forty more grades, by family, each a stack of the engine's own effects (a grade,
// sometimes a film texture or a vignette) whose every value stays the person's to change. No name belongs to a
// brand: a film stock is named by what it does, not by who made it.

import type { PresetType } from '@tramme/core';
import { m } from './i18n/index.ts';

/** a colour wheel's push: toward a hue (degrees on the wheel: orange 30, yellow 60, green 130, teal 190, blue 225, magenta 320), this far */
const w = (hue: number, r: number): [number, number] => [+(r * Math.cos((hue * Math.PI) / 180)).toFixed(3), +(r * Math.sin((hue * Math.PI) / 180)).toFixed(3)];
type Fx = { type: string; props: Record<string, unknown> };
const grade = (props: Record<string, unknown>): Fx => ({ type: 'fx.grade', props });
const film = (halation: number, bloom: number, grain: number, grainSize?: number): Fx => ({ type: 'fx.film', props: { halation, bloom, grain, ...(grainSize ? { grainSize } : {}) } });
const vignette = (amount: number): Fx => ({ type: 'fx.vignette', props: { amount } });

/** the families, in the order the library shows them */
export const LOOK_FAMILIES = {
  film: m('looks.film'), time: m('looks.time'), mood: m('looks.mood'), mono: m('looks.mono'),
  retro: m('looks.retro'), social: m('looks.social'), fix: m('looks.fix'), travel: m('looks.travel'),
} as const;

type Row = [name: string, title: string, description: string, effects: Fx[]];
const ROWS: Record<keyof typeof LOOK_FAMILIES, Row[]> = {
  film: [
    ['look-portrait-film', 'Portrait film', 'a negative made for faces: warm, forgiving skin, gentle contrast and fine grain', [grade({ temperature: 0.12, contrast: -0.08, highlights: -0.2, shadows: 0.12, saturation: -0.08, vibrance: 0.1, highlightsColor: w(35, 0.08) }), film(0.15, 0.08, 0.2)]],
    ['look-slide-film', 'Slide film', 'a transparency: deep blacks, strong contrast, rich and saturated colours', [grade({ contrast: 0.3, blacks: -0.15, saturation: 0.25, vibrance: 0.15, highlights: -0.1, shadowsColor: w(225, 0.06) }), film(0.1, 0.05, 0.15)]],
    ['look-cinema-print', 'Cinema print', 'a film print in a theatre: cool shadows, warm lights, a red glow around the brightest edges', [grade({ contrast: 0.18, saturation: -0.08, shadowsColor: w(200, 0.18), highlightsColor: w(35, 0.12), fade: 0.08 }), film(0.5, 0.12, 0.25)]],
    ['look-cross-processed', 'Cross-processed', 'film developed in the wrong bath: cyan shadows, yellow lights, hard contrast', [grade({ contrast: 0.35, saturation: 0.2, shadowsColor: w(195, 0.3), highlightsColor: w(65, 0.28), tint: -0.1 }), film(0.15, 0.05, 0.3)]],
    ['look-expired-film', 'Expired film', 'a roll kept too long: faded, a magenta cast, soft lights and coarse grain', [grade({ fade: 0.35, contrast: -0.1, saturation: -0.2, tint: 0.18, highlightsColor: w(340, 0.12), shadowsColor: w(250, 0.08) }), film(0.3, 0.15, 0.55, 2.2)]],
    ['look-instant-photo', 'Instant photo', 'a square print from an instant camera: lifted blacks, green shadows, creamy lights', [grade({ fade: 0.3, contrast: -0.05, temperature: 0.12, saturation: -0.15, shadowsColor: w(150, 0.15), highlightsColor: w(50, 0.12) }), vignette(0.2)]],
    ['look-fast-film', 'Fast film', 'a film for low light: heavy grain, muted colours, open shadows', [grade({ saturation: -0.3, shadows: 0.2, contrast: 0.05, clarity: -0.1 }), film(0.2, 0.1, 0.8, 2.5)]],
    ['look-daylight-negative', 'Daylight negative', 'an everyday colour negative: natural, slightly pastel, cool in the shadows', [grade({ contrast: -0.05, highlights: -0.15, saturation: -0.05, vibrance: 0.08, shadowsColor: w(215, 0.08), highlightsColor: w(45, 0.05) }), film(0.1, 0.05, 0.2)]],
  ],
  time: [
    ['look-spring', 'Springtime', 'fresh and light: soft greens, clean whites, a touch of pink in the lights', [grade({ exposure: 0.1, contrast: -0.05, vibrance: 0.2, tint: -0.04, midtonesColor: w(120, 0.06), highlightsColor: w(345, 0.06) })]],
    ['look-summer', 'Summer', 'a bright summer day: warm, saturated, bright with blue skies kept', [grade({ temperature: 0.2, exposure: 0.1, contrast: 0.12, vibrance: 0.3, saturation: 0.08, highlights: -0.15 })]],
    ['look-autumn', 'Autumn', 'leaves turning: oranges and reds pushed, greens pulled toward gold', [grade({ temperature: 0.25, saturation: 0.05, vibrance: 0.15, midtonesColor: w(30, 0.15), shadowsColor: w(15, 0.08), contrast: 0.1 })]],
    ['look-winter', 'Winter', 'a cold clear day: blue whites, quiet colours, crisp contrast', [grade({ temperature: -0.3, saturation: -0.25, contrast: 0.1, highlights: -0.1, highlightsColor: w(220, 0.08), clarity: 0.1 })]],
    ['look-dawn', 'Dawn', 'first light: soft pink and lilac in the lights, cool blue shadows', [grade({ exposure: -0.1, contrast: -0.08, highlightsColor: w(330, 0.15), shadowsColor: w(230, 0.15), saturation: -0.05 }), vignette(0.15)]],
    ['look-blue-hour', 'Blue hour', 'just after sunset: a deep blue cast, the lights warm against it', [grade({ temperature: -0.35, exposure: -0.25, contrast: 0.1, shadowsColor: w(225, 0.2), highlightsColor: w(40, 0.15), saturation: 0.05 })]],
  ],
  mood: [
    ['look-dreamy', 'Dreamy', 'soft and hazy: glowing lights, lifted shadows, pastel colours', [grade({ dehaze: -0.3, contrast: -0.2, fade: 0.15, saturation: -0.1, highlightsColor: w(330, 0.08) }), film(0.2, 0.45, 0.1)]],
    ['look-moody', 'Moody', 'dark and heavy: deep shadows, muted colours, a cold green cast', [grade({ exposure: -0.3, contrast: 0.25, saturation: -0.3, shadowsColor: w(170, 0.15), highlights: -0.2 }), vignette(0.35)]],
    ['look-joyful', 'Joyful', 'bright and cheerful: clean lights, lively colours, warm skin', [grade({ exposure: 0.15, shadows: 0.15, vibrance: 0.35, saturation: 0.1, temperature: 0.08, contrast: 0.05 })]],
    ['look-tense', 'Tense', 'on edge: a sickly green-yellow, hard contrast, crushed blacks', [grade({ contrast: 0.35, blacks: -0.2, saturation: -0.2, tint: -0.15, midtonesColor: w(85, 0.12), clarity: 0.2 }), vignette(0.3)]],
    ['look-calm', 'Calm', 'quiet and even: soft contrast, gentle cool tones, nothing loud', [grade({ contrast: -0.15, saturation: -0.15, temperature: -0.08, highlights: -0.15, shadows: 0.1, midtonesColor: w(200, 0.05) })]],
    ['look-nostalgic', 'Nostalgic', 'a memory: warm and faded, soft lights, the edges darker', [grade({ temperature: 0.2, fade: 0.25, saturation: -0.2, contrast: -0.05, highlightsColor: w(45, 0.1) }), film(0.25, 0.15, 0.3), vignette(0.3)]],
  ],
  mono: [
    ['look-soft-grey', 'Soft grey', 'a gentle black and white: open shadows, soft contrast, smooth greys', [grade({ saturation: -1, contrast: -0.15, shadows: 0.15, highlights: -0.15 })]],
    ['look-noir', 'Noir', 'a hard black and white: deep blacks, bright whites, dark edges', [grade({ saturation: -1, contrast: 0.45, blacks: -0.25, whites: 0.15, clarity: 0.2 }), vignette(0.4)]],
    ['look-silver-grain', 'Silver grain', 'a black and white film: rich greys and visible grain', [grade({ saturation: -1, contrast: 0.2, clarity: 0.1 }), film(0, 0.05, 0.6, 2)]],
    ['look-warm-toned', 'Warm toned', 'a toned print: black and white turned to warm brown in the shadows and cream in the lights', [grade({ saturation: -1, contrast: 0.1, fade: 0.1, shadowsColor: w(30, 0.25), highlightsColor: w(55, 0.12) })]],
  ],
  retro: [
    ['look-seventies', 'Seventies', 'the colours of the 1970s: warm browns and oranges, faded greens, soft grain', [grade({ temperature: 0.3, fade: 0.2, saturation: -0.1, midtonesColor: w(35, 0.12), shadowsColor: w(110, 0.08), contrast: -0.05 }), film(0.2, 0.1, 0.35)]],
    ['look-nineties', 'Nineties', 'a 1990s print: punchy contrast, a slight green cast, flash-lit colours', [grade({ contrast: 0.2, saturation: 0.1, tint: -0.08, shadowsColor: w(160, 0.1), highlights: 0.05 }), film(0.1, 0.05, 0.25)]],
    ['look-videotape', 'Videotape', 'a home videotape: washed colours, a magenta and cyan cast, soft detail and noise', [grade({ fade: 0.2, contrast: -0.1, saturation: -0.15, texture: -0.5, clarity: -0.4, tint: 0.1, shadowsColor: w(200, 0.12), highlightsColor: w(320, 0.1) }), film(0.05, 0.2, 0.5, 1)]],
    ['look-small-film', 'Small-gauge film', 'a home movie on small film: warm, contrasty, heavy grain and a dark edge', [grade({ temperature: 0.25, contrast: 0.2, saturation: 0.05, fade: 0.1, highlightsColor: w(40, 0.12) }), film(0.35, 0.15, 0.9, 3), vignette(0.45)]],
  ],
  social: [
    ['look-bright-airy', 'Bright and airy', 'light and clean: lifted exposure, soft shadows, pastel colours', [grade({ exposure: 0.3, shadows: 0.25, contrast: -0.15, saturation: -0.1, vibrance: 0.1, temperature: 0.05 })]],
    ['look-bold-pop', 'Bold pop', 'colours that jump out of a feed: strong saturation, punchy contrast, clear detail', [grade({ contrast: 0.25, saturation: 0.3, vibrance: 0.2, clarity: 0.2, highlights: -0.1 })]],
    ['look-earthy', 'Earthy', 'muted and natural: browns and olives, low saturation, warm shadows', [grade({ saturation: -0.3, temperature: 0.12, contrast: 0.05, shadowsColor: w(30, 0.1), midtonesColor: w(80, 0.06), fade: 0.1 })]],
    ['look-clean-cool', 'Clean and cool', 'crisp and modern: neutral whites, cool shadows, clear detail', [grade({ temperature: -0.12, contrast: 0.12, clarity: 0.15, saturation: -0.05, shadowsColor: w(210, 0.08) })]],
  ],
  fix: [
    ['look-fix-dark', 'Fix underexposed', 'a clip shot too dark: brighter, the shadows opened, the lights kept', [grade({ exposure: 0.8, shadows: 0.35, highlights: -0.3, blacks: 0.05, vibrance: 0.1 })]],
    ['look-fix-yellow', 'Fix too yellow', 'a clip under warm indoor light: the yellow cast taken out', [grade({ temperature: -0.45, tint: 0.05, vibrance: 0.05 })]],
    ['look-fix-blue', 'Fix too blue', 'a clip in shade or on a cloudy day: the blue cast taken out', [grade({ temperature: 0.4, tint: 0.03 })]],
    ['look-fix-dull', 'Fix dull', 'a flat, grey clip: contrast, clarity and colour brought back', [grade({ contrast: 0.25, dehaze: 0.25, clarity: 0.2, vibrance: 0.3, blacks: -0.1 })]],
  ],
  travel: [
    ['look-tropical', 'Tropical', 'sea and palms: turquoise water, lush greens, warm sun', [grade({ vibrance: 0.35, temperature: 0.1, contrast: 0.1, midtonesColor: w(175, 0.08), highlights: -0.15 })]],
    ['look-desert', 'Desert', 'sand and heat: warm oranges, bleached lights, dusty contrast', [grade({ temperature: 0.4, saturation: -0.05, highlights: -0.2, contrast: 0.15, dehaze: -0.1, midtonesColor: w(35, 0.12) })]],
    ['look-nordic', 'Nordic', 'a northern landscape: cool, quiet colours, soft light, clear air', [grade({ temperature: -0.2, saturation: -0.25, contrast: 0.05, dehaze: 0.1, highlights: -0.15, shadowsColor: w(200, 0.08) })]],
    ['look-city-night', 'City night', 'streets after dark: teal shadows, neon magenta and amber lights, deep blacks', [grade({ exposure: -0.15, contrast: 0.25, blacks: -0.1, saturation: 0.15, shadowsColor: w(195, 0.2), highlightsColor: w(330, 0.12) }), film(0.35, 0.2, 0.15)]],
  ],
};

/** the forty looks, each in its family (its folder), in the order the library shows them */
export const LOOK_PRESETS: PresetType[] = (Object.entries(ROWS) as [keyof typeof LOOK_FAMILIES, Row[]][]).flatMap(([family, rows]) =>
  rows.map(([name, title, description, effects]): PresetType => ({ name, title, description, category: m('panel.colourLooks'), folder: LOOK_FAMILIES[family], effects })));
