// Converts the open collection gl-transitions (npm pack gl-transitions 3.9.0, MIT for 499 of its 501, BSD for
// 2) into Tramme's transition packs (plan G2): plugins/transitions.js, the families chosen for the Library, and
// plugins/transitions-all-1.js and -2.js, every other one (two files, each under a pack's size limit). Each
// transition becomes an effect that is a transition (plan G1): its code untouched but for its settings, which
// become the effect's (named in English and French, with their bounds), its author and licence kept with it.
// Run from a directory holding the extracted package:
//
//   npm pack gl-transitions@3.9.0     # then extract the tarball beside this repo
//   node scripts/packs/transitions.ts <dir-of-package>
//   node scripts/packs/index.ts        # the packs' index follows
//
// Three are left out: DisplacementMap and LumaWipe read a picture of their own (plan G10 gives them theirs),
// FlashFade declares two settings on one line the adapter does not split.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

interface Param { type: string; default?: unknown; min?: number; max?: number; color?: boolean; description?: string }
interface Entry { name: string; glsl: string; author: string; license: string; description?: string; params?: Record<string, Param>; textures?: string[] }
interface Words { families: { id: string; en: string; fr: string; names: string[] }[]; titles: Record<string, [string, string]>; params: Record<string, [string, string]>; otherTitles: Record<string, [string, string]> }

const [from = ''] = process.argv.slice(2);
if (!from) { console.error('usage: node scripts/packs/transitions.ts <gl-transitions-package-dir>'); process.exit(1); }

const root = new URL('../../', import.meta.url);
const VERSION = String(JSON.parse(readFileSync(join(from, 'package.json'), 'utf8')).version);
const all: Entry[] = JSON.parse(readFileSync(join(from, 'gl-transitions.json'), 'utf8'));
const words: Words = JSON.parse(readFileSync(new URL('scripts/packs/transitions-words.json', root), 'utf8'));
/** the ones left out, and why */
export const LEFT_OUT: Record<string, string> = {
  DisplacementMap: 'reads a picture of its own (plan G10)',
  LumaWipe: 'reads a picture of its own (plan G10)',
  FlashFade: 'declares two settings on one line',
};
/** the size a pack's module may have (packs.ts reads at most 1 MB) */
const PACK_LIMIT = 1024 * 1024 * 0.95;

const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
const col = (v: unknown) => {
  const a = Array.isArray(v) ? v.map(Number) : [0, 0, 0, 1];
  return `rgba(${[0, 1, 2].map((i) => Math.round(Math.min(1, Math.max(0, a[i] ?? 0)) * 255)).join(',')},${r6(Math.min(1, Math.max(0, a[3] ?? 1)))})`;
};
/** a setting's name as a label, when the words have none */
const human = (n: string) => { const w = n.replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/_/g, ' ').toLowerCase().replace(/color/g, 'colour'); return w[0].toUpperCase() + w.slice(1); };
/** a transition's title: the chosen ones' as written, every other one's the collection's name with its words apart */
const titleOf = (n: string) => words.titles[n]?.[0] ?? words.otherTitles[human(n)]?.[0] ?? human(n);
/** its French */
const frenchTitleOf = (n: string) => words.titles[n]?.[1] ?? words.otherTitles[human(n)]?.[1];

/** one transition as an effect type: its code untouched but for its settings' declarations */
export function adapt(t: Entry, category: string): Record<string, unknown> {
  const props: Record<string, Record<string, unknown>> = {
    from: { type: 'layer', default: null, nullable: true, animatable: false, label: 'From', description: 'the outgoing shot, which this layer overlaps' },
    duration: { type: 'number', default: 1, min: 0.04, step: 0.01, unit: 's', label: 'Duration', animatable: false, description: "from the layer's in point" },
  };
  let decl = 'float progress;\nfloat ratio;\n', set = '';
  const code = t.glsl.replace(/^[ \t]*uniform\s+(?:(?:highp|mediump|lowp)\s+)?(\w+)\s+([^;]+);.*$/gm, (_m, type: string, names: string) => {
    for (const n of names.split(',').map((x) => x.trim())) {
      if (type === 'sampler2D') throw new Error(`${t.name}: reads a picture of its own`);
      const p = t.params?.[n] ?? { type, default: 0 }, u = `p_${n}`;
      const label = words.params[n]?.[0] ?? human(n);
      const bounds = { ...(typeof p.min === 'number' ? { min: p.min } : {}), ...(typeof p.max === 'number' ? { max: p.max } : {}) };
      decl += `${type} ${n};\n`;
      if ((type === 'vec3' || type === 'vec4') && p.color) {
        props[u] = { type: 'color', default: col(type === 'vec3' ? [...(p.default as number[] ?? [0, 0, 0]), 1] : p.default), label };
        set += `${n} = u_${u}${type === 'vec3' ? '.rgb' : ''};\n`;
      } else if (type === 'vec3' || type === 'vec4') {
        // a vector that is not a colour: one number per component
        const k = type === 'vec3' ? 3 : 4, def = (p.default as number[] | undefined) ?? [];
        for (let i = 0; i < k; i++) props[`${u}_${i}`] = { type: 'number', default: r6(Number(def[i] ?? 0)), step: 0.01, label: `${label} ${i + 1}`, ...bounds };
        set += `${n} = ${type}(${Array.from({ length: k }, (_, i) => `u_${u}_${i}`).join(', ')});\n`;
      } else if (type === 'vec2' || type === 'ivec2') {
        const def = (p.default as number[] | undefined) ?? [0, 0];
        props[u] = { type: 'vec2', default: [r6(Number(def[0] ?? 0)), r6(Number(def[1] ?? 0))], label };
        set += `${n} = ${type}(u_${u});\n`;
      } else if (type === 'bool') {
        props[u] = { type: 'bool', default: !!p.default, label };
        set += `${n} = u_${u} > 0.5;\n`;
      } else {
        props[u] = { type: 'number', default: r6(Number(p.default ?? 0)), ...(type === 'int' ? { step: 1 } : { step: 0.01 }), label, ...bounds };
        set += `${n} = ${type}(u_${u});\n`;
      }
    }
    return '';
  });
  return {
    type: `glt.${t.name}`, title: titleOf(t.name), category, stage: 'layer', transition: true,
    ...(t.description ? { ai: { when: t.description } } : {}),
    credit: { author: t.author, licence: t.license, source: `gl-transitions ${VERSION}` },
    props,
    // the two ends exact: the outgoing shot alone before it starts, the incoming alone once it ends (plan G2)
    gl: { code: `${decl}vec4 getFromColor(vec2 uv) { return texture(u_from, uv); }\nvec4 getToColor(vec2 uv) { return texture(uImage, uv); }\n${code.trim()}\nvec4 effect(vec2 uv) {\n  progress = clamp(uLayerTime / max(u_duration, 0.001), 0.0, 1.0);\n  ratio = uRes.x / uRes.y;\n  if (progress <= 0.0) return getFromColor(uv);\n  if (progress >= 1.0) return getToColor(uv);\n${set}  return transition(uv);\n}` },
  };
}

