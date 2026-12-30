// A kit made from a brand's own material (plan F15.3): a logo or a picture, or a web page. Its colours are read
// (the picture's main colours, or the page's theme colour, background, text and most used colours), its typeface
// too for a page (the families it names, found in the typeface catalogue), and the rest comes from the built-in kit
// whose look is closest to those colours: its curves and pace, its companions, its font when the material names
// none. The kit gets both versions, its ink always reading on its plate, and is put on the project as a kit is.

import type { KitType, Token, ToolType } from '@tramme/core';
import { t } from './i18n/index.ts';
import { hex, paletteOf, pictureCanvas } from './perception.ts';
import { BUILTIN_KITS, kitApply } from './recipes.ts';
import { loadCatalogue, type Catalogue } from './typefaces/catalogue.ts';
import { FONTSOURCE_PIN, fontFiles } from './typefaces/files.ts';
import { ToolError } from '@tramme/core';

type RGB = [number, number, number];
const rgbOf = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
const lin = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
export const luminance = (h: string) => { const [r, g, b] = rgbOf(h); return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); };
export const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

/** hue (0..360), saturation and lightness (0..1) of a colour */
function hsl(h: string): [number, number, number] {
  const [r, g, b] = rgbOf(h).map((v) => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1)), hue = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(hue * 60 + 360) % 360, s, l];
}
function fromHsl(hue: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((hue / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = hue < 60 ? [c, x, 0] : hue < 120 ? [x, c, 0] : hue < 180 ? [0, c, x] : hue < 240 ? [0, x, c] : hue < 300 ? [x, 0, c] : [c, 0, x];
  return hex([r, g, b].map((v) => Math.round((v + m) * 255)) as RGB);
}

export interface BrandColours { plate: string; ink: string; accent: string; accent2?: string }

/** the built-in kit whose look is nearest: as light or dark, its accent's hue and strength */
export function nearestKit(c: BrandColours): KitType {
  const [h, s] = hsl(c.accent), dark = luminance(c.plate) < 0.4;
  let best = BUILTIN_KITS[0], score = Infinity;
  for (const k of BUILTIN_KITS) {
    const own = (k.scheme ?? 'light') === 'dark', t = own === dark ? k.tokens : { ...k.tokens, ...k.other };
    const [kh, ks] = hsl(String(t.accent.value)), dh = Math.min(Math.abs(kh - h), 360 - Math.abs(kh - h)) / 180;
    const d = dh * 2 + Math.abs(ks - s) + (own === dark ? 0 : 0.6);
    if (d < score) { score = d; best = k; }
  }
  return best;
}

/** an ink that reads on the plate (a ratio of 7 at least): the one given, or a near black or white of the accent's hue */
function readableInk(plate: string, ink: string, accent: string): string {
  if (contrast(plate, ink) >= 7) return ink;
  const [h] = hsl(accent);
  for (const l of luminance(plate) > 0.4 ? [0.12, 0.08, 0.04] : [0.94, 0.97, 1]) { const c = fromHsl(h, 0.25, l); if (contrast(plate, c) >= 7) return c; }
  return luminance(plate) > 0.4 ? '#000000' : '#FFFFFF';
}

/** a kit from brand colours: its own version from the plate, the other from a pale or deep plate of the accent's hue */
export function kitFromColours(name: string, c: BrandColours, font?: KitType['font']): KitType {
  const near = nearestKit(c), dark = luminance(c.plate) < 0.4, [h] = hsl(c.accent);
  const ink = readableInk(c.plate, c.ink, c.accent), accent2 = c.accent2 ?? fromHsl((h + 150) % 360, 0.6, dark ? 0.65 : 0.45);
  const otherPlate = dark ? fromHsl(h, 0.3, 0.96) : fromHsl(h, 0.3, 0.07), otherInk = readableInk(otherPlate, ink === '#000000' || ink === '#FFFFFF' ? (dark ? '#111111' : '#F5F5F5') : c.plate, c.accent);
  const col = (v: string): Token => ({ type: 'color', value: v });
  return {
    name, title: name, description: `made from ${name}`,
    font: font ?? near.font,
    tokens: { ...near.tokens, plate: col(c.plate), ink: col(ink), accent: col(c.accent), accent2: col(accent2) },
    scheme: dark ? 'dark' : 'light',
    other: { plate: col(otherPlate), ink: col(otherInk), accent: col(c.accent), accent2: col(accent2) },
    with: near.with,
  };
}

// ── a web page ───────────────────────────────────────────────
const CSS_COLOUR = /#([0-9a-f]{6}|[0-9a-f]{3})\b|rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/gi;
const norm = (m: RegExpExecArray): string => {
  if (m[1]) { const x = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1]; return `#${x.toUpperCase()}`; }
  return hex([Number(m[2]), Number(m[3]), Number(m[4])].map((v) => Math.min(255, v)) as RGB);
};
/** the colours a rule's declarations of these properties give, in the order written */
const declared = (css: string, selector: RegExp, prop: RegExp) => {
  const out: string[] = [];
  for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (selector.test(rule[1])) for (const d of rule[2].split(';')) { const [k, v] = d.split(':'); if (k && v && prop.test(k.trim())) { const m = new RegExp(CSS_COLOUR.source, 'i').exec(v); if (m) out.push(norm(m)); } }
  return out;
};

/** what a page says of its brand: its colours, and the families of its type */
export function pageBrand(html: string): { colours: BrandColours | null; families: string[] } {
  const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n') + '\n' + [...html.matchAll(/style="([^"]*)"/gi)].map((m) => `x{${m[1]}}`).join('\n');
  const counts = new Map<string, number>();
  for (const m of css.matchAll(CSS_COLOUR)) { const c = norm(m); counts.set(c, (counts.get(c) ?? 0) + 1); }
  const theme = /<meta[^>]+name=["']theme-color["'][^>]+content=["']([^"']+)["']/i.exec(html)?.[1] ?? /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']theme-color["']/i.exec(html)?.[1];
  const named = [...css.matchAll(/--[\w-]*(brand|primary|accent|main)[\w-]*\s*:\s*([^;}]+)/gi)].map((m) => new RegExp(CSS_COLOUR.source, 'i').exec(m[2])).filter(Boolean).map((m) => norm(m!));
  const bodyBg = declared(css, /(^|[\s,])(html|body|:root)\b/i, /^background(-color)?$/i)[0];
  const bodyInk = declared(css, /(^|[\s,])(html|body|:root)\b/i, /^color$/i)[0];
  const ranked = [...counts].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  const saturated = ranked.filter((c) => hsl(c)[1] > 0.35 && hsl(c)[2] > 0.15 && hsl(c)[2] < 0.85);
  const accent = (theme && new RegExp(CSS_COLOUR.source, 'i').exec(theme) ? norm(new RegExp(CSS_COLOUR.source, 'i').exec(theme)!) : undefined) ?? named[0] ?? saturated[0];
  const plate = bodyBg ?? ranked.find((c) => hsl(c)[1] < 0.2) ?? '#FFFFFF';
  const families = [...new Set([
    ...[...html.matchAll(/fonts\.googleapis\.com\/css2?\?([^"'>]+)/gi)].flatMap((m) => [...m[1].matchAll(/family=([^&:;"']+)/g)].map((f) => decodeURIComponent(f[1].replace(/\+/g, ' ')))),
    ...[...css.matchAll(/font-family\s*:\s*([^;}]+)/gi)].flatMap((m) => m[1].split(',').map((f) => f.trim().replace(/^["']|["']$/g, ''))),
  ])].filter((f) => f && !/^(serif|sans-serif|monospace|cursive|system-ui|-apple-system|inherit|initial|ui-[\w-]+|BlinkMacSystemFont|Segoe UI|Arial|Helvetica( Neue)?|var\(.*)$/i.test(f));
  if (!accent) return { colours: null, families };
  return { colours: { plate, ink: bodyInk ?? (luminance(plate) > 0.4 ? '#111111' : '#F5F5F5'), accent, accent2: saturated.find((c) => c !== accent && Math.abs(hsl(c)[0] - hsl(accent)[0]) > 30) }, families };
}

/** the first of these families the typeface catalogue holds, as a kit's font (a variable file when there is one) */
export function catalogueFont(families: string[], cat: Catalogue): KitType['font'] | undefined {
  for (const fam of families) {
    const f = cat.fonts.find((x) => x.family.toLowerCase() === fam.toLowerCase());
    if (!f) continue;
    const file = fontFiles(f, { weights: [700] })[0];
    if (!file) continue;
    return { family: f.family, url: file.url, ...(f.axes?.wght ? { weight: `${f.axes.wght[0]} ${f.axes.wght[1]}` } : {}) };
  }
  return undefined;
}

interface Input { asset?: string; page?: string; name?: string; scheme?: 'light' | 'dark'; font?: boolean; t?: number }

const kitFrom: ToolType<Input> = {
  name: 'kit-from', title: 'Kit from a logo or a site',
  description: 'makes a style kit from the brand\'s own material and puts it on the project: a logo or a picture (its main colours), or a web page (its theme colour, background, text and most used colours, and its typeface); curves, pace and companions come from the nearest built-in kit',
  input: {
    type: 'object',
    properties: {
      asset: { type: 'string', format: 'asset', assetType: ['image', 'video'], title: 'Logo or picture' },
      page: { type: 'string', title: 'Web page', description: 'a page\'s address, or its HTML (a page saved from the browser): read for its colours and its fonts' },
      name: { type: 'string', title: 'Name', description: 'the brand\'s name' },
      scheme: { enum: ['light', 'dark'], title: 'Version', description: 'the kit\'s light or dark version (the material\'s own by default)' },
      font: { type: 'boolean', title: 'Font', description: 'bring the kit\'s font file into the project (yes by default)' },
      t: { type: 'number', minimum: 0, title: 'Time in the video (s)' },
    },
  },
  ai: { when: 'the user gives a logo, a brand picture or their website and wants the film in their colours and type; before the recipes, so they follow it', avoid: 'a photo with no brand colours in it (use palette for the colours alone)' },
  async run(a, ctx) {
    const name = (a.name ?? '').trim() || 'Brand';
    let colours: BrandColours | null = null, font: KitType['font'] | undefined, from = '';
    if (a.page?.trim()) {
      let html = a.page;
      if (/^https?:\/\//i.test(html.trim())) {
        try { const r = await fetch(html.trim()); if (!r.ok) throw new Error(`HTTP ${r.status}`); html = await r.text(); }
        catch (e) { throw new Error(`the page could not be read from here (${(e as Error).message}): save it from the browser and give its HTML, or a screenshot of it as a picture`); }
      }
      const b = pageBrand(html);
      colours = b.colours;
      if (b.families.length) font = catalogueFont(b.families, await loadCatalogue().catch(() => ({ pin: FONTSOURCE_PIN, fonts: [] })));
      from = `the page${font ? ` (its typeface ${font.family})` : b.families.length ? ` (its typeface ${b.families[0]} is not in the open catalogue: the nearest kit's is used)` : ''}`;
    }
    if (!colours && a.asset) {
      const p = paletteOf(await pictureCanvas(ctx, a.asset, a.t ?? 0), 96, 96);
      const second = p.colours.map((c) => hex(c.rgb)).find((c) => c !== p.accent && c !== p.plate && hsl(c)[1] > 0.3 && Math.abs(hsl(c)[0] - hsl(p.accent)[0]) > 30);
      colours = { plate: p.plate, ink: p.ink, accent: p.accent, accent2: second };
      from = `"${a.asset}"`;
    }
    if (!colours) throw new ToolError('needs-colours', 'kit-from: give a logo or a picture (asset), or a web page (page) with colours in it');
    const made = kitFromColours(name, colours, font), near = nearestKit(colours);
    const r = await kitApply(made, ctx, { scheme: a.scheme, font: a.font });
    return { ...r, label: t('kitFrom.done', { name }), text: `A kit "${name}" made from ${from}: plate ${made.tokens.plate.value}, ink ${made.tokens.ink.value}, accent ${made.tokens.accent.value}, accent2 ${made.tokens.accent2.value} (${made.scheme}, the other version on ${made.other!.plate.value}); curves, pace and companions from the kit "${near.name}". ${r.text}` };
  },
};

export const KIT_FROM_TOOLS: ToolType[] = [kitFrom as unknown as ToolType];
