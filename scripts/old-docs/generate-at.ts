// The projects a published version of Tramme saved (plan E11), made again by that version's own code:
// run with the folder of a checkout of a release tag, it prints them as JSON. Its randomness is seeded
// and its clock fixed, so the same version makes the same documents, byte for byte. Started by make.ts.
//   node scripts/old-docs/generate-at.ts <checkout of a tag>

const wt = process.argv[2];
if (!wt) throw new Error('usage: generate-at.ts <checkout of a tag>');

// the same documents each run: ids come from these
let seed = 0x7a3c;
Math.random = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const hex = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('');
Object.defineProperty(globalThis.crypto, 'randomUUID', { value: () => `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`, configurable: true });
const FIXED = Date.UTC(2026, 0, 1);
Date.now = () => FIXED;

const { newProject } = await import(`${wt}/packages/project/src/index.ts`);
const { applyOps } = await import(`${wt}/packages/core/src/index.ts`);
const { builtinRegistry } = await import(`${wt}/packages/nodes/src/index.ts`);
const { TEMPLATES } = await import(`${wt}/apps/editor/src/templates.ts`);

interface Made { name: string; doc: unknown; times: number[] }
const out: Made[] = [];
const blank = (width: number, height: number, duration: number) => newProject({ name: 'Old', width, height, fps: 30, duration }).doc;

out.push({ name: 'blank', doc: blank(1280, 720, 4), times: [1] });

// each dressing of that version, in a wide frame, and the title in a tall one
for (const [name, tpl] of Object.entries<any>(TEMPLATES)) {
  for (const [w, h, tall] of [[1280, 720, ''], ...(name === 'title' ? [[720, 1280, '-tall']] : [])] as [number, number, string][]) {
    const doc = blank(w, h, 6);
    try {
      const { ops } = tpl.build(doc, doc.root, { at: 0.5, text: 'Une version publiée', subtitle: 'Tramme, projet ancien' });
      out.push({ name: `template-${name}${tall}`, doc: applyOps(doc, ops).doc, times: [1.5, 3] });
    } catch { /* a dressing that needs more than words (captions needs a transcript) */ }
  }
}

// each layer of that version, on its own, its settings left as they come
// a layer that draws nothing without a file or another layer (its first word: model.3d is a model)
const NEEDS = /^(image|video|audio|sound|sequence|captions|comp|group|follow|webscene|gltf|model|time|timeshift|points)$/;
const reg = builtinRegistry();
const defs: any[] = [...(reg.nodes?.values?.() ?? [])];
for (const def of defs) {
  if (NEEDS.test(def.type.split('.')[0]) || Object.values<any>(def.props ?? {}).some((p) => (p?.type === 'asset' || p?.type === 'layer' || p?.type === 'comp') && p.nullable === false)) continue;
  const doc: any = blank(1280, 720, 4);
  const comp = doc.compositions[doc.root];
  comp.layers.layer = { type: def.type, name: def.title ?? def.type, in: 0, out: 4 };
  comp.order.push('layer');
  out.push({ name: `node-${def.type}`, doc, times: [0.7, 2.3] });
}

// the documents that version kept in its own files and that need no other file (a page of the site, a test's)
const fs = await import('node:fs');
const path = await import('node:path');
const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.name === 'node_modules' || e.name.startsWith('.') ? [] : e.isDirectory() ? walk(path.join(dir, e.name)) : /\.(tramme|trame|emotion)\.json$/.test(e.name) ? [path.join(dir, e.name)] : []);
for (const file of walk(wt).sort()) {
  if (fs.statSync(file).size > 200_000) continue;
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!doc?.compositions || Object.keys(doc.assets ?? {}).length || (doc.plugins ?? []).length) continue;
  const d = doc.compositions[doc.root]?.duration ?? 2;
  out.push({ name: `file-${path.relative(wt, file)}`, doc, times: [Math.min(0.5, d / 4), d / 2] });
}

process.stdout.write(JSON.stringify(out));