/** a pack's module: its card, its effects, the French of what it shows */
function packModule(meta: Record<string, unknown>, effects: Record<string, unknown>[], fr: Record<string, string>, head: string): string {
  return `${head}\n// Generated by scripts/packs/transitions.ts from gl-transitions ${VERSION}: do not edit by hand.\n\nexport const meta = ${JSON.stringify(meta)};\n\nexport const effects = [\n${effects.map((e) => JSON.stringify(e)).join(',\n')}\n];\n\nexport const messages = { fr: ${JSON.stringify(fr, null, 1)} };\n`;
}

/** the French of an effect's title and of its settings' labels, for a pack's messages */
function frenchOf(effects: Record<string, unknown>[], titles: (name: string) => string | undefined): Record<string, string> {
  const fr: Record<string, string> = { From: 'Depuis', Duration: 'Durée', 'the outgoing shot, which this layer overlaps': 'le plan sortant, que ce calque recouvre', "from the layer's in point": 'depuis le début du calque' };
  for (const e of effects) {
    const name = String(e.type).slice(4), title = titles(name);
    if (title) fr[String(e.title)] = title;
    for (const [k, d] of Object.entries(e.props as Record<string, { label?: string }>)) {
      const base = k.replace(/^p_/, '').replace(/_\d$/, ''), french = words.params[base]?.[1];
      if (!french || !d.label) continue;
      const i = /_(\d)$/.exec(k)?.[1];
      fr[d.label] = i !== undefined && k !== `p_${base}` ? `${french} ${Number(i) + 1}` : french;
    }
  }
  return fr;
}

const byName = new Map(all.map((t) => [t.name, t]));
const chosen = new Set(words.families.flatMap((f) => f.names));
const missing = [...chosen].filter((n) => !byName.has(n));
if (missing.length) throw new Error(`not in gl-transitions ${VERSION}: ${missing.join(', ')}`);

// the families chosen: one pack
const picked = words.families.flatMap((f) => f.names.map((n) => adapt(byName.get(n)!, `Transitions · ${f.en}`)));
const pickedFr = { ...frenchOf(picked, frenchTitleOf), ...Object.fromEntries(words.families.map((f) => [`Transitions · ${f.en}`, `Transitions · ${f.fr}`])) };
const head = `// Transitions: ${picked.length} chosen from the open collection gl-transitions, by family, each one a\n// transition the editor puts on a cut (plan G1, G2). Each keeps its author and licence (credit); 499 of the\n// collection are MIT, 2 BSD.`;
writeFileSync(new URL('plugins/transitions.js', root), packModule({ id: 'tramme/transitions', name: 'transitions', version: '1.0.0', description: `${picked.length} transitions chosen by family from gl-transitions (MIT), loaded when first asked for`, api: 1 }, picked, pickedFr, head));

// every other one: the rest, its titles the collection's own names (in French too), cut in two files under the limit
const rest = all.filter((t) => !chosen.has(t.name) && !LEFT_OUT[t.name]).map((t) => adapt(t, 'Transitions · All'));
const parts: Record<string, unknown>[][] = [[]];
let size = 0;
for (const e of rest) {
  const n = JSON.stringify(e).length;
  if (size + n > PACK_LIMIT * 0.97 && parts.at(-1)!.length) { parts.push([]); size = 0; }
  parts.at(-1)!.push(e);
  size += n;
}
parts.forEach((list, i) => {
  const file = `plugins/transitions-all-${i + 1}.js`;
  const fr = { ...frenchOf(list, frenchTitleOf), 'Transitions · All': 'Transitions · Toutes' };
  const text = packModule({ id: `tramme/transitions-all-${i + 1}`, name: `transitions-all-${i + 1}`, version: '1.0.0', description: `All the other transitions of gl-transitions, part ${i + 1} of ${parts.length}, loaded when first asked for`, api: 1 }, list, fr,
    `// All transitions, part ${i + 1} of ${parts.length}: the rest of the open collection gl-transitions, under the\n// collection's own names, in English and French (plan G2). Each keeps its author and licence (credit).`);
  if (text.length > PACK_LIMIT) throw new Error(`${file} is ${text.length} bytes, over a pack's limit`);
  writeFileSync(new URL(file, root), text);
});
console.log(`transitions.js: ${picked.length}; transitions-all: ${rest.length} in ${parts.length} files; left out: ${Object.keys(LEFT_OUT).join(', ')}`);
