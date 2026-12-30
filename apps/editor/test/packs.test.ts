// The shipped plugin packs: each module registers cleanly, every node
// validates with its default props, the simulations are deterministic, and
// the pure helpers (scales, layouts, contrast, retiming) answer as documented.

import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { applyOps as applyCore, Evaluator, layerMatrix, matMul, Registry, validate, type Op, type TrammeDoc, type ToolContext } from '@tramme/core';
import { builtinRegistry } from '@tramme/nodes';
import { newProject } from '@tramme/project';
import { niceMax, barSlots, linePoints, donutArcs, seriesOf, parseCsv, csvNumber, ranksOver, ticks, tableOf, bindTable, rowPasses, multiOf, stackOf, waterfallSteps, squarify, packBubbles, calendarCells, mix, histogram, boxStats, numbersBy, sankeyLayout, bumpRanks, cloudLayout, formatNumber, formatLabel, labelPlan, outsideLabels, marksOf, contrast as chartContrast, inkOn, lookOf, STYLES, tweenSeries, revealRank, focusAlpha, rectOutline, sliceOutline } from '../../../plugins/charts.js';
import { valuesByCountry, unpackRing, regionNamed, regionId, countryName, isoOf, bubblesOf, trackSoFar, spunLon, insetBoxes } from '../../../plugins/maps.js';
import { charState, bounce, lineStart, scrambleAt, flapAt, FLAPS } from '../../../plugins/kinetic.js';
import { parseColor, lum, contrast, flashRate } from '../../../plugins/a11y.js';
import { sentencesOf, retimed } from '../../../plugins/localize.js';
import { searchIcons, wordsOf } from '../../../plugins/icons.js';
import * as icons from '../../../plugins/icons.js';
import { parseDiagram, layoutDiagram, layoutKind, topoOrder, routeEdge, isIndented, ICONS, orderLayers, layerCrossings } from '../../../plugins/diagram.js';
import * as diagram from '../../../plugins/diagram.js';
import * as charts from '../../../plugins/charts.js';
import * as kinetic from '../../../plugins/kinetic.js';
import * as a11y from '../../../plugins/a11y.js';
import * as physics from '../../../plugins/physics.js';
import * as styk from '../../../plugins/styk.js';
import * as walkthrough from '../../../plugins/walkthrough.js';
import { needLine } from '../../../scripts/packs/entries.ts';
import * as localize from '../../../plugins/localize.js';
import * as transitions from '../../../plugins/transitions.js';
import * as transitionsAll1 from '../../../plugins/transitions-all-1.js';
import * as transitionsAll2 from '../../../plugins/transitions-all-2.js';
import { lex, tokenDiff, typingTimes, parseSession, maxLines, ansiRuns, readable, contrastOf } from '../../../plugins/codeview.js';
import * as codeview from '../../../plugins/codeview.js';
import { offBeat, evenShots, deltaE, paletteDrift, typeDrift } from '../../../plugins/rhythm.js';
import * as rhythm from '../../../plugins/rhythm.js';
import { activity, zoomKeys, clicksOf, sampleTimes, positionFor } from '../../../plugins/screencast.js';
import * as screencast from '../../../plugins/screencast.js';
import { held, jitter, roughPath, hachure, boilAt } from '../../../plugins/handmade.js';
import * as handmade from '../../../plugins/handmade.js';
import { parseScript, readingTime, scrollFor } from '../../../plugins/chat.js';
import * as chat from '../../../plugins/chat.js';
import { searchEmoji } from '../../../plugins/emoji.js';
import * as emoji from '../../../plugins/emoji.js';
import { project, findPlace, greatCircle, zoomPath, fold, toFrame, placeLabels, flightKeys, routeShare } from '../../../plugins/maps.js';
import * as maps from '../../../plugins/maps.js';
import { barsAt, meterAt, soundTime } from '../../../plugins/audiogram.js';
import * as audiogram from '../../../plugins/audiogram.js';
import { parseTex, layout, matchSymbols, termProgress, stepAt, formulasOf, parseVariations, variationLayout, parseGeometry, geometryPoints, geometryLayout, parseExpr, plotLayout, tickStep } from '../../../plugins/math.js';
import * as math from '../../../plugins/math.js';
import { resample, bestStart, marchingSquares, tornEdge, liquidField, pairContours, aligned, sheetOf } from '../../../plugins/matter.js';
import * as matter from '../../../plugins/matter.js';
import * as print from '../../../plugins/print.js';
import * as qr from '../../../plugins/qr.js';
import * as extrude from '../../../plugins/extrude.js';
import * as iface from '../../../plugins/interface.js';
import { layoutPieces, insetOf } from '../../../plugins/interface.js';
import { parseGltf } from '../../../packages/nodes/src/gltf.ts';
import { stepWorld } from '../../../plugins/physics.js';

// the packs are JavaScript on purpose: their shape is checked at runtime by Registry.use, which these tests run
const PACKS = [charts, kinetic, a11y, physics, styk, icons, diagram, walkthrough, localize, codeview, rhythm, screencast, handmade, chat, emoji, maps, audiogram, math, matter, print, qr, extrude, iface, transitions, transitionsAll1, transitionsAll2] as unknown as import('@tramme/core').PluginModule[];

/** the shipped index, as the script writes it: each entry's commands and their French */
const INDEX: { file: string; name: string; description?: string; commands?: { name: string; title: string; description: string }[]; fr?: Record<string, string> }[] =
  JSON.parse(readFileSync(new URL('../../../plugins/index.json', import.meta.url), 'utf8'));

// packs.ts pulls the i18n module, which reads the theme at import: the few DOM bits it touches are stubbed
vi.stubGlobal('window', { matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) });
vi.stubGlobal('document', { hidden: true, hasFocus: () => false, documentElement: { dataset: {} }, querySelector: () => null });
vi.stubGlobal('addEventListener', () => {});

// ── the helpers every pack's tests share ─────────────────────

let sharedRegistry: Registry | null = null;
/** the built-in vocabulary with every shipped pack in it: the nodes' bounds, the tools' operations */
const registryOf = () => (sharedRegistry ??= PACKS.reduce((reg, mod) => reg.use(mod as never, mod.meta?.name ?? 'x'), builtinRegistry().clone()));

/** the last key time of a document: every layer holds its final state there */
function lastKeyOf(doc: TrammeDoc): number {
  let last = 0;
  for (const comp of Object.values(doc.compositions))
    for (const layer of Object.values(comp.layers))
      for (const v of Object.values(layer.props ?? {})) {
        const k = (v as { $k?: { t?: number }[] }).$k;
        if (Array.isArray(k)) for (const key of k) last = Math.max(last, key.t ?? 0);
      }
  return last;
}

/** the bounds of each top-level layer, at its last key */
function boxesOf(doc: TrammeDoc): { x: number; y: number; w: number; h: number }[] {
  const comp = doc.compositions[doc.root], t = lastKeyOf(doc);
  const frame = new Evaluator(doc, registryOf()).frame(t, doc.root);
  const host = {
    layerId: '', t, frame: Math.round(t * comp.fps), fps: comp.fps, width: comp.width, height: comp.height, duration: comp.duration,
    asset: () => null, assetInfo: (id: string) => doc.assets[id], assetUrl: (id: string) => doc.assets[id]?.src ?? '',
  };
  const out: { x: number; y: number; w: number; h: number }[] = [];
  for (const L of frame.layers) {
    if (!comp.order.includes(L.id)) continue;
    let r: { x: number; y: number; w: number; h: number } | null = null;
    try { r = L.node.bounds?.(L.props, host as never) ?? null; } catch { r = null; }
    if (!r) continue;
    const m = matMul([1, 0, 0, 1, 0, 0], layerMatrix(L.transform));
    const pts = [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    out.push({ x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) });
  }
  return out;
}

/** inside the frame (a pixel of slack for the rounding of the bounds) */
const inside = (b: { x: number; y: number; w: number; h: number }, w: number, h: number) =>
  b.x >= -1 && b.y >= -1 && b.x + b.w <= w + 1 && b.y + b.h <= h + 1;

/** a pack tool run on a document: its context reads a pack's data files from disk (plugins/<stem>/<path>), or the files given */
async function runTool(tool: { run: (input: never, ctx: ToolContext) => Promise<{ ops: unknown[]; text?: string }> }, doc: TrammeDoc, input: unknown, opts: { files?: Record<string, string>; extra?: Record<string, unknown> } = {}) {
  const stems = INDEX.map((e) => e.file.replace(/\.js$/i, ''));
  const ctx = {
    doc, compId: doc.root, time: 0, selection: [], registry: registryOf(),
    assetUrl: () => '', fileUrl: () => '', readText: async () => null,
    files: async () => [], signal: new AbortController().signal,
    writeFile: async (p: string) => p, renderStill: async () => '',
    packFile: async (path: string) => {
      if (opts.files?.[path] !== undefined) return opts.files[path];
      // the packs' folders first: the index of the packs (plugins/index.json) is no pack's data
      for (const c of [...stems.map((s) => `plugins/${s}/${path}`), `plugins/${path}`]) {
        try { return readFileSync(new URL(`../../../${c}`, import.meta.url), 'utf8'); } catch { /* next place */ }
      }
      throw new Error(`packFile: "${path}" not found beside the packs`);
    },
    ...opts.extra,
  } as unknown as ToolContext;
  const out = await (tool.run(input as never, ctx) as Promise<{ ops: Op[]; text?: string }>);
  // what a tool writes is a document the validator accepts (the assets it names written beside it)
  const next = applyOps(doc, out.ops as never).doc;
  const issues = validate(next, registryOf());
  expect(issues, `the tool's operations: ${JSON.stringify(issues.slice(0, 4))}`).toEqual([]);
  return out;
}

/** the document after the tool's operations (a copy: the ops apply on a clean sheet) */
function applyOps(doc: TrammeDoc, ops: { op: string; path: string; value?: unknown }[]): { doc: TrammeDoc } {
  const next = JSON.parse(JSON.stringify(doc)) as TrammeDoc;
  for (const op of ops) applyOp(next, op);
  return { doc: next };
}

/** a 2D context that only records what is drawn: the nodes' render code run headless (it throws where the code would) */
function recorder(): CanvasRenderingContext2D & { calls: string[] } {
  const calls: string[] = [];
  const state: Record<string, unknown> = { globalAlpha: 1, font: '10px sans-serif' };
  const target = {
    calls,
    measureText: (s: string) => ({ width: String(s).length * 10 }),
    createLinearGradient: () => ({ addColorStop: () => {} }),
    createRadialGradient: () => ({ addColorStop: () => {} }),
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
  } as Record<string, unknown>;
  return new Proxy(target, {
    get: (t, k: string) => (k in t ? t[k] : k in state ? state[k] : (...args: unknown[]) => { calls.push(`${k}(${args.map((a) => (typeof a === 'number' ? Math.round(a) : typeof a)).join(',')})`); }),
    set: (_t, k: string, v) => { state[k] = v; return true; },
  }) as never;
}

describe('the packs register', () => {
  it('each module registers into a registry without error', () => {
    for (const mod of PACKS) {
      const reg = new Registry().use(mod, mod.meta?.name ?? 'x');
      expect(reg.hasNode('chart.bar')).toBe(mod === charts);
      expect(reg.hasNode('styk.figure')).toBe(mod === styk);
      expect(reg.listChecks().length).toBeGreaterThanOrEqual((mod.checks ?? []).length);
    }
  });

  it('every node validates with its default props', () => {
    for (const mod of PACKS) {
      const reg = builtinRegistry().clone().use(mod, mod.meta?.name ?? 'x');
      for (const node of mod.nodes ?? []) {
        const { doc } = newProject({ name: 'T', width: 1000, height: 600, fps: 30, duration: 3 });
        const props = Object.fromEntries(Object.entries(node.props).map(([k, d]) => [k, d.default]));
        doc.compositions[doc.root].layers.a = { type: node.type, props } as never;
        doc.compositions[doc.root].order = ['a'];
        const issues = validate(doc, reg);
        expect(issues, `${node.type}: ${JSON.stringify(issues)}`).toEqual([]);
      }
    }
  });

  it('every preset sets only the properties its effects and layers declare', () => {
    const index: { file: string }[] = JSON.parse(readFileSync(new URL('../../../plugins/index.json', import.meta.url), 'utf8'));
    const modules = (import.meta as ImportMeta & { glob: (p: string, o: { eager: true }) => Record<string, unknown> }).glob('../../../plugins/*.js', { eager: true }) as Record<string, import('@tramme/core').PluginModule>;
    for (const entry of index) {
      const mod = modules[`../../../plugins/${entry.file}`];
      const reg = builtinRegistry().clone().use(mod as never, entry.file);
      for (const preset of (mod.presets ?? []) as { name: string; effects?: { type: string; props?: Record<string, unknown> }[]; layer?: { type: string; props?: Record<string, unknown> } }[]) {
        for (const fx of preset.effects ?? []) {
          const def = reg.listEffects().find((e) => e.type === fx.type);
          expect(def, `${entry.file} ${preset.name}: effect ${fx.type}`).toBeTruthy();
          for (const k of Object.keys(fx.props ?? {})) expect(def!.props, `${entry.file} ${preset.name}: ${fx.type} has no "${k}"`).toHaveProperty(k);
        }
        if (preset.layer) {
          const node = reg.node(preset.layer.type);
          for (const k of Object.keys(preset.layer.props ?? {})) expect(node?.props, `${entry.file} ${preset.name}: ${preset.layer.type} has no "${k}"`).toHaveProperty(k);
        }
      }
    }
  });

  it('every tool and check is well formed and named', () => {
    for (const mod of PACKS) {
      for (const tool of mod.tools ?? []) expect(tool.description.length).toBeGreaterThan(10);
      for (const check of mod.checks ?? []) expect(check.description.length).toBeGreaterThan(10);
    }
  });

  // what a pack may say about itself, translated (a pack is complete when it lands):
  // titles, labels and descriptions — the ai notes stay English, they speak to the assistant
  const stringsOf = (mod: import('@tramme/core').PluginModule): string[] => {
    const out: string[] = [];
    const prop = (name: string, d: { label?: string; description?: string }) => {
      if (d.label) out.push(d.label);
      if (d.description) out.push(d.description);
      void name;
    };
    for (const n of mod.nodes ?? []) {
      out.push(n.title);
      if (n.description) out.push(n.description);
      for (const [k, d] of Object.entries(n.props)) prop(k, d as never);
    }
    for (const e of mod.effects ?? []) {
      out.push(e.title);
      if (e.description) out.push(e.description);
      for (const [k, d] of Object.entries(e.props)) prop(k, d as never);
    }
    for (const m of mod.modifiers ?? []) {
      out.push(m.title, m.description);
      for (const [k, d] of Object.entries(m.params)) prop(k, d as never);
    }
    for (const t of mod.tools ?? []) {
      if (t.title) out.push(t.title);
      out.push(t.description);
      // the form of the / menu shows each field's title and description, translated
      for (const f of Object.values((t.input as { properties?: Record<string, { title?: string; description?: string }> } | undefined)?.properties ?? {})) {
        if (f.title) out.push(f.title);
        if (f.description) out.push(f.description);
      }
    }
    for (const c of mod.checks ?? []) { if (c.title) out.push(c.title); out.push(c.description); }
    for (const k of mod.kits ?? []) { if (k.title) out.push(k.title); out.push(k.description); }
    for (const p of mod.presets ?? []) { if (p.title) out.push(p.title); if (p.description) out.push(p.description); }
    return out;
  };

  it('every pack of the index registers, validates and speaks French', async () => {
    const index: { file: string; name: string }[] = JSON.parse(readFileSync(new URL('../../../plugins/index.json', import.meta.url), 'utf8'));
    const modules = (import.meta as ImportMeta & { glob: (p: string, o: { eager: true }) => Record<string, unknown> }).glob('../../../plugins/*.js', { eager: true }) as Record<string, { meta?: { name?: string } } & import('@tramme/core').PluginModule>;
    expect(index.length).toBeGreaterThanOrEqual(PACKS.length);
    for (const entry of index) {
      const mod = modules[`../../../plugins/${entry.file}`];
      expect(mod, `${entry.file}: listed in the index but missing`).toBeTruthy();
      // registered: its names never clash with the built-in vocabulary or each other
      const reg = builtinRegistry().clone().use(mod as never, entry.file);
      expect(reg.listNodes().length + reg.listTools().length + reg.listChecks().length).toBeGreaterThan(0);
      // every node validates with its default props
      for (const node of mod.nodes ?? []) {
        const { doc } = newProject({ name: 'T', width: 1000, height: 600, fps: 30, duration: 3 });
        const props = Object.fromEntries(Object.entries(node.props).map(([k, d]) => [k, d.default]));
        doc.compositions[doc.root].layers.a = { type: node.type, props } as never;
        doc.compositions[doc.root].order = ['a'];
        const issues = validate(doc, reg);
        expect(issues, `${entry.file} ${node.type}: ${JSON.stringify(issues)}`).toEqual([]);
      }
      // the interface strings carry their French
      const fr = (mod.messages as { fr?: Record<string, string> } | undefined)?.fr ?? {};
      const missing = stringsOf(mod).filter((s) => !(s in fr));
      expect(missing, `${entry.file}: not translated: ${missing.slice(0, 8).join(' | ')}${missing.length > 8 ? ` (+${missing.length - 8})` : ''}`).toEqual([]);
    }
  });
});

describe('the packs index', () => {
  it('the index lists every tool of every pack', () => {
    for (const mod of PACKS) {
      const stem = (mod.meta as { id: string }).id.split('/')[1];
      const entry = INDEX.find((e) => e.file === `${stem}.js`);
      expect(entry, `${stem}.js: not in the index`).toBeTruthy();
      expect(entry!.commands?.map((c) => c.name), stem).toEqual((mod.tools ?? []).map((t) => t.name));
    }
  });

  it('the index carries the French of each command', () => {
    for (const entry of INDEX) for (const c of entry.commands ?? []) expect(entry.fr?.[c.title], `${entry.file}: ${c.title}`).toBeDefined();
  });

  it('packCommands offers them as tools of their pack', async () => {
    const { packCommands } = await import('../src/packs.ts');
    const cmds = packCommands([{ file: 'icons.js', name: 'Icons', commands: [{ name: 'icon', title: 'Icons', description: 'd' }] }]);
    expect(cmds[0]).toMatchObject({ kind: 'tool', name: 'icon', from: 'Icons' });
    expect(cmds[0].input).toBeUndefined();
  });

  it('a project\'s older copy of a pack is offered its update', async () => {
    const { packUpdates } = await import('../src/packs.ts');
    const { doc } = newProject({ name: 'T', width: 1000, height: 600, fps: 30, duration: 2 });
    doc.assets.charts = { type: 'module', src: 'plugins/charts.js', name: 'Charts' } as never;
    doc.assets.mine = { type: 'module', src: 'plugins/mine.js', name: 'Mine' } as never;
    const packs = [{ file: 'charts.js', name: 'Charts', version: '1.1.0' }, { file: 'icons.js', name: 'Icons', version: '1.0.0' }];
    expect(packUpdates(doc, packs, { 'plugins/charts.js': '1.0.0' })).toEqual([
      { assetId: 'charts', name: 'Charts', file: 'charts.js', src: 'plugins/charts.js', from: '1.0.0', to: '1.1.0' },
    ]);
    // the same version, a newer copy, and a file that is not a pack's: nothing offered
    expect(packUpdates(doc, packs, { 'plugins/charts.js': '1.1.0' })).toEqual([]);
    expect(packUpdates(doc, packs, { 'plugins/charts.js': '1.2.0' })).toEqual([]);
    expect(packUpdates(doc, packs, { 'plugins/mine.js': '0.0.1' })).toEqual([]);
  });
});

describe('codeview', () => {
  it('lexes the languages it says, nothing dropped', () => {
    // the name a const declares is its own kind (drawn as a plain name in the kit's colours: plan P13.1)
    expect(lex('const a = "x"; // c', 'js').map((t) => t.kind)).toEqual(['kw', 'ws', 'cdecl', 'ws', 'op', 'ws', 'str', 'punct', 'ws', 'com']);
    const py = lex('def f(x):\n\treturn 1', 'py');
    expect(py[0]).toMatchObject({ text: 'def', kind: 'kw' });
    // the newline and its tab are one whitespace token
    expect(py.find((t) => t.text.includes('\t'))).toEqual({ text: '\n\t', kind: 'ws' });
    expect(lex('def f(x):\n\treturn 1', 'py').map((t) => t.text).join('')).toBe('def f(x):\n\treturn 1');
    expect(lex('s = "日本"', 'py').map((t) => t.text).join('')).toBe('s = "日本"');
    // a token colour the eye follows: the identifier called like a function is its own kind
    expect(lex('ship()', 'js')[0].kind).toBe('fn');
    // an object's key is its own kind (drawn as before in the kit's colours: plan P13.1)
    expect(lex('{"a": 1}', 'json').map((t) => t.kind)).toContain('key');
    expect(lex('# head', 'sh')[0].kind).toBe('com');
  });

  it('the eleven older languages keep their look in the kit colours, character for character (plan P13.1)', () => {
    // each character as the kit draws it before the finer kinds: a accent, s second accent, c comment, i text
    const SAMPLES: Record<string, string> = {
  js: "import { ship } from './ship.js';\n// ready?\nexport async function go(n = 2) {\n  const s = `x${n}` + \"a\\\"b\";\n  if (n > 0x1F) return ship(n, true, null);\n  obj.prop = this.value ?? undefined; /* done */\n}",
  ts: "interface User { name: string; age?: number }\nconst u: User = { name: 'Ada', age: 36 } as const;\nexport type Id = keyof User;\nfunction id<T>(x: T): T { return x; }",
  py: "import os\n# comment\ndef greet(name: str = \"you\") -> None:\n    \"\"\"Say hi.\"\"\"\n    if name is not None and len(name) > 3:\n        print(f'hi {name}', True)\n    return None\nclass Dog(Animal): pass",
  rs: "use std::io;\nfn main() -> Result<(), String> {\n    let mut v: Vec<i32> = vec![1, 2, 3];\n    // sum\n    let s = r#\"raw\"#;\n    match v.len() { 0 => Ok(()), _ => Err(\"x\".to_string()) }\n}\nimpl<'a> Foo<'a> {}",
  go: "package main\nimport \"fmt\"\nfunc main() {\n\tx := []int{1, 2}\n\tch := make(chan int)\n\tgo func() { ch <- 1 }()\n\tfmt.Println(`raw`, x, nil) // ok\n}",
  sh: "#!/bin/bash\nset -e\nfor f in *.txt; do\n  echo \"file: ${f}\" && cat \"$f\" | wc -l\ndone\nbuild() { npm run build; }\nexport PATH=$HOME/bin:$PATH",
  json: "{\n  \"name\": \"tramme\",\n  \"version\": 2,\n  \"ok\": true,\n  \"list\": [1.5, -3e2, null],\n  \"nested\": { \"a\": \"b\" }\n}",
  css: "/* card */\n@media (max-width: 600px) {\n  .card > #title:hover {\n    color: #fff;\n    margin: 0 1.5rem;\n    transition: opacity 200ms ease;\n    font-family: \"Inter\", sans-serif;\n  }\n}",
  html: "<!DOCTYPE html>\n<!-- page -->\n<div class=\"box\" id='main'>\n  <a href=\"/x\">Link &amp; more</a>\n  <img src=\"a.png\" alt=\"\"/>\n</div>",
  yaml: "# config\nname: tramme\nversion: 2\nenabled: true\nlist:\n  - a\n  - \"b c\"\nanchor: &base\n  key: ~\nref: *base\n---",
  sql: "-- top users\nSELECT u.id, COUNT(*) AS n\nFROM users u\nLEFT JOIN orders o ON o.user_id = u.id\nWHERE u.name LIKE 'A%' AND \"Col\" IS NOT NULL\nGROUP BY u.id ORDER BY n DESC LIMIT 10;",
};
    const BEFORE: Record<string, string> = {
     "js": "aaaaaa i iiii i aaaa sssssssssssi cc cccccc aaaaaa aaaaa aaaaaaaa aaii i ii i   aaaaa i i sssssss i ssssssi   aa ii i iiiii aaaaaa aaaaiii aaaai aaaaii   iiiiiiii i aaaaiiiiii ii aaaaaaaaai cc cccc cc i",
     "ts": "aaaaaaaaa iiii i iiiii aaaaaai iiiii aaaaaa i aaaaa ii iiii i i iiiii sssssi iiii ii i aa aaaaai aaaaaa iiii ii i aaaaa iiiii aaaaaaaa iiiiiiii iii i i aaaaaa ii i",
     "py": "aaaaaa ii c ccccccc aaa aaaaaiiiiii iii i sssssi ii aaaai     ssssss ssssss     aa iiii aa aaa aaaa aaa aaaiiiiii i ii         aaaaaiisss sssssssi aaaai     aaaaaa aaaa aaaaa aaaiiiiiiiii aaaa",
     "rs": "aaa iiiiiiii aa aaaaii ii iiiiiiiiii iiiiiii i     aaa aaa ii iiiiiiii i iiiiiii ii iii     cc ccc     aaa i i ssssssssi     aaaaa iiaaaii i i ii aaiiiii i ii aaaisssiaaaaaaaaaiii i i aaaaisss sssssii ii",
     "go": "aaaaaaa iiii aaaaaa sssss aaaa aaaaii i  i ii iiiiiiii ii  ii ii aaaaiaaaa iiii  aa aaaaii i ii ii i iii  iiiiaaaaaaaisssssi ii aaai cc cc i",
     "sh": "ccccccccccc aaa ii aaa i aa iiiiii aa   iiii ssssss sssss ii iii ssss i ii ii aaaa aaaaaii i iii iii iiiiii i aaaaaa iiiiiiiiiiiiiiiiiiii",
     "json": "i   iiiiiii ssssssssi   iiiiiiiiii ii   iiiii aaaai   iiiiiii iiiii iiiii aaaaii   iiiiiiiii i iiii sss i i",
     "css": "cc cccc cc aaaaaa iiiiiiiiiii iiiiii i   aaaaa i aaaaaaiiiiii i     iiiiii aaaai     iiiiiii i iiiiiii     iiiiiiiiiii iiiiiii iiiii iiiii     iiiiiiiiiiii sssssssi iiiiiiiiiii   i i",
     "html": "aaaaaaaaa aaaaa cccc cccc ccc aaaa iiiiiisssss iiissssssi   aa iiiiissssiiiii iiiii iiiiaaai   aaaa iiiisssssss iiiissii aaaaai",
     "yaml": "c cccccc iiiii iiiiii iiiiiiii i iiiiiiii aaaa iiiii   i i   i ss ss iiiiiii aaaaa   iiii a iiii aaaaa iii",
     "sql": "cc ccc ccccc aaaaaa iiiii aaaaaiii aa i aaaa iiiii i aaaa aaaa iiiiii i aa iiiiiiiii i iiii aaaaa iiiiii aaaa ssss aaa iiiii aa aaa aaaa aaaaa aa iiii aaaaa aa i aaaa aaaaa iii"
    };
    const accent = new Set(['kw', 'fn', 'builtin', 'const', 'tag', 'sel', 'deco', 'del']);
    const kit = (k: string) => (k === 'com' ? 'c' : accent.has(k) ? 'a' : k === 'str' ? 's' : 'i');
    for (const [lang, code] of Object.entries(SAMPLES)) {
      expect(lex(code, lang).map((t) => [...t.text].map((ch) => (/\s/.test(ch) ? ' ' : kit((t as { kit?: string }).kit ?? t.kind))).join('')).join(''), lang).toBe(BEFORE[lang]);
    }
  });

  it('reads the newer languages: strings with code inside, escapes, parameters, markup split (plan P13.1)', () => {
    const kinds = (code: string, lang: string) => lex(code, lang).filter((t) => t.kind !== 'ws').map((t) => `${t.kind}:${t.text}`);
    // a template's code coloured as code by a theme, drawn as the string by the kit
    const tpl = lex('`a${n.x}b`', 'js');
    expect(tpl.map((t) => t.kind)).toEqual(['str', 'tplp', 'id', 'punct', 'prop', 'tplp', 'str']);
    expect(tpl.every((t) => t.kind === 'str' || (t as { kit?: string }).kit === 'str')).toBe(true);
    expect(kinds('printf("%d\\n", n);', 'c')).toEqual(['fn:printf', 'punct:(', 'str:"', 'esc:%d', 'esc:\\n', 'str:"', 'punct:,', 'id:n', 'punct:)', 'punct:;']);
    expect(kinds('function f(a, b = 1) {}', 'js').filter((k) => k.startsWith('param'))).toEqual(['param:a', 'param:b']);
    expect(kinds('const add = (x, y) => x + y;', 'js').slice(0, 7)).toEqual(['kw:const', 'cdecl:add', 'op:=', 'punct:(', 'param:x', 'punct:,', 'param:y']);
    expect(kinds('echo "hi $USER" | wc -l', 'sh')).toEqual(['builtin:echo', 'str:"hi ', 'var:$USER', 'str:"', 'op:|', 'cmd:wc', 'opt:-l']);
    expect(kinds('<a href="/x">', 'html')).toEqual(['tagp:<', 'tag:a', 'attr:href', 'punct:=', 'str:"/x"', 'punct:>']);
    expect(kinds('puts "Hi #{name}"', 'rb')).toEqual(['builtin:puts', 'str:"Hi ', 'tplp:#{', 'id:name', 'tplp:}', 'str:"']);
    expect(kinds('local t = setmetatable({}, M)', 'lua')).toEqual(['kw:local', 'id:t', 'op:=', 'builtin:setmetatable', 'punct:(', 'punct:{', 'punct:}', 'punct:,', 'id:M', 'punct:)']);
    // every language keeps the whole text
    const any = 'x = "a" // b\n# c\n<d e="f">';
    for (const lang of (codeview.nodes as unknown as { props: { lang: { options: string[] } } }[])[0].props.lang.options) expect(lex(any, lang).map((t) => t.text).join(''), lang).toBe(any);
  });

  it('draws a named theme: its panel, its colours, each readable on it (plan P13.1)', () => {
    const drawn: { style: string; text: string }[] = [];
    const ctx = new Proxy({ measureText: (s: string) => ({ width: String(s).length * 10 }) } as Record<string, unknown>, {
      get: (t, k: string) => (k in t ? t[k] : k === 'fillText' ? (text: string) => drawn.push({ style: String(t.fillStyle), text }) : k === 'fill' ? () => drawn.push({ style: String(t.fillStyle), text: '' }) : () => {}),
      set: (t, k: string, v) => { t[k] = v; return true; },
    }) as never;
    const props = { code: 'const a = "x"; // note', lang: 'js', theme: 'github-dark', from: '', progress: 1, highlight: [], size: 20, panel: [600, 300], ink: '#ffffff', accent: '#2ec4b6', accent2: '#2ec4b6', plate: '#000000', font: null };
    codeview.nodes[0].render.canvas2d!(ctx, props as never, { frame: 0 } as never);
    expect(drawn[0]).toEqual({ style: '#24292e', text: '' });
    const of = (text: string) => drawn.find((d) => d.text === text)!.style;
    expect(of('const')).toBe('#f97583');
    expect(of('"x"')).toBe('#9ecbff');
    for (const d of drawn.slice(1)) expect(contrastOf(d.style, '#24292e'), d.text).toBeGreaterThanOrEqual(d.text.startsWith('//') ? 3 : 4.5);
    // every theme's colours read on its own panel
    for (const name of Object.keys(codeview.THEMES)) {
      const colour = codeview.themeColours(name, 'js'), plate = (codeview.THEMES as Record<string, { plate: string }>)[name].plate;
      for (const kind of ['kw', 'str', 'num', 'fn', 'id', 'type', 'com']) expect(contrastOf(colour(kind), plate), `${name} ${kind}`).toBeGreaterThanOrEqual(kind === 'com' ? 3 : 4.5);
    }
    // the still in SVG takes the theme too
    const svg = (codeview.nodes[0] as unknown as { export: { svg(p: object): string } }).export.svg({ ...props, progress: 0.5 });
    expect(svg).toContain('fill="#24292e"');
    expect(svg).toContain('fill="#f97583"');
  });

  it('diffs two versions by their shared tokens', () => {
    const d = tokenDiff(lex('a+b', 'js'), lex('a-b', 'js'));
    expect(d.kept).toEqual([[0, 0], [2, 2]]);
    expect(d.removed).toEqual([1]);
    expect(d.added).toEqual([1]);
    expect(tokenDiff(lex('a', 'js'), []).kept).toEqual([]);
    expect(tokenDiff([], lex('a', 'js')).added).toEqual([0]);
  });

  it('types at an uneven, seeded, readable rhythm', () => {
    const a = typingTimes('hello', 1), b = typingTimes('hello', 1), c = typingTimes('hello', 2);
    expect(a.every((t, i) => i === 0 || t > a[i - 1])).toBe(true);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    // a pause at the line's end
    const lines = typingTimes('ab\ncd', 3);
    expect(lines[3] - lines[1]).toBeGreaterThan(2 / 18);
  });

  it('reads the session script', () => {
    expect(parseSession('$ npm test\n...\n> 3 passed')).toEqual([
      { kind: 'cmd', text: 'npm test' },
      { kind: 'wait', text: '...', seconds: 1 },
      { kind: 'out', text: '3 passed', runs: [{ text: '3 passed', colour: null }] },
    ]);
    expect(parseSession('$ build\n... 2.5')).toContainEqual({ kind: 'wait', text: '... 2.5', seconds: 2.5 });
    // a progress bar filling over its seconds, its label kept
    expect(parseSession('[###] 2 installing')).toEqual([{ kind: 'bar', text: 'installing', seconds: 2 }]);
  });

  it('maps the ANSI colours of the output to the tokens, written either way', () => {
    const ESC = String.fromCharCode(27), B = String.fromCharCode(92);
    expect(ansiRuns(`${ESC}[32mok${ESC}[0m done`)).toEqual([{ text: 'ok', colour: 'accent' }, { text: ' done', colour: null }]);
    expect(ansiRuns(`${B}e[31mfail${B}e[0m`)).toEqual([{ text: 'fail', colour: 'accent2' }]);
    expect(ansiRuns(`${B}x1b[2mdim`)).toEqual([{ text: 'dim', colour: 'dim' }]);
    // the plain text of a line drops the codes
    expect(parseSession(`> ${ESC}[32m3 passed${ESC}[0m`)[0].text).toBe('3 passed');
  });

  it('lexes YAML and SQL', () => {
    const yaml = lex('name: tramme\nport: 8080 # dev', 'yaml').filter((t) => t.kind !== 'ws');
    expect(yaml.map((t) => t.kind)).toEqual(['key', 'punct', 'id', 'key', 'punct', 'num', 'com']);
    const sql = lex("SELECT name FROM users WHERE id = 'a';", 'sql').filter((t) => t.kind !== 'ws');
    expect(sql.slice(0, 4).map((t) => t.kind)).toEqual(['kw', 'id', 'kw', 'id']);
    expect(sql.find((t) => t.text === "'a'")?.kind).toBe('str');
  });

  it('reads its colours at 4.5:1 against the panel', () => {
    expect(contrastOf(readable('#2a2f36', '#0D1117'), '#0D1117')).toBeGreaterThanOrEqual(4.5);
    expect(contrastOf(readable('#e0e0e0', '#ffffff'), '#ffffff')).toBeGreaterThanOrEqual(4.5);
    // already readable: unchanged; a token not resolved to hex: unchanged
    expect(readable('#ffffff', '#0D1117')).toBe('#ffffff');
    expect(readable('@accent', '#0D1117')).toBe('@accent');
  });

  it('the tool cuts a long file to what fits and says so, in both formats', async () => {
    const big = Array.from({ length: 2000 }, (_, i) => `const v${i} = ${i};`).join('\n');
    for (const [w, h] of [[1920, 1080], [1080, 1920]] as [number, number][]) {
      const { doc } = newProject({ name: 'T', width: w, height: h, fps: 30, duration: 8 });
      const out = await runTool(codeview.tools[0], doc, { code: big, lang: 'js', size: 24, title: 'big.js' });
      const next = applyOps(doc, out.ops).doc;
      const cid = Object.keys(next.compositions).find((k) => k.startsWith('code-'))!;
      const layer = Object.values(next.compositions[cid].layers).find((l) => l.type === 'codeview.code')!;
      const panel = layer.props!.panel as [number, number];
      expect((layer.props!.code as string).split('\n').length).toBeLessThanOrEqual(maxLines(panel[1], 24));
      if (w === 1920) expect(out.text).toMatch(/left out/);
    }
  });

  it('the legibility check flags small type in either format', () => {
    const placed = (props: object, name: string) => ({ id: name.toLowerCase(), layer: { name, type: 'codeview.code' }, node: { type: 'codeview.code' }, props, opacity: 1, box: null });
    const run = (width: number, height: number, size: number) => codeview.checks[0].run({
      doc: {}, compId: 'main', comp: { width, height }, registry: null, evaluator: null, step: 0.25,
      samples: [{ t: 0, layers: [placed({ code: 'const a = 1', size, panel: [900, 500] }, 'Code')] }],
    } as never) as { message: string }[];
    expect(run(1920, 1080, 20).length).toBeGreaterThan(0);
    expect(run(1080, 1920, 26).length).toBeGreaterThan(0);
    expect(run(1920, 1080, 26)).toEqual([]);
  });

  it('falls back without a kit', async () => {
    const doc = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 6 }).doc;
    const r = await runTool(codeview.tools[0], doc, { code: 'const a = 1;' });
    expect(r.ops.length).toBeGreaterThan(0);
  });

  it('fits 9:16', async () => {
    const doc = newProject({ name: 'T', width: 1080, height: 1920, fps: 30, duration: 6 }).doc;
    const r = await runTool(codeview.tools[0], doc, { code: 'function ship(x) {\n  return x + 1;\n}', title: 'ship.js' });
    for (const b of boxesOf(applyOps(doc, r.ops).doc)) expect(inside(b, 1080, 1920)).toBe(true);
  });
});

describe('rhythm', () => {
  const analysis = { kind: 'audio-analysis', beats: [1.0, 2.5], downbeats: [1.0], sections: [], duration: 6, rate: 50, envelope: { rms: [], low: [], mid: [], high: [] } };
  const build = (cutAt: [number, number]) => {
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 6 });
    doc.assets['analysis-music'] = { type: 'json', src: 'assets/analyses/music.json' } as never;
    doc.compositions.main.layers.a = { type: 'video', in: 0, out: cutAt[0], props: { video: 'v' } } as never;
    doc.compositions.main.layers.b = { type: 'video', in: cutAt[1], out: 6, props: { video: 'v' } } as never;
    const ctx = { doc, compId: 'main', comp: doc.compositions.main, registry: null, evaluator: null, step: 0.25, samples: [], data: (id: string) => (id === 'analysis-music' ? analysis : undefined) };
    return ctx as never;
  };
  const runOne = (ctx: never, name: string) => (rhythm.checks.find((c) => c.name === name)!.run(ctx) as unknown[]).length;

  it('hears the cuts that miss the beats', () => {
    expect(offBeat([1.0, 2.04], [1.0, 2.5], 30)).toEqual([2.04]);
    expect(offBeat([1.0, 2.5], [1.0, 2.5], 30)).toEqual([]);
  });

  it('hears a film that plods', () => {
    expect(evenShots([2, 2.1, 1.95, 2.05])).toBe(true);
    expect(evenShots([1, 3, 2, 5])).toBe(false);
    expect(evenShots([2, 2, 2])).toBe(false);
  });

  it('reads the distance of two colours as the eye does', () => {
    expect(deltaE('#ffffff', '#ffffff')).toBe(0);
    expect(deltaE('#ff0000', '#fe0101')).toBeLessThan(10);
    expect(deltaE('#ff0000', '#00ff00')).toBeGreaterThan(10);
    expect(paletteDrift(['#ff0000'], ['#fe0101']).far).toEqual([]);
    expect(paletteDrift(['#ff0000'], ['#00ff00']).far).toEqual(['#ff0000']);
    expect(paletteDrift(['#ff0000'], []).tooMany).toBe(false);
  });

  it('flags the type a scale would not', () => {
    expect(typeDrift(['A', 'B', 'C'], [40, 42])).toEqual({ faces: true, sizes: [[40, 42]] });
    expect(typeDrift(['A'], [40, 43.5])).toEqual({ faces: false, sizes: [[40, 43.5]] });
    expect(typeDrift(['A'], [40, 44.5])).toEqual({ faces: false, sizes: [] });
    expect(typeDrift(['A', 'B'], [40, 60, 90])).toEqual({ faces: false, sizes: [] });
    expect(typeDrift(['A', 'B'], [40, 40])).toEqual({ faces: false, sizes: [] });
  });

  it('the four checks flag the off-beat film alone, and stay silent on the one that lands', () => {
    const off = build([1.0, 2.04]), on = build([1.0, 2.5]);
    expect(runOne(off, 'off-beat')).toBe(1);
    expect(runOne(on, 'off-beat')).toBe(0);
    for (const name of ['even-shots', 'palette-drift', 'type-drift']) {
      expect(runOne(off, name)).toBe(0);
      expect(runOne(on, name)).toBe(0);
    }
  });
});

describe('screencast', () => {
  const W = 256, H = 192;
  /** a frame: white, with a filled square at x, y (and an optional shade elsewhere) */
  const frame = (squares: [number, number][]): Uint8ClampedArray => {
    const px = new Uint8ClampedArray(W * H * 4).fill(240);
    for (const [x, y] of squares) for (let dy = 0; dy < 20; dy++) for (let dx = 0; dx < 20; dx++) {
      const i = ((y + dy) * W + (x + dx)) * 4;
      px[i] = 20; px[i + 1] = 20; px[i + 2] = 20;
    }
    return px;
  };

  it('finds where the picture changed, and only there', () => {
    const a = frame([[10, 10]]), b = frame([[40, 40]]);
    const box = activity(a, b, W, H)!;
    expect(box).not.toBeNull();
    // both squares inside, the page around them left out
    expect(box.x).toBeLessThanOrEqual(10);
    expect(box.y).toBeLessThanOrEqual(10);
    expect(box.x + box.w).toBeGreaterThanOrEqual(60);
    expect(box.y + box.h).toBeGreaterThanOrEqual(60);
    expect(box.w).toBeLessThan(W * 0.7);
    expect(activity(a, a, W, H)).toBeNull();
  });

  it('keys the zoom in, held, and out before a page change, never over 2.5', () => {
    const regions = [
      { t: 0, box: null },
      { t: 1, box: { x: 40, y: 40, w: 40, h: 40 } },
      { t: 2, box: { x: 42, y: 42, w: 40, h: 40 } },
      { t: 3, box: { x: 0, y: 0, w: W, h: H } }, // the page change: a full-frame change
      { t: 4, box: null },
    ];
    const keys = zoomKeys(regions, { w: W, h: H });
    expect(keys.every((k) => k.scale <= 2.5)).toBe(true);
    // never faster than the check allows (1.5× a second)
    for (let i = 1; i < keys.length; i++) if (keys[i].t > keys[i - 1].t) expect(Math.abs(keys[i].scale - keys[i - 1].scale) / (keys[i].t - keys[i - 1].t)).toBeLessThanOrEqual(1.5 + 1e-6);
    const zoomed = keys.filter((k) => k.scale > 1);
    expect(zoomed.length).toBeGreaterThan(0);
    // out again before the page change (its keys back at 1 by 2.6)
    const last = keys.at(-1)!;
    expect(last.scale).toBe(1);
    expect(last.t).toBeLessThanOrEqual(2.6);
    // nothing anywhere when the whole frame changes each time
    expect(zoomKeys([{ t: 0, box: { x: 0, y: 0, w: W, h: H } }, { t: 1, box: { x: 0, y: 0, w: W, h: H } }], { w: W, h: H })).toEqual([]);
  });

  it('marks the clicks, after a still stretch', () => {
    const clicks = clicksOf([
      { t: 0, box: null },
      { t: 2, box: { x: 100, y: 100, w: 20, h: 20 } },
    ], { w: W, h: H });
    expect(clicks).toEqual([{ t: 2, x: 110, y: 110 }]);
    // one right after activity is not a click
    expect(clicksOf([
      { t: 1, box: { x: 0, y: 0, w: 60, h: 60 } },
      { t: 1.1, box: { x: 100, y: 100, w: 20, h: 20 } },
    ], { w: W, h: H })).toEqual([]);
  });

  it('samples a 30-minute recording one look a second, and says so', async () => {
    expect(sampleTimes(1800)).toHaveLength(1800);
    expect(sampleTimes(1800)[1]).toBeCloseTo(1);
    expect(sampleTimes(60).length).toBeGreaterThan(60);
    const { doc } = newProject({ name: 'T', width: 1280, height: 720, fps: 30, duration: 1800 });
    doc.assets.rec = { type: 'video', src: 'assets/video/rec.mp4', name: 'Rec' } as never;
    doc.compositions.main.layers.rec = { type: 'video', in: 0, out: 1800, props: { video: 'rec' } } as never;
    doc.compositions.main.order = ['rec'];
    const px = { data: frame([]), w: W, h: H };
    const out = await runTool(screencast.tools[0], doc, {}, { extra: { readStill: async () => px } });
    expect(out.text).toMatch(/1 800|a second/);
    expect(out.ops.length).toBeGreaterThan(0);
  });

  it('keys the zooms on the layer, ordinary keys, in both formats', async () => {
    for (const [w, h] of [[1920, 1080], [1080, 1920]] as [number, number][]) {
      const doc = newProject({ name: 'T', width: w, height: h, fps: 30, duration: 8 }).doc;
      doc.assets.rec = { type: 'video', src: 'assets/video/rec.mp4', name: 'Rec' } as never;
      doc.compositions.main.layers.rec = { type: 'video', in: 0, out: 8, transform: { position: [w / 2, h / 2] }, props: { video: 'rec', size: [w, h] } } as never;
      doc.compositions.main.order = ['rec'];
      // a still page, a click, activity: the same regions whatever the format
      const regions = (t: number) => (t < 2 ? { t, box: null } : t < 4 ? { t, box: { x: Math.round(w * 0.4), y: Math.round(h * 0.4), w: Math.round(w * 0.12), h: Math.round(w * 0.12) } } : { t, box: null });
      const px = frame([[40, 40]]);
      const out = await runTool(screencast.tools[0], doc, {}, { extra: { readStill: async (t: number) => ({ data: px, w, h, ...(t < 0 ? {} : {}) }), ...{} } });
      void regions;
      expect(out.ops.length).toBeGreaterThan(0);
      for (const b of boxesOf(applyOps(doc, out.ops).doc)) expect(inside(b, w, h), `${w}x${h} ${JSON.stringify(b)} ${JSON.stringify(out.ops.map((o) => o.path))}`).toBe(true);
    }
    // about a second alone, several when the whole suite shares the machine: the default of five seconds is too tight
  }, 30_000);
});

describe('handmade', () => {
  it('holds a value on its block of frames, whichever instant of it asks', () => {
    expect(held(0.1, 30, 2)).toBe(held(0.066, 30, 2));
    expect(held(5 / 30, 30, 2)).toBe(held(4 / 30, 30, 2));
    expect(held(7 / 30, 30, 2)).not.toBe(held(4 / 30, 30, 2));
  });

  it('nudges by the seed and the step, the same every time', () => {
    expect(jitter(7, 3, 0.6)).toEqual(jitter(7, 3, 0.6));
    expect(jitter(7, 3, 0.6)).not.toEqual(jitter(8, 3, 0.6));
    expect(jitter(7, 4, 0.6)).not.toEqual(jitter(7, 3, 0.6));
    expect(Math.abs(jitter(7, 3, 0.6)[0])).toBeLessThanOrEqual(0.6);
  });

  it('draws the same hand for the same seed, another for another', () => {
    const b = { x: 0, y: 0, w: 300, h: 160 };
    expect(roughPath('rect', b, 7)).toEqual(roughPath('rect', b, 7));
    expect(JSON.stringify(roughPath('rect', b, 7))).not.toBe(JSON.stringify(roughPath('rect', b, 8)));
    for (const kind of ['line', 'arrow', 'rect', 'ellipse', 'bracket'] as const) {
      const paths = roughPath(kind, b, 3);
      expect(paths.length).toBeGreaterThanOrEqual(2);
      for (const p of paths) {
        expect(p.v.length).toBeGreaterThan(1);
        expect(p.closed).toBe(false);
      }
    }
    const hatch = hachure(b, -41, 10, 5);
    expect(hatch.length).toBeGreaterThan(3);
    for (const p of hatch) expect(p.v).toHaveLength(2);
    expect(hachure(b, -41, 10, 5)).toEqual(hatch);
  });

  it('the twos hold a linear key across its block, and boil answers any frame in any order', () => {
    const linear = (t: number) => t * 30;
    const ctxAt = (t: number) => ({ t, fps: 30, base: linear, keys: null, keyValues: null, index: 0, count: 1, seed: 3 });
    const mod = handmade.modifiers[0];
    expect(mod.type).toBe('twos');
    expect(mod.apply(linear(4 / 30), { n: 2, jitter: 0 }, ctxAt(4 / 30))).toBe(mod.apply(linear(5 / 30), { n: 2, jitter: 0 }, ctxAt(5 / 30)));
    expect(mod.apply(linear(6 / 30), { n: 2, jitter: 0 }, ctxAt(6 / 30))).not.toBe(mod.apply(linear(4 / 30), { n: 2, jitter: 0 }, ctxAt(4 / 30)));
    // any frame in any order: the boil offset at 37 is the one reached after 0 to 36
    const alone = boilAt(37, 1, 1.5, 2);
    let reached: number[] | null = null;
    for (let f = 0; f <= 37; f++) reached = boilAt(f, 1, 1.5, 2);
    expect(reached).toEqual(alone);
  });

  it('the annotation follows a moving layer, its keys one offset away', async () => {
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 6 });
    doc.compositions.main.layers.t = {
      type: 'text', name: 'Key line', in: 0, out: 6,
      transform: { position: { $k: [{ t: 0, v: [400, 300] }, { t: 2, v: [900, 500] }] } },
      props: { text: 'the number that matters', size: 64 },
    } as never;
    doc.compositions.main.order = ['t'];
    const out = await runTool(handmade.tools[0], doc, { kind: 'circle', layer: 't' });
    const next = applyOps(doc, out.ops).doc;
    const mark = Object.values(next.compositions.main.layers).find((l) => l.type === 'sketch.shape')!;
    const keys = (mark.transform!.position as { $k: { t: number; v: number[] }[] }).$k;
    expect(keys.map((k) => k.t)).toEqual([0, 2]);
    // the same offset at both keys: the mark rides the layer
    expect(keys[0].v[0] - 400).toBeCloseTo(keys[1].v[0] - 900, 0);
    expect(keys[0].v[1] - 300).toBeCloseTo(keys[1].v[1] - 500, 0);
    expect(validate(next, registryOf())).toEqual([]);
  });

  it('falls back without a kit', async () => {
    const doc = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 6 }).doc;
    doc.compositions.main.layers.t = { type: 'text', name: 'Line', props: { text: 'hold this', size: 64 } } as never;
    doc.compositions.main.order = ['t'];
    const r = await runTool(handmade.tools[0], doc, { kind: 'underline' });
    expect(r.ops.length).toBeGreaterThan(0);
  });

  it('fits 9:16', async () => {
    const doc = newProject({ name: 'T', width: 1080, height: 1920, fps: 30, duration: 6 }).doc;
    doc.compositions.main.layers.t = { type: 'text', name: 'Line', props: { text: 'the point', size: 72, align: 'center' }, transform: { position: [540, 900] } } as never;
    doc.compositions.main.order = ['t'];
    const r = await runTool(handmade.tools[0], doc, { kind: 'circle', layer: 't' });
    for (const b of boxesOf(applyOps(doc, r.ops).doc)) expect(inside(b, 1080, 1920)).toBe(true);
  });
});

describe('chat', () => {
  it('reads the script, accents and emoji whole', () => {
    const lines = parseScript('A: hi 👋\nB: [2s] yo');
    expect(lines).toEqual([{ who: 'A', text: 'hi 👋' }, { who: 'B', text: 'yo', at: 2 }]);
    const accented = parseScript('Zoé: ça va ?');
    expect(accented).toEqual([{ who: 'Zoé', text: 'ça va ?' }]);
  });

  it('times the lines by reading', () => {
    expect(readingTime('one two three')).toBeCloseTo(1.21, 1);
    expect(readingTime('')).toBeCloseTo(0.9, 2);
    // a reply that takes thought pauses longer before it types
    const tl = chat.timeline('A: hello there\nB: ok\nA: a much longer answer that takes thought');
    expect(tl.items[2].typing).toBeGreaterThan(tl.items[0].typing);
    expect(tl.items[0].read).toBeCloseTo(readingTime('hello there'), 2);
    // the owner of the phone (the second voice) sends: no typing indicator before their lines
    expect(tl.items[1].typing).toBe(0);
  });

  it('keeps each sender on their side, however many lines they send in a row', () => {
    expect(chat.sidesOf(parseScript('A: hi\nA: you there?\nB: yes\nB: why\nA: look'))).toEqual([false, false, true, true, false]);
  });

  it('drops the notifications one after the other over the progress', () => {
    const wins = [0, 1, 2].map((i) => chat.noticeWindow(i, 3));
    for (const w of wins) expect(w.from + w.span).toBeLessThanOrEqual(1);
    expect(wins[1].from).toBeGreaterThan(wins[0].from);
    expect(wins[2].from).toBeGreaterThan(wins[1].from);
  });

  it('cuts a line into text and the pack\'s emoji pictures', () => {
    expect(chat.runsOf('so 👀 now', { '👀': 'emoji-eyes' })).toEqual([{ text: 'so ' }, { emoji: 'emoji-eyes', ch: '👀' }, { text: ' now' }]);
    expect(chat.runsOf('plain', {})).toEqual([{ text: 'plain' }]);
  });

  it('keeps the last message in view', () => {
    expect(scrollFor([100, 100, 100], 250)[2]).toBe(50);
    expect(scrollFor([100, 100], 400)).toEqual([0, 0]);
  });

  it('the reading check flags a message pushed away too fast', () => {
    const placed = (script: string, span: number) => ({ id: 'thread', layer: { name: 'Thread', type: 'chat.thread' }, node: { type: 'chat.thread' }, props: { script, size: 30, progress: { $k: [{ t: 0, v: 0 }, { t: span, v: 1 }] } }, opacity: 1, box: null });
    const comp = { width: 1080, height: 1920, fps: 30, duration: 10 };
    const run = (script: string, span: number) => chat.checks[0].run({ doc: {}, compId: 'main', comp, registry: null, evaluator: null, step: 0.25, samples: [{ t: 0, layers: [placed(script, span)] }] } as never) as { severity: string }[];
    const script = 'A: hello there\nB: a longer answer\nC: final line';
    expect(run(script, 12).filter((i) => i.severity === 'warning').length).toBe(0);
    expect(run(script, 4).some((i) => i.severity === 'warning')).toBe(true);
  });

  it('the tool times a thread, full frame in 9:16 and in the phone in 16:9', async () => {
    const script = 'A: are you seeing this?\nB: just landed 👀\nA: no way';
    for (const [w, h] of [[1080, 1920], [1920, 1080]] as [number, number][]) {
      const { doc } = newProject({ name: 'T', width: w, height: h, fps: 30, duration: 12 });
      const out = await runTool(chat.tools[0], doc, { script });
      expect(out.ops.length).toBeGreaterThan(0);
      for (const b of boxesOf(applyOps(doc, out.ops).doc)) expect(inside(b, w, h)).toBe(true);
      expect(out.text).toMatch(/timed by reading/);
    }
  });
});

describe('emoji', () => {
  const index = {
    emoji: [
      { name: 'partying face', file: 'partying-face.svg', codepoint: '1F389', keywords: ['partying', 'face'] },
      { name: 'fire', file: 'fire.svg', codepoint: '1F525', keywords: ['fire'] },
      { name: 'sparkles', file: 'sparkles.svg', codepoint: '2728', keywords: ['sparkles'] },
    ],
  };

  it('finds by name, keyword and character', () => {
    expect(searchEmoji(index, 'party')).toContain('partying face');
    expect(searchEmoji(index, 'fire')[0]).toBe('fire');
    expect(searchEmoji(index, '🔥')[0]).toBe('fire');
    expect(searchEmoji(index, 'zzzq')).toEqual([]);
  });

  it('places the emoji as picture layers, only the files used copied', async () => {
    const data = readFileSync(new URL('../../../plugins/emoji/index.json', import.meta.url), 'utf8');
    const { doc } = newProject({ name: 'T', width: 1080, height: 1920, fps: 30, duration: 6 });
    const written = new Map<string, string>();
    const out = await runTool(emoji.tools[0], doc, { emoji: 'fire, sparkles', layout: 'row', size: 240 }, {
      files: { 'index.json': data },
      extra: { writeFile: async (path: string, text: string) => { written.set(path, text as string); return path; } },
    });
    const next = applyOps(doc, out.ops).doc;
    const images = Object.values(next.assets).filter((x) => x.type === 'image');
    expect(images).toHaveLength(2);
    expect(written.size).toBe(2);
    const layers = Object.values(next.compositions.main.layers).filter((l) => l.type === 'image');
    expect(layers).toHaveLength(2);
    for (const b of boxesOf(next)) expect(inside(b, 1080, 1920)).toBe(true);
  });
});

describe('maps', () => {
  const places = JSON.parse(readFileSync(new URL('../../../plugins/maps/places.json', import.meta.url), 'utf8')).places;
  const countries = JSON.parse(readFileSync(new URL('../../../plugins/maps/countries-110m.json', import.meta.url), 'utf8')).countries;

  it('reads the regions of a country, packed small, and names them by name, code or group (plan P7.1)', async () => {
    expect(unpackRing([2000, 48000, 500, -250, -500, 250])).toEqual([[2, 48], [2.5, 47.75], [2, 48]]);
    expect(unpackRing({ pts: [[1, 2]] })).toEqual([[1, 2]]);
    const fr = JSON.parse(readFileSync(new URL('../../../plugins/maps/regions/FR.json', import.meta.url), 'utf8'));
    const index = JSON.parse(readFileSync(new URL('../../../plugins/maps/regions/index.json', import.meta.url), 'utf8'));
    expect(index.FR.count).toBe(fr.regions.length);
    expect(fr.regions.length).toBe(101);
    const finistere = fr.regions.find((r: any) => r.code === 'FR-29');
    expect(regionNamed(finistere, ['bretagne'])).toBe(true);
    expect(regionNamed(finistere, ['FR-29'])).toBe(true);
    expect(regionNamed(finistere, ['Normandie'])).toBe(false);
    // its outline sits where Finistère is: about 4° west, 48° north
    const pts = finistere.rings.map(unpackRing).flat();
    const lon = pts.reduce((a: number, q: number[]) => a + q[0], 0) / pts.length, lat = pts.reduce((a: number, q: number[]) => a + q[1], 0) / pts.length;
    expect(Math.abs(lon + 4.2)).toBeLessThan(0.8);
    expect(Math.abs(lat - 48.2)).toBeLessThan(0.6);
    // values by a region's code, kept apart from a country of the same name
    const v = valuesByCountry([{ code: 'FR-29', v: 3 }, { code: 'France', v: 9 }], { low: '#000000', high: '#FFFFFF' }, [{ name: 'France', iso: 'FR' }], [{ ...finistere, country: 'France' }]);
    expect(v.fill.get(regionId(finistere))).toBe('rgb(0,0,0)');
    expect(v.fill.get('France')).toBe('rgb(255,255,255)');
    // the tool keeps the regions of the countries shown, and highlights a group named among them
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 6 });
    const written = new Map<string, string>();
    const out = await runTool(maps.tools[0], doc, { places: 'Rennes, Bretagne', regions: true }, { extra: { writeFile: async (p: string, d: string) => { written.set(p, d); return p; } } });
    const atlas = JSON.parse([...written.values()][0]);
    expect(atlas.regions).toHaveLength(101);
    expect(atlas.regions[0].rings[0].pts[0]).toHaveLength(2);
    const layer: any = Object.values((out.ops as any[]).find((o) => o.path.startsWith('/compositions/') && o.value.layers)!.value.layers)[0];
    expect(layer.props.highlight).toEqual(['Bretagne']);
    await expect(runTool(maps.tools[0], doc, { places: 'Rennes, Atlantis', regions: true })).rejects.toThrow(/Atlantis/);
  });

  it('finds and writes places and countries in French (plan P7.2)', async () => {
    expect(findPlace(places, countries, 'Mayence', 'fr')[0]).toMatchObject({ name: 'Mainz', label: 'Mayence', kind: 'place' });
    expect(findPlace(places, countries, 'Londres', 'fr')[0]).toMatchObject({ name: 'London', label: 'Londres' });
    expect(findPlace(places, countries, 'Allemagne', 'fr')[0]).toMatchObject({ name: 'Germany', label: 'Allemagne', kind: 'country' });
    // a French name found from an English project too, written in English there; the curly apostrophe folded
    expect(findPlace(places, countries, 'Londres')[0].label).toBe('London');
    expect(findPlace(places, countries, 'Côte d’Ivoire')[0].name).toBe("Côte d'Ivoire");
    // France has no code in the atlas (-99): its own is known
    expect(isoOf({ name: 'France', iso: '-99' })).toBe('FR');
    expect(countryName({ name: 'Benin', iso: 'BJ' }, 'fr')).toBe('Bénin');
    expect(valuesByCountry([{ pays: 'Allemagne', v: 2 }, { pays: 'FR', v: 4 }], { low: '#000000', high: '#FFFFFF' }, countries).matched).toBe(2);
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 6 });
    (doc as any).meta = { ...(doc as any).meta, lang: 'fr' };
    const out = await runTool(maps.tools[0], doc, { places: 'Londres, Mayence' });
    const layer: any = Object.values((out.ops as any[]).find((o) => o.path.startsWith('/compositions/') && o.value.layers)!.value.layers)[0];
    expect(layer.props.pins.map((x: any) => x.name)).toEqual(['Londres', 'Mayence']);
  });

  it('places bubbles by country or by their own coordinates, and draws a route along its length (plan P7.3)', async () => {
    const shapes = { countries: countries.filter((c: any) => ['Brazil', 'Australia'].includes(c.name)) };
    const b = bubblesOf([{ iso: 'BR', v: 400 }, { iso: 'AU', v: 100 }], { valueShape: 'bubbles' }, shapes);
    expect(b.hi).toBe(400);
    expect(b.bubbles.map((x: any) => x.name)).toEqual(['Brazil', 'Australia']);
    expect(b.bubbles[0].lon).toBeLessThan(-40);
    const own = bubblesOf({ columns: [{ key: 'ville' }, { key: 'lon' }, { key: 'lat' }, { key: 'n' }], rows: [{ ville: 'Cotonou', lon: 2.43, lat: 6.37, n: 9 }] }, { valueShape: 'bubbles' }, { countries: [] });
    expect(own.bubbles).toEqual([{ name: 'Cotonou', value: 9, lon: 2.43, lat: 6.37 }]);
    // half the length: the first segment whole, nothing of the second line
    const half = trackSoFar([[[0, 0], [10, 0]], [[20, 0], [30, 0]]], 0.5);
    expect(half).toEqual([[[0, 0], [10, 0]]]);
    expect(trackSoFar([[[0, 0], [10, 0]]], 0.25)).toEqual([[[0, 0], [2.5, 0]]]);
    // the tool frames the map on a route brought in, keeps the countries it crosses, draws it on over the shot
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 6 });
    (doc as any).assets.ride = { type: 'json', src: 'assets/data/ride.json', name: 'Ride' };
    const route = { format: 'tramme/track', name: 'Ride', lines: [[[2.29, 48.86], [6.6, 46.5]]], points: [] };
    const out = await runTool(maps.tools[0], doc, { track: 'Ride' }, { extra: { readText: async (p: string) => (p === 'assets/data/ride.json' ? JSON.stringify(route) : null) } });
    const layer: any = Object.values((out.ops as any[]).find((o) => o.path.startsWith('/compositions/') && o.value.layers)!.value.layers)[0];
    expect(layer.props.track).toBe('ride');
    expect(layer.props.trackProgress.$k.map((k: any) => k.v)).toEqual([0, 1]);
    expect(layer.name).toBe('Map · Ride');
    await expect(runTool(maps.tools[0], doc, { track: 'nothing' })).rejects.toThrow(/no route brought in/);
  });

  it('turns a globe, cuts a country at its rim, and copies the relief into the project once (plan P7.4)', async () => {
    expect(spunLon(0, 90, 1)).toBe(90);
    expect(spunLon(170, 20, 1)).toBe(-170);
    expect(spunLon(10, -30, 2)).toBe(-50);
    // a point behind the globe: none, or on the rim when asked
    expect(project('ortho', [180, 0], { center: [0, 0] })).toBeNull();
    const rim = project('ortho', [120, 10], { center: [0, 0], limb: true })!;
    expect(Math.hypot(rim[0], rim[1])).toBeCloseTo(0.5, 6);
    expect(rim[0]).toBeGreaterThan(0);
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 6 });
    const written = new Map<string, string>();
    const out = await runTool(maps.tools[0], doc, { places: 'Brazil', relief: true, spin: 12 }, { extra: { writeFile: async (p: string, d: string) => { written.set(p, d); return p; } } });
    const relief = JSON.parse(written.get('assets/maps/relief-1024.json')!);
    expect([relief.width, relief.height, atob(relief.grey).length]).toEqual([1024, 512, 1024 * 512]);
    const layer: any = Object.values((out.ops as any[]).find((o) => o.path.startsWith('/compositions/') && o.value.layers)!.value.layers)[0];
    expect(layer.props.relief).toBe('maps-relief');
    expect(layer.props.spin).toBe(12);
  });

  it('frames a street plan and sets the overseas of France in insets (plan P7.5)', async () => {
    const boxes = insetBoxes([{ at: 'bottom-left' }, { at: 'bottom-left' }, { at: 'top-right' }, { at: 'nowhere' }], 1920, 1080);
    expect(boxes[0].x).toBeCloseTo(-960 + 43.2);
    expect(boxes[1].x).toBeGreaterThan(boxes[0].x + boxes[0].w);
    expect(boxes[2].x + boxes[2].w).toBeCloseTo(960 - 43.2);
    expect(boxes[2].y).toBeLessThan(0);
    expect(boxes[3].x).toBeGreaterThan(boxes[1].x);
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 6 });
    (doc as any).assets.quartier = { type: 'json', src: 'assets/data/quartier.json', name: 'Quartier' };
    const plan = { format: 'tramme/streets', name: 'Quartier', bounds: [2.42, 6.36, 2.44, 6.37], ways: { major: [[[2.42, 6.365], [2.44, 6.365]]] }, attribution: '© OpenStreetMap contributors' };
    const out = await runTool(maps.tools[0], doc, { streets: 'Quartier' }, { extra: { readText: async (p: string) => (p === 'assets/data/quartier.json' ? JSON.stringify(plan) : null) } });
    const layer: any = Object.values((out.ops as any[]).find((o) => o.path.startsWith('/compositions/') && o.value.layers)!.value.layers)[0];
    expect(layer.props).toMatchObject({ streets: 'quartier', projection: 'mercator' });
    expect(layer.props.zoom).toBeGreaterThan(1000);
    expect(Math.abs(layer.props.centerX - 2.43)).toBeLessThan(0.01);
    const fr = await runTool(maps.tools[0], doc, { places: 'Paris', overseas: true });
    const map: any = Object.values((fr.ops as any[]).find((o) => o.path.startsWith('/compositions/') && o.value.layers)!.value.layers)[0];
    expect(map.props.insets.map((x: any) => x.name)).toEqual(['Guadeloupe', 'Martinique', 'Guyane', 'La Réunion', 'Mayotte']);
    expect(map.props.insets.every((x: any) => x.zoom > 20)).toBe(true);
  });

  it('projects the world it says, the globe refusing its far side', () => {
    expect(project('equirect', [0, 0])).toEqual([0, 0]);
    // the plate carrée is twice as wide as it is tall: a degree is a degree each way
    expect(project('equirect', [90, 45])).toEqual([0.25, -0.125]);
    expect(project('ortho', [180, 0], { center: [0, 0] })).toBeNull();
    expect(project('ortho', [0, 0], { center: [0, 0] })).toEqual([0, 0]);
    expect(project('naturalEarth', [180, 0])![0]).toBeCloseTo(0.5, 3);
  });

  it('finds places with accents folded, aliases known, ambiguity a question', () => {
    expect(findPlace(places, countries, 'sao paulo')[0].name).toBe('São Paulo');
    expect(findPlace(places, countries, 'Zurich')[0].name).toBe('Zürich');
    // an ambiguous name: several answers, the biggest first
    const springfield = findPlace(places, countries, 'springfield');
    expect(springfield.length).toBeGreaterThan(1);
    expect(springfield[0].pop).toBeGreaterThanOrEqual(springfield[1].pop);
    expect(findPlace(places, countries, 'Paris')[0].country).toBe('France');
    expect(findPlace(places, countries, 'NYC')[0].name).toContain('New York');
    expect(findPlace(places, countries, 'zzzq')).toEqual([]);
  });

  it('flies the great circle the short way, and lands the zoom exactly', () => {
    const gc = greatCircle([0, 0], [90, 0], 8);
    expect(gc[4]).toEqual([45, 0]);
    expect(gc[0]).toEqual([0, 0]);
    expect(gc[8]).toEqual([90, 0]);
    // the antimeridian: Los Angeles to Tokyo crosses the Pacific, not Europe
    const pacific = greatCircle([-118, 34], [139.7, 35.7], 16);
    const lons = pacific.map((p) => p[0]);
    expect(Math.max(...lons)).toBeLessThan(180);
    const path = zoomPath({ center: [0, 0], zoom: 1 }, { center: [10, 20], zoom: 4 });
    expect(path(0)).toEqual({ center: [0, 0], zoom: 1 });
    expect(path(1)).toEqual({ center: [10, 20], zoom: 4 });
    // it zooms out on the way: the middle sees more world than either end
    expect(path(0.5).zoom).toBeLessThan(2);
  });

  it('the tool writes only the shapes the map shows', async () => {
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 6 });
    const written = new Map<string, string>();
    const out = await runTool(maps.tools[0], doc, { places: 'Lyon, Dakar', route: true }, { extra: { writeFile: async (p: string, d: string) => { written.set(p, d); return p; } } });
    expect(out.ops.length).toBeGreaterThan(0);
    const atlas = written.get([...written.keys()][0])!;
    expect(atlas).toBeDefined();
    const data = JSON.parse(atlas);
    expect(data.countries.map((c: { name: string }) => c.name).sort()).toEqual(['France', 'Senegal']);
    const full = readFileSync(new URL('../../../plugins/maps/countries-50m.json', import.meta.url), 'utf8');
    expect(atlas.length).toBeLessThan(full.length * 0.05);
    for (const b of boxesOf(applyOps(doc, out.ops).doc)) expect(inside(b, 1920, 1080)).toBe(true);
  });
});

describe('audiogram', () => {
  it('the bars read the bands, linear between the frames', () => {
    // one band, four frames: 0.2, 0.3, 0.4, 0.5 — the bars walk it
    const bands = [[0.2, 0.3, 0.4, 0.5]];
    expect(barsAt(bands, 10, 0.05, 1)).toEqual([0.25]); // exactly between two frames: the mean
    expect(barsAt(bands, 10, 0.0, 1)).toEqual([0.2]);
    expect(barsAt(bands, 10, 0.3, 1)).toEqual([0.5]);
    // two bands, both read; an empty analysis stays silent
    expect(barsAt([[0.2, 0.6], [0.4, 0.8]], 10, 0.05, 2).map((v) => +v.toFixed(6))).toEqual([0.4, 0.6]);
    expect(barsAt([], 10, 0, 4)).toEqual([0, 0, 0, 0]);
  });

  it('the tool builds the clip from an analysis with bands, and refuses one without', async () => {
    const analysis = JSON.stringify({ version: 1, kind: 'audio-analysis', duration: 60, rate: 50, envelope: { rms: [], low: [], mid: [], high: [] }, onsets: [], tempo: null, beats: [], downbeats: [], sections: [], bands: Array.from({ length: 32 }, () => [0.2, 0.5]) });
    for (const [w, h] of [[1080, 1920], [1920, 1080]] as [number, number][]) {
      const { doc } = newProject({ name: 'T', width: w, height: h, fps: 30, duration: 30 });
      doc.assets.talk = { type: 'audio', src: 'assets/audio/talk.mp3', name: 'Talk' } as never;
      doc.assets['analysis-talk'] = { type: 'json', src: 'assets/analyses/talk.json' } as never;
      const out = await runTool(audiogram.tools[0], doc, { asset: 'talk', name: 'The Show' }, { extra: { readText: async () => analysis } });
      const next = applyOps(doc, out.ops).doc;
      const cid = Object.keys(next.compositions).find((k) => k.startsWith('audiogram-'))!;
      const wave = Object.values(next.compositions[cid].layers).find((l) => l.type === 'audiogram.wave')!;
      expect(wave.props!.analysis).toBe('analysis-talk');
      expect(out.text).toMatch(/bands/);
      for (const b of boxesOf(next)) expect(inside(b, w, h)).toBe(true);
    }
    const { doc } = newProject({ name: 'T', width: 1080, height: 1920, fps: 30, duration: 30 });
    doc.assets.talk = { type: 'audio', src: 'assets/audio/talk.mp3' } as never;
    doc.assets['analysis-talk'] = { type: 'json', src: 'assets/analyses/talk.json' } as never;
    await expect(runTool(audiogram.tools[0], doc, { asset: 'talk' }, { extra: { readText: async () => '{"kind":"audio-analysis"}' } })).rejects.toThrow(/bands/);
  });

  it('the analysis asset stays bounded: 30 minutes under 6 MB', () => {
    // the bands are saved at 12.5 Hz, two decimals: 32 bands x 22 500 frames for half an hour
    const frame = JSON.stringify({ bands: Array.from({ length: 32 }, () => [0.42]) });
    const perFrame = frame.length - '[]'.length;
    expect(perFrame * 12.5 * 1800).toBeLessThan(6e6);
  });
});

describe('math', () => {
  const glyphs = JSON.parse(readFileSync(new URL('../../../plugins/math/glyphs.json', import.meta.url), 'utf8'));
  const B = String.fromCharCode(92);

  it('parses the subset it says, and names its errors', () => {
    const f = parseTex(B + 'frac{a}{b}');
    expect(f.t).toBe('frac');
    expect((f as { a: { ch: string } }).a.ch).toBe('a');
    expect((f as { b: { ch: string } }).b.ch).toBe('b');
    expect(() => parseTex(B + 'foo')).toThrow(/position 0/);
    expect(parseTex('x^2')).toMatchObject({ t: 'script', base: { ch: 'x' }, sup: { ch: '2' } });
    expect(parseTex(B + 'alpha')).toEqual({ t: 'sym', ch: 'α' });
    expect((parseTex(B + 'begin{pmatrix} a & b ' + B + B + ' c & d ' + B + 'end{pmatrix}') as { rows: unknown[][] }).rows).toHaveLength(2);
    expect(parseTex(B + 'sum_{i=1}^{n}')).toMatchObject({ t: 'big', ch: '∑' });
  });

  it('lays x^2 with the 2 smaller and higher, the same every time', () => {
    const L = layout(parseTex('x^2'), 48, glyphs);
    // the variable in the font's math italic, the figure upright
    const x = L.placed.find((p) => p.id === 'x#1')!;
    const two = L.placed.find((p) => p.id === '2#1')!;
    expect(x.glyph).toBe('𝑥');
    expect(two.glyph).toBe('2');
    expect(two.scale).toBeLessThan(x.scale);
    expect(two.y).toBeLessThan(x.y);
    expect(JSON.stringify(L)).toBe(JSON.stringify(layout(parseTex('x^2'), 48, glyphs)));
  });

  it('matches the symbols two formulas share, the a with the a', () => {
    const A = layout(parseTex('a+b'), 48, glyphs), Bm = layout(parseTex('b+a'), 48, glyphs);
    const pairs = matchSymbols(A, Bm);
    const sym = (id: string) => id.split('#')[0];
    const ofA = (i: number) => sym(A.placed[i].id), ofB = (j: number) => sym(Bm.placed[j].id);
    expect(pairs.map(([i, j]) => [ofA(i), ofB(j)])).toContainEqual(['a', 'a']);
    expect(pairs.map(([i, j]) => [ofA(i), ofB(j)])).toContainEqual(['b', 'b']);
    expect(pairs).toHaveLength(3);
  });

  it('the tool lays the formula and copies the glyphs, in both formats', async () => {
    for (const [w, h] of [[1920, 1080], [1080, 1920]] as [number, number][]) {
      const { doc } = newProject({ name: 'T', width: w, height: h, fps: 30, duration: 8 });
      const out = await runTool(math.tools[0], doc, { tex: 'a^2 + b^2 = c^2' });
      const next = applyOps(doc, out.ops).doc;
      expect(Object.values(next.assets).some((x) => x.name === 'Math glyphs')).toBe(true);
      expect(out.text).toMatch(/STIX Two Math/);
      for (const b of boxesOf(next)) expect(inside(b, w, h)).toBe(true);
    }
  });

  it('steps through a derivation term by term, a term lit or framed (plan P10.1)', async () => {
    // a mark round its glyphs: their ink inside its box, the box wider for a frame
    const L = layout(parseTex('2x + ' + B + 'hl{3} = ' + B + 'boxed{7}'), 48, glyphs);
    expect(L.marks.map((m: any) => m.kind)).toEqual(['hl', 'boxed']);
    for (const m of L.marks as any[]) for (const q of L.placed.slice(m.from, m.to)) {
      const b = glyphs.glyphs[q.glyph].bounds;
      expect(q.x + b[0] * q.scale).toBeGreaterThanOrEqual(m.x);
      expect(q.x + b[2] * q.scale).toBeLessThanOrEqual(m.x + m.w);
      expect(q.y + b[1] * q.scale).toBeGreaterThanOrEqual(m.y);
      expect(q.y + b[3] * q.scale).toBeLessThanOrEqual(m.y + m.h);
    }
    // the terms: 2x, + 3, = 7; the frame keeps its glyphs' ids, so the 7 matches a 7 that is not framed
    expect(L.terms).toBe(3);
    expect(L.placed.map((q: any) => q.term)).toEqual([0, 0, 1, 1, 2, 2]);
    expect(L.placed.map((q: any) => q.id)).toEqual(layout(parseTex('2x + 3 = 7'), 48, glyphs).placed.map((q: any) => q.id));
    // the first term moves first, the last starts once the others are on their way
    expect(termProgress(0.3, 0, 3)).toBeGreaterThan(termProgress(0.3, 2, 3));
    expect(termProgress(0.3, 2, 3)).toBe(0);
    expect([termProgress(1, 0, 3), termProgress(1, 2, 3)]).toEqual([1, 1]);
    // where a layer stands: its TeX and its steps, one a line
    expect(formulasOf({ tex: 'a', steps: 'b\n\n c ' })).toEqual(['a', 'b', 'c']);
    expect([stepAt(3, 0), stepAt(3, 1.25), stepAt(3, 9)]).toEqual([{ from: 0, to: 1, f: 0 }, { from: 1, to: 2, f: 0.25 }, { from: 1, to: 2, f: 1 }]);
    // drawn at every step: a lit band filled behind, a frame stroked round
    for (const step of [0, 0.5, 1, 1.5, 2, 3]) {
      const ctx = recorder();
      math.nodes[0].render.canvas2d!(ctx, { tex: '2x + 3 = 7', steps: '2x = 7 - 3\n2x = ' + B + 'hl{4}\nx = ' + B + 'boxed{2}', step, glyphs: 'g', progress: 1, size: 48, colours: {}, fill: '#fff', accent: '#2ec4b6', accent2: '#2ec4b6' } as never, { layerId: 'f', t: 1, frame: 30, fps: 30, width: 1920, height: 1080, duration: 6, asset: () => glyphs, assetInfo: () => ({}), assetUrl: () => '' } as never);
      const n = ctx.calls.filter((c) => c.startsWith('roundRect(')).length;
      // the lit 4 arrives with the second step; at the end the frame round the 2 takes over
      expect(n, String(step)).toBe(step >= 1.5 ? 1 : 0);
    }
    // the tool: the first formula written on, then each step a change held long enough to read
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 8 });
    const out = await runTool(math.tools[0], doc, { tex: '2x + 3 = 7', steps: ['2x = 7 - 3', '2x = 4', 'x = ' + B + 'boxed{2}'] });
    const f = (out.ops.find((o: any) => o.path.startsWith('/compositions/')) as any).value.layers.f;
    expect(f.props.steps.split('\n')).toHaveLength(3);
    const keys = f.props.step.$k as { t: number; v: number }[];
    expect(keys.map((k) => k.v)).toEqual([0, 1, 1, 2, 2, 3]);
    for (let i = 1; i < keys.length; i++) expect(keys[i].t).toBeGreaterThan(keys[i - 1].t);
    expect(keys[0].t).toBeGreaterThanOrEqual(f.props.progress.$k[1].t);
    expect(keys[keys.length - 1].t).toBeLessThan(f.out);
    expect(out.text).toMatch(/3 steps term by term/);
    await expect(runTool(math.tools[0], doc, { tex: 'a', steps: ['b', B + 'foo'] })).rejects.toThrow(/step 2/);
  });

  it('draws vectors, the matrices and a variation table (plan P10.2)', async () => {
    // a vector's arrow over its letter, a segment's line ending in the arrow's head over its name
    const v = layout(parseTex(B + 'vec{v}'), 48, glyphs);
    const vv = v.placed.find((q: any) => q.id === 'v#1')!, arrow = v.placed.find((q: any) => q.id === 'vec#1')!;
    expect(arrow.y + glyphs.glyphs['→'].bounds[3] * arrow.scale).toBeLessThan(vv.y + glyphs.glyphs[vv.glyph].bounds[1] * vv.scale);
    const ab = layout(parseTex(B + 'overrightarrow{AB}'), 48, glyphs);
    const line = ab.placed.find((q: any) => q.rule)!;
    expect(line.rule).toBeGreaterThan(ab.width * 0.6);
    // each matrix with its delimiters, stretched over its rows; none for a bare matrix
    const delims = (env: string) => layout(parseTex(`${B}begin{${env}} 1 & 0 ${B}${B} 0 & 1 ${B}end{${env}}`), 48, glyphs).placed.filter((q: any) => q.stretch).map((q: any) => q.glyph).join('');
    expect([delims('pmatrix'), delims('bmatrix'), delims('vmatrix'), delims('Bmatrix'), delims('matrix')]).toEqual(['()', '[]', '||', '{}', '']);
    expect(() => parseTex(`${B}begin{bmatrix} 1 ${B}end{pmatrix}`)).toThrow(/end\{bmatrix\}/);
    // a variation table: its rows' kinds read from what they hold
    const rows = 'x: -' + B + 'infty, 1, +' + B + 'infty\nf\'(x): -, 0, +\nf(x): +' + B + 'infty, ' + B + 'searrow, -2, ' + B + 'nearrow, +' + B + 'infty';
    expect(parseVariations(rows).rows.map((r: any) => r.kind)).toEqual(['x', 'sign', 'var']);
    expect(() => parseVariations('x: 0, 1\nf: 1, /, 2, /')).toThrow(/3 entries/);
    expect(() => parseVariations('x: 0, 1, 2\nf: a, b')).toThrow(/3 values/);
    const L = variationLayout(rows, 40, glyphs);
    const [xr, sr, vr] = L.rows;
    const mid = (c: any) => c.x + c.laid.width / 2;
    // each value under its x, the zero of the derivative under the 1, the minimum low between two highs
    expect(mid(vr.cells[1])).toBeCloseTo(mid(xr.cells[1]), 0);
    expect(mid(sr.cells.find((c: any) => c.tex === '0'))).toBeCloseTo(mid(xr.cells[1]), 0);
    expect(vr.cells.map((c: any) => c.level)).toEqual(['high', 'low', 'high']);
    expect(vr.arrows.map((a: any) => a.dir)).toEqual(['down', 'up']);
    expect(vr.arrows[0].y1).toBeGreaterThan(vr.arrows[0].y0);
    expect(vr.arrows[1].y1).toBeLessThan(vr.arrows[1].y0);
    // drawn: nothing but the frame at the start, every arrow with its head at the end
    const draw = (progress: number) => { const ctx = recorder(); math.nodes[1].render.canvas2d!(ctx, { rows, glyphs: 'g', progress, size: 40, fill: '#fff', accent: '#2ec4b6' } as never, { asset: () => glyphs } as never); return ctx.calls; };
    expect(draw(0).filter((c) => c.startsWith('bezierCurveTo('))).toHaveLength(0);
    expect(draw(1).filter((c) => c.startsWith('lineTo(')).length).toBeGreaterThan(draw(0.6).filter((c) => c.startsWith('lineTo(')).length);
    // the tool: the glyphs copied, the table fitted to the frame, revealed over time
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 8 });
    const out = await runTool(math.tools[1], doc, { rows: rows.split('\n') });
    const next = applyOps(doc, out.ops).doc;
    const layer = (out.ops.find((o: any) => o.path.startsWith('/compositions/')) as any).value.layers.t;
    expect(layer.type).toBe('math.variations');
    expect(layer.props.progress.$k.map((k: any) => k.v)).toEqual([0, 1]);
    expect(Object.values(next.assets).some((x: any) => x.name === 'Math glyphs')).toBe(true);
    expect(out.text).toMatch(/3 values of x/);
  });

  it('draws a figure whose construction follows a moving point (plan P10.3)', async () => {
    const text = 'A = (0, 0)\nB = (4, 0)\nC = (1, 3) -> (3, 2)\npolygon A B C\nH = foot C A B\nsegment C H\nM = mid A C\nI = cross A B C H\ncircle M A\nangle B A C\nright C H B';
    const fig = parseGeometry(text);
    expect(fig.defs.map((d: any) => d.kind)).toEqual(['at', 'at', 'at', 'foot', 'mid', 'cross']);
    // the foot, the midpoint and the crossing follow C as it moves
    for (const m of [0, 0.5, 1]) {
      const P = geometryPoints(fig, m) as Record<string, number[]>;
      const C = [1 + 2 * m, 3 - m];
      expect(P.C).toEqual(C);
      expect(P.H).toEqual([C[0], 0]);
      expect(P.M).toEqual([C[0] / 2, C[1] / 2]);
      expect(P.I[0]).toBeCloseTo(C[0], 9);
    }
    expect(() => parseGeometry('A = (0, 0)\nsegment A B')).toThrow(/"B" is not a point/);
    expect(() => parseGeometry('A = (0, 0)\nB = half A')).toThrow(/a point is/);
    expect(() => parseGeometry('A = (0, 0)\nhexagon A')).toThrow(/neither a point nor a part/);
    // in px: y up as on paper, every point inside the box at both ends of the move, the circle through A
    for (const m of [0, 1]) {
      const L = geometryLayout(text, m, 800, 600) as any;
      for (const [x, y] of Object.values(L.points) as number[][]) { expect(Math.abs(x)).toBeLessThan(400); expect(Math.abs(y)).toBeLessThan(300); }
      expect(L.points.C[1]).toBeLessThan(L.points.A[1]);
      const circle = L.parts.find((q: any) => q.kind === 'circle');
      expect(Math.hypot(L.points.A[0] - circle.at[0], L.points.A[1] - circle.at[1])).toBeCloseTo(circle.r, 6);
      // the right angle's square sits at the foot
      const sq = L.parts[L.parts.length - 1].pts;
      expect(Math.hypot(sq[1][0] - L.points.H[0], sq[1][1] - L.points.H[1])).toBeGreaterThan(0);
    }
    // drawn on in order: more strokes as the progress goes
    const strokes = (progress: number) => { const ctx = recorder(); math.nodes[2].render.canvas2d!(ctx, { figure: text, glyphs: 'g', progress, motion: 0, size: [800, 600], labelSize: 32, fill: '#fff', accent: '#2ec4b6' } as never, { asset: () => glyphs } as never); return ctx.calls.filter((c) => c.startsWith('stroke(')).length; };
    expect(strokes(0)).toBe(0);
    expect(strokes(0.5)).toBeGreaterThan(0);
    expect(strokes(1)).toBeGreaterThan(strokes(0.5));
    // the tool: drawn on, then the moving point carried
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 8 });
    const out = await runTool(math.tools[2], doc, { figure: text.split('\n') });
    const layer = (out.ops.find((o: any) => o.path.startsWith('/compositions/')) as any).value.layers.g;
    expect(layer.props.motion.$k[0].t).toBeGreaterThan(layer.props.progress.$k[1].t);
    expect(out.text).toMatch(/6 points and 5 parts/);
  });

  it('plots a function with its tangent and the area under it (plan P10.4)', async () => {
    // read without eval: the usual signs, powers right to left, products without their sign, functions and constants
    expect(parseExpr('2x^2 - 3x + 1')(2)).toBe(3);
    expect(parseExpr('-x^2')(3)).toBe(-9);
    expect(parseExpr('2^3^2')(0)).toBe(512);
    expect(parseExpr('3(x+1)')(1)).toBe(6);
    expect(parseExpr('sin^2 x + cos^2 x')(0.7)).toBeCloseTo(1, 12);
    expect(parseExpr('e^x')(1)).toBeCloseTo(Math.E, 12);
    expect(() => parseExpr('x + y')).toThrow(/"y" at position 4/);
    expect(() => parseExpr('(x + 1')).toThrow(/bracket left open/);
    expect(() => parseExpr('x; alert(1)')).toThrow(/is not part of a formula/);
    expect([tickStep(10, 5), tickStep(7, 6), tickStep(0.3, 6)]).toEqual([2, 2, 0.05]);
    // the curve on its axes: y read from it, the tangent's slope the derivative, the area the integral
    const L = plotLayout({ expr: 'x^2/4 - 1', xMin: -5, xMax: 5, tangentAt: 2, areaFrom: -2, areaTo: 2 }, 900, 560) as any;
    expect(L.y0).toBeLessThan(-1);
    expect(L.y1).toBeGreaterThan(5.25);
    expect(L.tangent.slope).toBeCloseTo(1, 6);
    expect(L.area.value).toBeCloseTo(-8 / 3, 3);
    // the vertex on the x axis's side it should be: f(0) = −1 under the axis (y down in px)
    expect(L.Y(-1)).toBeGreaterThan(L.axisY);
    // a pole breaks the curve in two runs
    expect((plotLayout({ expr: '1/x', xMin: -3, xMax: 3 }, 900, 560) as any).runs).toHaveLength(2);
    // drawn: the curve's points grow with the progress, the tangent's dot once the curve reaches it
    const calls = (progress: number) => { const ctx = recorder(); math.nodes[3].render.canvas2d!(ctx, { expr: 'x^2/4 - 1', xMin: -5, xMax: 5, yMin: null, yMax: null, tangentAt: 2, areaFrom: null, areaTo: null, glyphs: 'g', progress, size: [900, 560], labelSize: 24, fill: '#fff', accent: '#2ec4b6' } as never, { asset: () => glyphs } as never); return ctx.calls; };
    const lines = (c: string[]) => c.filter((x) => x.startsWith('lineTo(')).length;
    expect(lines(calls(0.6))).toBeLessThan(lines(calls(1)));
    expect(calls(0.5).filter((x) => x.startsWith('arc(')).length).toBe(0);
    expect(calls(1).filter((x) => x.startsWith('arc(')).length).toBe(1);
    // the tool: the tangent sliding after the curve, then the area filling, its value said
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 8 });
    const out = await runTool(math.tools[3], doc, { expr: 'x^2/4 - 1', tangentFrom: -3, tangentTo: 3, areaFrom: -2, areaTo: 2 });
    const layer = (out.ops.find((o: any) => o.path.startsWith('/compositions/')) as any).value.layers.p;
    expect(layer.props.tangentAt.$k.map((k: any) => k.v)).toEqual([-3, 3]);
    expect(layer.props.areaTo.$k[0].t).toBeGreaterThan(layer.props.tangentAt.$k[1].t);
    expect(out.text).toMatch(/about -2\.66/);
    await expect(runTool(math.tools[3], doc, { expr: 'x +* 2' })).rejects.toThrow(/position/);
  });
});

describe('matter', () => {
  const square = { v: [[0, 0], [100, 0], [100, 100], [0, 100]], closed: true };

  it('walks a path at equal speed, its starts matched without a twist', () => {
    // nine points on a 100-square: the samples land on its corners, so the chords are the arcs
    const pts = resample(square, 9);
    expect(pts).toHaveLength(9);
    for (let i = 1; i < pts.length; i++) {
      const seg = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      expect(Math.abs(seg - 50)).toBeLessThan(1e-6);
    }
    const eight = resample(square, 8);
    expect(eight).toHaveLength(8);
    // an asymmetric shape's list rotated by 2: the answer is 2 (a square is its own every quarter turn)
    const blob = { v: [[0, 0], [120, -30], [200, 40], [160, 140], [40, 180], [-60, 120], [-80, 10]], closed: true };
    const shape = resample(blob, 24);
    const shift = shape.slice(-2).concat(shape.slice(0, -2)); // its vertex 0 stands where a's vertex 2 was
    expect(bestStart(shape, shift)).toBe(2);
    expect(bestStart(shape, shape)).toBe(0);
  });

  it('traces a circle the marching squares find whole, within a cell', () => {
    const R = 60, cx = 100, cy = 100;
    const loops = marchingSquares((x: number, y: number) => Math.hypot(x - cx, y - cy) < R ? 1 : 0, 200, 200, 10, 0.5);
    // the field is a step: take a smoother one for the interpolation
    const soft = marchingSquares((x: number, y: number) => 1 - Math.hypot(x - cx, y - cy) / R, 200, 200, 10, 0.001);
    expect(loops.length).toBeGreaterThanOrEqual(1);
    expect(soft).toHaveLength(1);
    const loop = soft[0];
    const dists = loop.map((pt: number[]) => Math.hypot(pt[0] - cx, pt[1] - cy));
    expect(Math.max(...dists)).toBeLessThan(R + 10);
    expect(Math.min(...dists)).toBeGreaterThan(R - 10);
    // closed: the loop comes back to its start
    expect(loop[0]).toEqual(loop[loop.length - 1]);
  });

  it('the liquid answers any frame in any order, the paper torn by its seed', () => {
    const alone = JSON.stringify(liquidField(3, 50 / 30, 6));
    let reached = '';
    for (let f = 0; f <= 50; f++) reached = JSON.stringify(liquidField(3, f / 30, 6));
    expect(reached).toBe(alone);
    expect(JSON.stringify(liquidField(3, 50 / 30, 6))).toBe(JSON.stringify(liquidField(3, 50 / 30, 6)));
    expect(JSON.stringify(liquidField(4, 50 / 30, 6))).not.toBe(alone);
    const e = tornEdge(400, 7, 16);
    expect(e.length).toBeGreaterThan(8);
    expect(tornEdge(400, 7, 16)).toEqual(e);
    expect(JSON.stringify(tornEdge(400, 8, 16))).not.toBe(JSON.stringify(e));
  });

  it('the nodes draw from the tokens, any frame in any order', async () => {
    for (const [w, h] of [[1920, 1080], [1080, 1920]] as [number, number][]) {
      const { doc } = newProject({ name: 'T', width: w, height: h, fps: 30, duration: 4 });
      doc.tokens.accent = { type: 'color', value: '#2EC4B6' } as never;
      doc.compositions.main.layers.m = { type: 'matter.morph', props: { progress: { $k: [{ t: 0, v: 0 }, { t: 1.2, v: 1 }] } } } as never;
      doc.compositions.main.layers.l = { type: 'matter.liquid', in: 1, out: 4, props: { progress: 1 } } as never;
      doc.compositions.main.order = ['m', 'l'];
      expect(validate(doc, registryOf())).toEqual([]);
    }
  });
});

describe('rigid bodies', () => {
  const ground = (y = -300) => ({
    gravity: [0, 900],
    bodies: [
      { id: 'b', kind: 'box', x: 0, y, w: 120, h: 120, mass: 1, inertia: 2400, restitution: 0.2, friction: 0.5 },
      { id: 'floor', kind: 'box', x: 0, y: 60, w: 3000, h: 80, static: true, mass: 0, inertia: 0, restitution: 0.2, friction: 0.5 },
    ],
  });
  const stack = () => ({
    gravity: [0, 900],
    bodies: [
      { id: 'a', kind: 'box', x: 0, y: -52, w: 100, h: 100, mass: 1, inertia: 1700, restitution: 0.1, friction: 0.6 },
      { id: 'b2', kind: 'box', x: 0, y: -154, w: 100, h: 100, mass: 1, inertia: 1700, restitution: 0.1, friction: 0.6 },
      { id: 'c', kind: 'box', x: 0, y: -256, w: 100, h: 100, mass: 1, inertia: 1700, restitution: 0.1, friction: 0.6 },
      { id: 'floor', kind: 'box', x: 0, y: 40, w: 3000, h: 80, static: true, mass: 0, inertia: 0, restitution: 0.1, friction: 0.6 },
    ],
  });

  it('a box resting on the ground stays still, and sleeps', () => {
    let w = ground();
    for (let k = 0; k < 240; k++) w = stepWorld(w, 1 / 30);
    const at = w.bodies[0].y;
    for (let k = 0; k < 60; k++) w = stepWorld(w, 1 / 30);
    expect(Math.abs(w.bodies[0].y - at)).toBeLessThan(0.5);
    expect((w.bodies[0] as unknown as { asleep: boolean }).asleep).toBe(true);
  });

  it('a stack of three holds', () => {
    let w = stack();
    for (let k = 0; k < 300; k++) w = stepWorld(w, 1 / 30);
    // the boxes stay level and roughly a hundred apart
    for (const b of w.bodies.slice(0, 3)) expect(Math.abs((b as unknown as { angle: number }).angle)).toBeLessThan(0.1);
    expect(w.bodies[1].y - w.bodies[0].y).toBeLessThan(-60);
    expect(w.bodies[2].y - w.bodies[1].y).toBeLessThan(-60);
  });

  it('any frame in any order: frame 90 reached directly equals frame 90 frame by frame', () => {
    const run = (steps: number) => { let w = stack() as never; for (let k = 0; k < steps; k++) w = stepWorld(w, 1 / 30) as never; return w; };
    const direct = run(90);
    let resumed = run(45);
    for (let k = 0; k < 45; k++) resumed = stepWorld(resumed, 1 / 30) as never;
    expect(JSON.stringify(resumed)).toBe(JSON.stringify(direct));
  });

  it('the bodies node validates and its letters pile up', async () => {
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 4 });
    doc.compositions.main.layers.p = { type: 'phys.bodies', props: {} } as never;
    doc.compositions.main.order = ['p'];
    expect(validate(doc, registryOf())).toEqual([]);
    // the drop's letters are bodies now: the state carries a world
    const node = physics.nodes.find((n) => n.type === 'phys.text-drop')!;
    const state = node.simulate!.init({ text: 'HEY', size: 100, per: 0.05, height: 1, bounciness: 0.3 } as never, { width: 1920, height: 1080 } as never) as { world: { bodies: { id: string; static?: boolean }[] }; t: number };
    expect(state.world.bodies.filter((b: { static?: boolean }) => !b.static)).toHaveLength(3);
    let s: { world: { bodies: { id: string; static?: boolean; asleep?: boolean }[] }; t: number } = state;
    for (let k = 0; k < 150; k++) s = node.simulate!.step(s, { text: 'HEY', size: 100, per: 0.05, height: 1, bounciness: 0.3 } as never, 1 / 30) as typeof s;
    const settled = s.world.bodies.filter((b: { static?: boolean }) => !b.static);
    expect(settled.every((b: { asleep?: boolean }) => b.asleep)).toBe(true);
  });
});

describe('charts', () => {
  it('the scale rounds up to a readable grid', () => {
    expect(niceMax(370)).toBe(400);
    expect(niceMax(0)).toBe(1);
    expect(niceMax(1200)).toBe(1500);
    expect(niceMax(-5)).toBe(1);
  });

  it('the bars sit centred in their slots', () => {
    const { slot, barW, x } = barSlots(400, 4);
    expect(slot).toBe(100);
    expect(barW).toBeCloseTo(62);
    expect(x(0)).toBeCloseTo(19);
    expect(x(3)).toBeCloseTo(319);
  });

  it('the line spans the plot, top at max', () => {
    const pts = linePoints(300, 100, [0, 50, 100], 100);
    expect(pts[0]).toEqual([0, 100]);
    expect(pts[2]).toEqual([300, 0]);
    expect(linePoints(300, 100, [], 1)).toEqual([]);
  });

  it('the donut slices sum to a full turn', () => {
    const arcs = donutArcs([1, 1, 2]);
    expect(arcs[0].share).toBeCloseTo(0.25);
    expect(arcs[2].a1 - arcs[0].a0).toBeCloseTo(Math.PI * 2);
    expect(arcs[0].a0).toBeCloseTo(-Math.PI / 2);
  });

  it('the data comes from the values, normalised', () => {
    expect(seriesOf({ values: [{ label: 'A', value: 1 }, { label: 'B', value: 'x' }] }, {} as never)).toEqual([{ label: 'A', value: 1 }]);
    expect(seriesOf({ values: null, data: 'd' }, { asset: () => ({ series: [{ label: 'X', value: 3 }] }) } as never)).toEqual([{ label: 'X', value: 3 }]);
    // a table brought in (plan P1): its first words for labels, the numbers after them for values, an empty cell left out
    const table = { format: 'tramme/table', columns: [{ key: 'Code', type: 'number' }, { key: 'Commune', type: 'string' }, { key: 'Population', type: 'number' }], rows: [{ Code: 75056, Commune: 'Paris', Population: 2133111 }, { Code: 13055, Commune: 'Marseille', Population: null }] };
    expect(seriesOf({ values: null, data: 'd' }, { asset: () => table } as never)).toEqual([{ label: 'Paris', value: 2133111 }]);
  });

  it('binds a chart to its table: columns, filter, groups, order, the first n and the rest (plan P3)', () => {
    const sales = { columns: [{ key: 'Région', type: 'string' }, { key: 'Mois', type: 'string' }, { key: 'Ventes', type: 'number' }, { key: 'Marge', type: 'number' }], rows: [
      { Région: 'Bretagne', Mois: 'jan', Ventes: 120, Marge: 30 }, { Région: 'Bretagne', Mois: 'fév', Ventes: 80, Marge: 12 },
      { Région: 'Normandie', Mois: 'jan', Ventes: 200, Marge: 50 }, { Région: 'Corse', Mois: 'jan', Ventes: 40, Marge: null },
      { Région: 'Alsace', Mois: 'jan', Ventes: 60, Marge: 9 }, { Région: 'Auvergne', Mois: 'jan', Ventes: 10, Marge: 2 },
    ] };
    expect(bindTable(sales).map((d: { label: string; value: number }) => d.label)).toEqual(['Bretagne', 'Bretagne', 'Normandie', 'Corse', 'Alsace', 'Auvergne']);
    expect(bindTable(sales, { labelColumn: 'mois', valueColumn: 'Marge' })).toEqual([{ label: 'jan', value: 30 }, { label: 'fév', value: 12 }, { label: 'jan', value: 50 }, { label: 'jan', value: 9 }, { label: 'jan', value: 2 }]);
    expect(bindTable(sales, { filter: 'Mois = jan; Ventes >= 60' }).map((d: { label: string; value: number }) => d.label)).toEqual(['Bretagne', 'Normandie', 'Alsace']);
    expect(bindTable(sales, { filter: 'Région ~ or' }).map((d: { label: string; value: number }) => d.label)).toEqual(['Normandie', 'Corse']);
    // equal values keep the table's order
    expect(bindTable(sales, { group: true, sort: 'down' })).toEqual([{ label: 'Bretagne', value: 200 }, { label: 'Normandie', value: 200 }, { label: 'Alsace', value: 60 }, { label: 'Corse', value: 40 }, { label: 'Auvergne', value: 10 }]);
    expect(bindTable(sales, { group: true, sort: 'down', top: 2, othersLabel: 'Autres' })).toEqual([{ label: 'Bretagne', value: 200 }, { label: 'Normandie', value: 200 }, { label: 'Autres', value: 110, others: true }]);
    expect(bindTable(sales, { group: true, top: 2, others: false })).toHaveLength(2);
    expect(bindTable(sales, { group: true, sort: 'label' }).map((d: { label: string; value: number }) => d.label)).toEqual(['Alsace', 'Auvergne', 'Bretagne', 'Corse', 'Normandie']);
    // the totals stay the totals: grouped and cut, the bars still add up to the table's sum
    const total = sales.rows.reduce((a, r) => a + r.Ventes, 0);
    expect(bindTable(sales, { group: true, sort: 'up', top: 3 }).reduce((a: number, d: { value: number }) => a + d.value, 0)).toBe(total);
    // inline values go through the same binding
    expect(bindTable([{ label: 'A', value: 1 }, { label: 'B', value: 3 }], { sort: 'down' })).toEqual([{ label: 'B', value: 3 }, { label: 'A', value: 1 }]);
    expect(rowPasses({ n: 'Île' }, 'n = île')).toBe(true);
    expect(rowPasses({ v: 1200 }, 'v > 1 000')).toBe(true);
    expect(rowPasses({ v: 5 }, 'nonsense')).toBe(true);
  });

  it('reads several series from a table, by its columns or by a column of series (plan P4.1)', () => {
    const wide = { columns: [{ key: 'Trimestre', type: 'string' }, { key: 'Nord', type: 'number' }, { key: 'Sud', type: 'number' }, { key: 'Code', type: 'number' }], rows: [{ Trimestre: 'T1', Nord: 3, Sud: 1, Code: 9 }, { Trimestre: 'T2', Nord: 4, Sud: null, Code: 9 }] };
    expect(multiOf(wide, { valueColumns: 'Nord, sud' })).toEqual({ labels: ['T1', 'T2'], series: [{ name: 'Nord', values: [3, 4] }, { name: 'Sud', values: [1, NaN] }] });
    expect(multiOf(wide).series.map((x: { name: string }) => x.name)).toEqual(['Nord', 'Sud', 'Code']);
    const long = [{ q: 'T1', zone: 'Nord', v: 3 }, { q: 'T1', zone: 'Sud', v: 1 }, { q: 'T2', zone: 'Nord', v: 4 }, { q: 'T2', zone: 'Nord', v: 1 }];
    expect(multiOf(long, { labelColumn: 'q', seriesColumn: 'zone', valueColumn: 'v' })).toEqual({ labels: ['T1', 'T2'], series: [{ name: 'Nord', values: [3, 5] }, { name: 'Sud', values: [1, NaN] }] });
    const { pieces, totals } = stackOf([{ values: [1, 3] }, { values: [3, NaN] }]);
    expect(totals).toEqual([4, 3]);
    expect(pieces[1]).toEqual([{ from: 1, to: 4 }, { from: 3, to: 3 }]);
    expect(stackOf([{ values: [1, 3] }, { values: [3, NaN] }], true).pieces[1][0]).toEqual({ from: 25, to: 100 });
    // a waterfall: each bar from the running total, the total at the end (plan P4.2)
    expect(waterfallSteps([{ label: 'a', value: 120 }, { label: 'b', value: -60 }])).toEqual([{ label: 'a', from: 0, to: 120, value: 120 }, { label: 'b', from: 120, to: 60, value: -60 }, { label: '', from: 0, to: 60, value: 60, total: true }]);
    expect(waterfallSteps([{ label: 'a', value: 1 }], false)).toHaveLength(1);
  });

  it('lays treemaps, bubbles and calendars to their values (plan P4.3)', () => {
    const values = [6, 6, 4, 3, 2, 2, 1];
    const rects = squarify(values, 10, 20, 600, 400) as { x: number; y: number; w: number; h: number }[];
    rects.forEach((r, i) => {
      expect(r.w * r.h).toBeCloseTo((values[i] / 24) * 600 * 400, 3);
      expect(r.x).toBeGreaterThanOrEqual(10 - 1e-9); expect(r.y).toBeGreaterThanOrEqual(20 - 1e-9);
      expect(r.x + r.w).toBeLessThanOrEqual(610 + 1e-6); expect(r.y + r.h).toBeLessThanOrEqual(420 + 1e-6);
    });
    // no two overlap, and none is thinner than a third of its length (squarified)
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i], b = rects[j];
      expect(a.x + a.w <= b.x + 1e-6 || b.x + b.w <= a.x + 1e-6 || a.y + a.h <= b.y + 1e-6 || b.y + b.h <= a.y + 1e-6).toBe(true);
    }
    rects.forEach((r) => expect(Math.max(r.w / r.h, r.h / r.w)).toBeLessThan(3));
    const circles = packBubbles([100, 25, 4, 49], 300, 300) as { x: number; y: number; r: number }[];
    expect(circles[1].r / circles[0].r).toBeCloseTo(0.5, 5);
    expect(circles[3].r / circles[0].r).toBeCloseTo(0.7, 5);
    for (let i = 0; i < 4; i++) {
      expect(Math.abs(circles[i].x) + circles[i].r).toBeLessThanOrEqual(150 + 1e-6);
      for (let j = i + 1; j < 4; j++) expect(Math.hypot(circles[i].x - circles[j].x, circles[i].y - circles[j].y)).toBeGreaterThanOrEqual(circles[i].r + circles[j].r - 1e-6);
    }
    expect(calendarCells(['2025-01-08', '2025-01-12', '2025-01-13'])).toEqual({ cells: [{ week: 0, day: 2 }, { week: 0, day: 6 }, { week: 1, day: 0 }], weeks: 2 });
    expect(mix('#000000', '#FF8000', 0.5)).toBe('rgb(128,64,0)');
  });

  it('counts histograms, box plots and groups as statistics do (plan P4.4)', () => {
    const xs = [12, 15, 17, 18, 21, 22, 22, 24, 25, 27, 28, 31, 33, 38, 45];
    const bins = histogram(xs);
    expect(bins.map((b: { from: number }) => b.from)).toEqual([10, 20, 30, 40]);
    expect(bins.map((b: { count: number }) => b.count)).toEqual([4, 7, 3, 1]);
    expect(bins.reduce((a: number, b: { count: number }) => a + b.count, 0)).toBe(xs.length);
    // the top edge belongs to the last bin
    expect(histogram([0, 10], 2)).toEqual([{ from: 0, to: 5, count: 1 }, { from: 5, to: 10, count: 1 }]);
    // quartiles as spreadsheets compute them (QUARTILE.INC), whiskers to the last value within 1.5 box
    expect(boxStats([1, 2, 3, 4, 5, 6, 7, 8, 100])).toEqual({ q1: 3, median: 5, q3: 7, low: 1, high: 8, outliers: [100] });
    expect(boxStats([1, 2, 3, 4])).toMatchObject({ q1: 1.75, median: 2.5, q3: 3.25 });
    expect(numbersBy([{ team: 'A', t: 1 }, { team: 'B', t: 2 }, { team: 'A', t: null }], { labelColumn: 'team', valueColumn: 't' })).toEqual([{ label: 'A', values: [1] }, { label: 'B', values: [2] }]);
  });

  it('lays Sankey flows and bump ranks (plan P4.5)', () => {
    const { nodes, links } = sankeyLayout([{ source: 'B', target: 'S', value: 50 }, { source: 'B', target: 'M', value: 30 }, { source: 'M', target: 'A', value: 18 }, { source: 'X', target: 'X', value: 5 }], 900, 500, 16, 10);
    expect(nodes.map((n: { name: string; depth: number }) => [n.name, n.depth])).toEqual([['B', 0], ['S', 1], ['M', 1], ['A', 2]]);
    const k = nodes[0].h / 80;
    expect(nodes[1].h / k).toBeCloseTo(50, 6);
    // a node's flows leave it stacked, each as wide as its value, the first at its top
    expect(links[0].width / k).toBeCloseTo(50, 6);
    expect(links[0].y0).toBeCloseTo(nodes[0].y + links[0].width / 2, 6);
    expect(links[1].y0).toBeCloseTo(nodes[0].y + links[0].width + links[1].width / 2, 6);
    expect(links[2].x1).toBe(nodes[3].x);
    // the tallest column fills the height with its gaps
    expect(nodes[1].h + nodes[2].h + 10).toBeCloseTo(500, 6);
    expect(bumpRanks([{ values: [30, 45, 60] }, { values: [50, 40, 38] }, { values: [20, 35, NaN] }])).toEqual([[2, 1, 1], [1, 2, 2], [3, 3, null]]);
  });

  it('places a word cloud without overlaps, and colours countries by their values (plan P4.6)', () => {
    const words = [80, 60, 50, 40, 30, 30, 24, 20, 18, 16].map((size, i) => ({ text: `word${i}`, size }));
    const placed = cloudLayout(words, 800, 450, (t: string, size: number) => t.length * size * 0.55) as ({ box: { x: number; y: number; w: number; h: number } } | null)[];
    const boxes = placed.filter((x): x is NonNullable<typeof x> => !!x).map((x) => x.box);
    expect(boxes.length).toBeGreaterThan(6);
    boxes.forEach((a, i) => {
      expect(a.x).toBeGreaterThanOrEqual(-400); expect(a.x + a.w).toBeLessThanOrEqual(400);
      boxes.slice(i + 1).forEach((b) => expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).toBe(false));
    });
    const countries = [{ name: 'France', iso: 'FR' }, { name: 'Benin', iso: 'BJ' }, { name: 'Togo', iso: 'TG' }];
    const v = valuesByCountry({ columns: [{ key: 'Pays', type: 'string' }, { key: 'Taux', type: 'number' }], rows: [{ Pays: 'fr', Taux: 10 }, { Pays: 'Benin', Taux: 0 }, { Pays: 'Atlantis', Taux: 4 }, { Pays: 'TG', Taux: 5 }] }, { low: '#000000', high: '#FF0000' }, countries);
    expect(Object.fromEntries(v.fill)).toEqual({ France: 'rgb(255,0,0)', Benin: 'rgb(0,0,0)', Togo: 'rgb(128,0,0)' });
    expect(v).toMatchObject({ lo: 0, hi: 10, matched: 3, rows: 4 });
  });

  it('writes numbers and dates as the project\'s language does (plan P5.1)', () => {
    const nb = (s: string) => s.replace(/[\u202f\u00a0]/g, ' ');
    expect(nb(formatNumber(1234.5, { lang: 'fr' }))).toBe('1 234,5');
    expect(formatNumber(1234.5, { lang: 'en' })).toBe('1,234.5');
    expect(nb(formatNumber(1200000, { format: 'compact', lang: 'fr' }))).toBe('1,2 M');
    expect(formatNumber(1200000, { format: 'compact', lang: 'en' })).toBe('1.2M');
    expect(nb(formatNumber(12.5, { format: 'money', lang: 'fr' }))).toBe('12,50 €');
    expect(formatNumber(12.5, { format: 'money', currency: 'USD', lang: 'en' })).toBe('$12.50');
    expect(nb(formatNumber(21.5, { format: 'percentage', lang: 'fr' }))).toBe('21,5 %');
    expect(nb(formatNumber(3, { unit: 'km', lang: 'fr' }))).toBe('3 km');
    expect(nb(formatNumber(2.345, { decimals: 1, lang: 'fr' }))).toBe('2,3');
    expect(formatNumber(NaN)).toBe('');
    expect(formatLabel('2025-03-01', 'fr')).toBe('1 mars 2025');
    expect(formatLabel('2025-03-01', 'en')).toBe('Mar 1, 2025');
    expect(formatLabel('Q1', 'fr')).toBe('Q1');
  });

  it('keeps labels apart: flat, tilted or spaced under the bars, outside the ring without overlap (plan P5.2)', () => {
    expect(labelPlan([40, 50], 80, 16)).toEqual({ tilt: false, every: 1, room: 16 * 1.4 });
    const tilted = labelPlan([120, 90], 60, 16, 200);
    expect(tilted.tilt).toBe(true); expect(tilted.every).toBe(1);
    expect(tilted.room).toBeCloseTo(120 * Math.SQRT1_2 + 16, 6);
    expect(labelPlan(new Array(60).fill(120), 10, 16).every).toBe(2);
    // eight thin slices on one side: their labels pushed apart, none over another, all inside the box
    const mids = [0.1, 0.12, 0.14, 0.16, 0.18, 0.2, 0.22, 3.2];
    const spots = outsideLabels(mids, 100, 20, 150);
    const right = spots.filter((x: { side: number }) => x.side > 0).map((x: { y: number }) => x.y).sort((a: number, b: number) => a - b);
    for (let i = 1; i < right.length; i++) expect(right[i] - right[i - 1]).toBeGreaterThanOrEqual(20 - 1e-9);
    spots.forEach((x: { y: number }) => { expect(x.y).toBeGreaterThanOrEqual(-150); expect(x.y).toBeLessThanOrEqual(150); });
    expect(spots[7].side).toBe(-1);
  });

  it('places a goal, the mean, a zone and a note on the data (plan P5.3)', () => {
    const m = marksOf({ goal: 50, goalLabel: 'Objectif', showMean: true, bandFrom: 40, bandTo: 20, note: { at: 'Q3', text: 'record' } }, [10, 30, 80, NaN], ['Q1', 'Q2', 'Q3', 'Q4']);
    expect(m).toEqual([{ kind: 'band', from: 20, to: 40 }, { kind: 'goal', value: 50, label: 'Objectif' }, { kind: 'mean', value: 40 }, { kind: 'note', index: 2, value: 80, text: 'record' }]);
    expect(marksOf({ note: { at: 2, text: 'x' } }, [1, 5], ['a', 'b'])).toEqual([{ kind: 'note', index: 1, value: 5, text: 'x' }]);
    // none asked, none drawn; a note on a point with no value is left out
    expect(marksOf({ goal: null, bandFrom: null, bandTo: 3, note: { at: 'Q4', text: 'x' } }, [1, NaN], ['Q3', 'Q4'])).toEqual([]);
  });

  it('gives a chart its look: six styles, the project colours, ink that reads (plan P5.4)', () => {
    expect(Object.keys(STYLES)).toEqual(['plain', 'soft', 'bold', 'minimal', 'outline', 'project']);
    expect(chartContrast('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(inkOn('#FFD166')).toBe('#000000');
    expect(inkOn('#1D4ED8')).toBe('#FFFFFF');
    const project = lookOf({ style: 'project', corner: -1 }, { palette: ['#112233', '#445566'] });
    expect(project.colour(0)).toBe('#112233');
    expect(project.colour(3)).toBe('#445566');
    // a project with no colours falls back to the plain ones; colours set on the layer win
    expect(lookOf({ style: 'project', corner: -1 }, { palette: [] }).colour(0)).toBe(STYLES.plain.colours[0]);
    expect(lookOf({ style: 'bold', corner: 8, colors: ['#ABCDEF'] }, {}).colour(1)).toBe('#ABCDEF');
    expect(lookOf({ style: 'bold', corner: 8 }, {}).cornerPx).toBe(8);
    // every style's colours read under black or white ink
    for (const st of Object.values(STYLES)) for (const c of st.colours ?? []) expect(chartContrast(c, inkOn(c))).toBeGreaterThanOrEqual(4.5);
  });

  it('moves data from one set to the next, matched by label (plan P6)', () => {
    const from = [{ label: 'a', value: 10 }, { label: 'b', value: 20 }, { label: 'gone', value: 8 }];
    const to = [{ label: 'b', value: 40 }, { label: 'a', value: 11 }, { label: 'new', value: 6 }];
    expect(tweenSeries(from, to, 0)).toEqual(from.map((d, i) => ({ ...d, shown: d.value, at: i, weight: 1 })));
    const half = tweenSeries(from, to, 0.5);
    const of = (l: string) => half.find((d: any) => d.label === l);
    expect(of('a')).toMatchObject({ value: 10.5, shown: 11, at: 0.5, weight: 1 });
    expect(of('b')).toMatchObject({ value: 30, shown: 30, at: 0.5 });
    expect(of('gone')).toMatchObject({ value: 4, weight: 0.5, at: 2 });
    expect(of('new')).toMatchObject({ value: 3, weight: 0.5, at: 2 });
    expect(tweenSeries(from, to, 1).map((d: any) => d.label)).toEqual(['b', 'a', 'new']);
    // a line grows its new point from the one before it
    const grow = tweenSeries([{ label: 'd1', value: 5 }, { label: 'd2', value: 7 }], [{ label: 'd1', value: 5 }, { label: 'd2', value: 7 }, { label: 'd3', value: 9 }], 0.5, 'neighbour');
    expect(grow[2]).toMatchObject({ label: 'd3', value: 8, at: 1.5, weight: 1 });
  });

  it('reveals in the order of the story, puts one forward, outlines a bar and a slice (plan P6)', () => {
    expect(revealRank(['Q3', 1], ['Q1', 'Q2', 'Q3', 'Q4'])).toEqual([1, 2, 0, 3]);
    expect(revealRank(null, ['x', 'y'])).toEqual([0, 1]);
    expect(focusAlpha('Q2', 'q2', 1)).toBe(1);
    expect(focusAlpha('Q2', 'Q1', 1)).toBeCloseTo(0.2);
    expect(focusAlpha('', 'Q1', 1)).toBe(1);
    const box = rectOutline(0, 0, 10, 20, 4), ring = sliceOutline(0, 0, 5, 10, 0, Math.PI / 2, 4);
    expect(box).toHaveLength(16);
    expect(ring).toHaveLength(16);
    expect(box[4]).toEqual([10, 0]);
    expect(ring[0][0]).toBeCloseTo(10);
    expect(ring[8][1]).toBeCloseTo(5);
  });

  it('1.1: reads a CSV the way spreadsheets write them', () => {
    expect(parseCsv('a;b\n"x;y";1,5')).toEqual([['a', 'b'], ['x;y', '1,5']]);
    expect(parseCsv('a,b,c\n1,"x, y",3')).toEqual([['a', 'b', 'c'], ['1', 'x, y', '3']]);
    expect(parseCsv('a\tb\n1\t"say ""hi"""')).toEqual([['a', 'b'], ['1', 'say "hi"']]);
    expect(csvNumber('1,5')).toBe(1.5);
    expect(csvNumber('2.5')).toBe(2.5);
    // the ranks over time, ties by name, entries arriving and leaving
    const ranks = ranksOver([{ period: '2000', values: { b: 2, a: 2, c: 1 } }, { period: '2001', values: { a: 5, d: 3 } }]);
    expect(ranks[0].rank).toEqual({ a: 1, b: 2, c: 3 });
    expect(ranks[1].rank).toEqual({ a: 1, d: 2 });
    expect(ticks(0, 97)).toEqual([0, 20, 40, 60, 80, 100]);
  });

  it('1.1: the race tool reads a 200-entry CSV, keeps the leaders, says the cut', async () => {
    const names = Array.from({ length: 200 }, (_, i) => `entry-${String(i + 1).padStart(3, '0')}`);
    const header = ['period', ...names].join(';');
    const rows = [0, 1, 2, 3].map((p) => ['20' + p, ...names.map((n, i) => String(i + p).replace('.', ','))].join(';'));
    const csv = [header, ...rows].join('\n');
    for (const [w, h, cap] of [[1080, 1920, 12], [1920, 1080, 20]] as [number, number, number][]) {
      const { doc } = newProject({ name: 'T', width: w, height: h, fps: 30, duration: 10 });
      doc.assets.race = { type: 'json', src: 'assets/data/race.csv', name: 'Race' } as never;
      const out = await runTool(charts.tools[0], doc, { data: 'race', kind: 'race' }, { extra: { readText: async () => csv } });
      const next = applyOps(doc, out.ops).doc;
      const layer = Object.values(Object.values(next.compositions).find((c) => Object.values(c.layers).some((l) => l.type === 'chart.race'))!.layers).find((l) => l.type === 'chart.race')!;
      expect(layer.props!.entries).toBe(cap);
      expect((layer.props!.table as { values: Record<string, number> }[])[0].values && Object.keys((layer.props!.table as { values: Record<string, number> }[])[0].values)).toHaveLength(cap);
      expect(out.text).toMatch(/left out/);
      for (const b of boxesOf(next)) expect(inside(b, w, h)).toBe(true);
    }
  });

  it('1.1: the race tool reads a decimal comma as a number', () => {
    const csv = 'period;Alpha;Beta\n2000;"1,5";2\n2001;3;"0,5"';
    const table = tableOf(csv);
    expect(table[0].values).toEqual({ Alpha: 1.5, Beta: 2 });
    expect(table[1].values).toEqual({ Alpha: 3, Beta: 0.5 });
  });

  it('1.1: the readability check flags 13 entries racing in 9:16 and colliding labels', () => {
    const placed = (type: string, props: object, name: string) => ({ id: name.toLowerCase(), layer: { name, type }, node: { type }, props, opacity: 1, box: null });
    const run = (width: number, height: number, layers: object[]) => charts.checks[0].run({
      doc: {}, compId: 'main', comp: { width, height }, registry: null, evaluator: null, step: 0.25,
      samples: [{ t: 0, layers }],
    } as never) as { message: string }[];
    const race = (entries: number) => placed('chart.race', { table: [{ period: 'p', values: {} }], entries }, 'Race');
    expect(run(1080, 1920, [race(13)]).length).toBeGreaterThan(0);
    expect(run(1080, 1920, [race(12)]).every((i) => !i.message.includes('racing'))).toBe(true);
    const scatter = placed('chart.scatter', { labels: true, values: [{ name: 'A', x: 10, y: 10 }, { name: 'B', x: 12, y: 12 }] }, 'Scatter');
    expect(run(1920, 1080, [scatter]).some((i) => i.message.includes('collide'))).toBe(true);
  });
  it('1.2: plain numbers are a series, and candles and price lines read their own data', () => {
    expect(seriesOf({ values: [12, 18] }, {} as never)).toEqual([{ label: '', value: 12 }, { label: '', value: 18 }]);
  });

  describe('1.2: candlesticks and price lines', () => {
    const candles = charts.nodes.find((n) => n.type === 'chart.candles')!;
    const price = charts.nodes.find((n) => n.type === 'chart.price')!;
    const host = (t: number) => ({ t, layerIn: 0, asset: () => { throw new Error('no asset'); } }) as never;
    const props = (node: { props: Record<string, { default: unknown }> }, extra: Record<string, unknown>) => ({ ...Object.fromEntries(Object.entries(node.props).map(([k, d]) => [k, d.default])), ...extra });
    /** what a node draws: each body's colour, the wicks' strokes, the texts, the arcs */
    function drawn(node: typeof candles, p: Record<string, unknown>, t: number) {
      const ctx = recorder() as unknown as Record<string, unknown> & { calls: string[] };
      const bodies: string[] = [], wicks: string[] = [], texts: string[] = [];
      ctx.fillRect = () => { bodies.push(String(ctx.fillStyle)); };
      ctx.stroke = () => { wicks.push(String(ctx.strokeStyle)); };
      ctx.fillText = (s: unknown) => { texts.push(String(s)); };
      node.render.canvas2d!(ctx as never, p as never, host(t));
      return { bodies, wicks, texts, calls: ctx.calls };
    }
    const three = [{ o: 10, h: 14, l: 9, c: 13 }, { o: 13, h: 15, l: 8, c: 9 }, { o: 9, h: 12, l: 7, c: 11 }];

    it('draws a body and a wick per candle, up in the up colour and down in the down one', () => {
      const d = drawn(candles, props(candles, { values: three, up: '#00AA00', down: '#CC0000', grid: false, last: false, drawFor: 1 }), 2);
      expect(d.bodies).toEqual(['#00AA00', '#CC0000', '#00AA00']);
      expect(d.wicks.filter((c) => c === '#00AA00' || c === '#CC0000').length).toBe(3);
    });

    it('draws them left to right over drawFor', () => {
      const four = [...three, { o: 11, h: 13, l: 10, c: 12 }];
      const at = (t: number) => drawn(candles, props(candles, { values: four, grid: false, last: false, drawFor: 2 }), t).bodies.length;
      expect(at(0)).toBe(0);
      expect(at(1)).toBe(2);
      expect(at(2)).toBe(4);
    });

    it('holds the lowest low and the highest high on its scale', () => {
      const r = charts.priceRange(7, 15);
      expect(r.min).toBeLessThanOrEqual(7);
      expect(r.max).toBeGreaterThanOrEqual(15);
      expect(r.max).toBeLessThan(25);
      expect(charts.priceRange(5, 5).max).toBeGreaterThan(5);
    });

    it('writes the last close in a tag when asked', () => {
      expect(drawn(candles, props(candles, { values: three, last: true, drawFor: 1 }), 2).texts).toContain('11');
      expect(drawn(candles, props(candles, { values: three, last: false, grid: false, drawFor: 1 }), 2).texts).not.toContain('11');
    });

    it('a price line marks its points with a dot and a label each, and writes its last value', () => {
      const p = props(price, { values: [10, 12, 9, 14, 13], markers: [{ at: 1, label: 'Launch' }, { at: 3, label: 'Peak' }], last: true, drawFor: 1, grid: false });
      const d = drawn(price as never, p, 2);
      expect(d.texts).toEqual(expect.arrayContaining(['Launch', 'Peak', '13']));
      const noMarks = drawn(price as never, { ...p, markers: [] }, 2);
      expect(d.calls.filter((c) => c.startsWith('arc(')).length - noMarks.calls.filter((c) => c.startsWith('arc(')).length).toBe(2);
      expect(drawn(price as never, { ...p, last: false, markers: [] }, 2).texts).not.toContain('13');
    });

    it('the chart tool lays candles and a price line sized for the composition', async () => {
      for (const kind of ['candles', 'price']) {
        const { doc } = newProject({ name: 'T', width: 1080, height: 1920, fps: 30, duration: 6 });
        doc.assets.px = { type: 'json', src: 'assets/data/px.json', name: 'Px' } as never;
        const out = await runTool(charts.tools[0], doc, { data: 'px', kind });
        const next = applyOps(doc, out.ops).doc;
        expect(Object.values(next.compositions[doc.root].layers).some((l) => l.type === `chart.${kind}`)).toBe(true);
        for (const b of boxesOf(next)) expect(inside(b, 1080, 1920)).toBe(true);
      }
    });
  });
});

describe('kinetic type', () => {
  it('scramble settles on the text, left to right, the same for a seed', () => {
    const text = 'NOVA 7';
    const at = (t: number, seed = 1) => [...text].map((ch, i) => scrambleAt(ch, i, t, 0, i * 0.07 + 0.5, seed) ?? '').join('');
    expect(at(10)).toBe(text);
    expect(at(0.3)).toBe(at(0.3));
    expect(at(0.3)).not.toBe(text);
    expect(at(0.3, 2)).not.toBe(at(0.3, 1));
    // the first letter settles before the last one; a space never scrambles
    expect(scrambleAt('N', 0, 0.55, 0, 0.5, 1)).toBe('N');
    expect(scrambleAt('7', 5, 0.55, 0, 0.85, 1)).not.toBe('7');
    expect(scrambleAt(' ', 4, 0.1, 0, 0.78, 1)).toBe(' ');
    expect(scrambleAt('N', 0, -0.1, 0, 0.5, 1)).toBeNull();
  });

  it('flap goes through the drum in order and rests on its character', () => {
    const seen: string[] = [];
    for (let t = 0.001; t < 3; t += 1 / 60) { const s = flapAt('D', t, 0); if (seen.at(-1) !== s.from) seen.push(s.from); }
    expect(seen).toEqual([' ', 'A', 'B', 'C', 'D']);
    expect(flapAt('D', 3, 0)).toEqual({ from: 'D', to: 'D', phase: 0 });
    // a character off the drum goes round once, then shows itself
    const off = flapAt('é', 10, 0);
    expect(off).toEqual({ from: 'é', to: 'é', phase: 0 });
    expect(FLAPS.length * (1 / 15)).toBeLessThan(10);
    // the same moment, the same flap
    expect(flapAt('Z', 0.42, 0.1)).toEqual(flapAt('Z', 0.42, 0.1));
  });

  it('draws both modes, the flap board within its bounds', () => {
    const node = kinetic.nodes[0];
    const host = (t: number) => ({ layerId: 'k', t, frame: Math.round(t * 30), fps: 30, width: 1080, height: 1920, duration: 4, asset: () => null, assetInfo: () => ({}), assetUrl: () => '' }) as never;
    for (const mode of ['scramble', 'flap']) {
      for (const t of [0.05, 0.3, 2]) {
        const ctx = recorder();
        node.render.canvas2d!(ctx, { text: 'GATE 12', mode, size: 100, weight: 800, color: '#ffffff', align: 'center', tracking: 0, lineHeight: 1.15, stagger: 0.06, duration: 0.4, font: null, seed: 1, plate: '#15181d' } as never, host(t));
        expect(ctx.calls.some((c) => c.startsWith('fillText('))).toBe(true);
      }
    }
    const b = node.bounds!({ text: 'GATE 12', mode: 'flap', size: 100, lineHeight: 1.15 } as never)!;
    expect(b.w).toBeCloseTo(7 * 100 * 0.84 - 8, 6);
  });

  it('the characters land in their order and hold', () => {
    expect(charState('typewriter', 0, 0, 0).a).toBe(0);
    expect(charState('typewriter', 0.5, 0, 0).a).toBe(1);
    expect(charState('typewriter', 1, 0, 0).a).toBe(1);
    // the wave keeps breathing after it lands: it moves with the clock
    expect(charState('wave', 1, 0, 0).dy).not.toBe(charState('wave', 1, 0, 1.2).dy);
  });

  it('the scatter starts from a place and settles at rest, the same every time', () => {
    const a = charState('scatter', 0, 3, 0), b = charState('scatter', 0, 3, 0);
    expect(a).toEqual(b);
    expect(charState('scatter', 1, 3, 0)).toEqual({ a: 1, dx: 0, dy: 0, rot: 0 });
  });

  it('the scatter brings the letters from every side, not from one corner', () => {
    const quadrants = new Set<string>();
    for (let i = 0; i < 20; i++) { const { dx, dy } = charState('scatter', 0, i, 0); quadrants.add(`${Math.sign(dx)},${Math.sign(dy)}`); }
    expect([...quadrants].sort()).toEqual(['-1,-1', '-1,1', '1,-1', '1,1']);
  });

  it('the drop bounces and settles at the baseline', () => {
    expect(bounce(0)).toBe(0);
    expect(bounce(1)).toBeCloseTo(1);
    const mid = charState('drop', 0.4, 0, 0);
    expect(mid.dy).toBeLessThan(0);
    expect(charState('drop', 1, 0, 0).dy).toBeCloseTo(0);
  });

  it('the lines start where their align says', () => {
    const widths = [10, 10, 10];
    expect(lineStart(widths, 0, 'left', 100)).toBe(0);
    expect(lineStart(widths, 0, 'center', 100)).toBe(35);
    expect(lineStart(widths, 0, 'right', 100)).toBe(70);
  });
});

describe('accessibility checks', () => {
  it('reads the colours it knows, refuses the ones it does not', () => {
    expect(parseColor('#fff')).toEqual([255, 255, 255]);
    expect(parseColor('#FF8800')).toEqual([255, 136, 0]);
    expect(parseColor('rgba(10, 20, 30, 0.5)')).toEqual([10, 20, 30]);
    expect(parseColor('@ink')).toBeNull();
    expect(contrast('#FFFFFF', '#000000')).toBeCloseTo(21);
    expect(contrast('#FFFFFF', '#FFFFFF')).toBe(1);
    expect(contrast('#FFFFFF', '@ink')).toBeNull();
    expect(lum('#000000')).toBe(0);
  });

  it('counts the flashes of a series per second', () => {
    // on-off-on-off at 4 samples a second: 2 appearances a second
    const series = [0, 1, 0, 1, 0, 1, 0, 1, 0];
    expect(flashRate(series, 0.25)).toBeCloseTo(2);
    expect(flashRate([1, 1, 1], 0.25)).toBe(0);
  });
});

describe('stick figures', () => {
  it('the man stands symmetric: head above the hip, hands and feet mirrored', () => {
    const { parts, box } = styk.layoutOf(styk.MAN, {});
    expect(parts).toHaveLength(10);
    const footL = parts.find((p) => p.seg.id === 'legL2')!;
    const footR = parts.find((p) => p.seg.id === 'legR2')!;
    expect(footL.tx).toBeCloseTo(-footR.tx);
    expect(footL.ty).toBeCloseTo(footR.ty);
    expect(footL.ty).toBeGreaterThan(0);
    const head = parts.find((p) => p.seg.id === 'head')!;
    expect((head.sy + head.ty) / 2).toBeLessThan(0);
    expect(box!.h).toBeGreaterThan(200);
  });

  it('an IK target within reach is hit exactly, one beyond it clamps', () => {
    const hit = styk.layoutOf(styk.MAN, { armR2: { target: [60, -40] } }).parts.find((p) => p.seg.id === 'armR2')!;
    expect(hit.tx).toBeCloseTo(60);
    expect(hit.ty).toBeCloseTo(-40);
    const far = styk.layoutOf(styk.MAN, { armR2: { target: [500, 0] } }).parts.find((p) => p.seg.id === 'armR2')!;
    const shoulder = styk.layoutOf(styk.MAN, {}).parts.find((p) => p.seg.id === 'armR1')!.sy;
    expect(Math.hypot(far.tx, far.ty - shoulder)).toBeLessThanOrEqual(104 + 1e-3);
  });

  it('a stretched limb keeps its angle and grows its length', () => {
    const torso = styk.layoutOf(styk.MAN, { torso: { a: 0, l: 1.5 } }).parts.find((p) => p.seg.id === 'torso')!;
    expect(torso.len).toBeCloseTo(132);
    expect(torso.tx).toBeCloseTo(0);
  });

  it('the walk cycle loops: the last pose is the first, held key to key', () => {
    const walk = styk.walkPose();
    expect(walk.$k).toHaveLength(9);
    expect(walk.$k[0].t).toBe(0);
    expect(walk.$k[8].t).toBe(1);
    expect(walk.$k[8].v).toEqual(walk.$k[0].v);
    for (const key of walk.$k) expect(key.ease).toBe('hold');
    // two cycles carry on from where the first ended
    expect(styk.walkPose(2).$k[9].t).toBe(1);
  });

  it('the check says what a pose breaks, once per layer', () => {
    const placed = (props: object, name: string) => ({ id: name.toLowerCase(), layer: { name, type: 'styk.figure' }, node: { type: 'styk.figure' }, props, opacity: 1, box: null });
    const ctx = {
      doc: {}, compId: 'main', comp: {}, registry: null, evaluator: null, step: 0.25,
      samples: [
        { t: 0, layers: [placed({ figure: styk.MAN, pose: { armL3: 10, legR2: { target: [900, 900] } } }, 'Fig')] },
        { t: 0.5, layers: [placed({ figure: styk.MAN, pose: { armL3: 10, legR2: { target: [900, 900] } } }, 'Fig')] },
      ],
    } as never;
    const issues = styk.checks[0].run(ctx) as { message: string }[];
    expect(issues).toHaveLength(2);
    expect(issues[0].message).toContain('armL3');
    expect(issues[1].message).toContain('legR2');
  });

  it('the tool adds the figure layer and its order entry', async () => {
    const { doc } = newProject({ name: 'T', width: 1280, height: 720, fps: 30, duration: 2 });
    const tool = styk.tools[0];
    const out = await tool.run({ figure: 'walker', name: 'Styker' } as never, {
      doc, compId: doc.root, registry: builtinRegistry(), time: 0, selection: [],
    } as never as ToolContext);
    const next = JSON.parse(JSON.stringify(doc)) as TrammeDoc;
    for (const op of out.ops as never[]) applyOp(next, op);
    const layer = next.compositions[next.root].layers.styk1!;
    expect(layer.type).toBe('styk.figure');
    expect((layer.props!.pose as { $k: unknown[] }).$k).toHaveLength(9);
    expect(next.compositions[next.root].order).toContain('styk1');
  });
});

describe('icons', () => {
  const data = JSON.parse(readFileSync(new URL('../../../plugins/icons/lucide.json', import.meta.url), 'utf8'));

  it('finds icons by name, tag and synonym, and nothing when the words say nothing', () => {
    expect(searchIcons(data, 'trending-up', 1)[0].name).toBe('trending-up');
    expect(searchIcons(data, 'shield-check', 1)[0].name).toBe('shield-check');
    expect(searchIcons(data, 'money', 6).map((x) => x.name)).toEqual(expect.arrayContaining(['banknote', 'wallet', 'coins']));
    expect(searchIcons(data, 'pulse', 6).map((x) => x.name)).toContain('activity');
    expect(searchIcons(data, 'zzzq', 5)).toEqual([]);
    expect(wordsOf('team work')).toContain('users');
  });

  it('lays a row and a grid whose operations validate, in both formats', async () => {
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 3 });
    const tool = icons.tools[0];
    const reg = builtinRegistry().clone().use(icons as never, 'icons.js');
    for (const [w, h, layout] of [[1920, 1080, 'row'], [1080, 1920, 'grid']] as [number, number, string][]) {
      doc.compositions.main.width = w;
      doc.compositions.main.height = h;
      const out = await tool.run({ icons: 'trending-up, shield-check, users', layout, size: 96 } as never, {
        doc, compId: 'main', time: 0, selection: [], registry: reg,
        packFile: async () => readFileSync(new URL('../../../plugins/icons/lucide.json', import.meta.url), 'utf8'),
      } as never as ToolContext);
      const next = JSON.parse(JSON.stringify(doc)) as TrammeDoc;
      for (const op of out.ops as never[]) applyOp(next, op);
      const issues = validate(next, reg);
      expect(issues, `${layout}: ${JSON.stringify(issues)}`).toEqual([]);
      const groups = Object.values(next.compositions.main.layers).filter((l) => l.type === 'group');
      expect(groups).toHaveLength(3);
      expect(groups.every((g) => g.name?.startsWith('icon:'))).toBe(true);
      expect(groups[0].children!.length).toBeGreaterThan(0);
    }
  });

  it('scales the stroke with the icon and draws it on with the trim', async () => {
    const { doc } = newProject({ name: 'T', width: 1280, height: 720, fps: 30, duration: 3 });
    const tool = icons.tools[0];
    const out = await tool.run({ icons: 'activity', size: 120 } as never, {
      doc, compId: 'main', time: 0, selection: [], registry: builtinRegistry(),
      packFile: async () => readFileSync(new URL('../../../plugins/icons/lucide.json', import.meta.url), 'utf8'),
    } as never as ToolContext);
    const next = JSON.parse(JSON.stringify(doc)) as TrammeDoc;
    for (const op of out.ops as never[]) applyOp(next, op);
    const contour = Object.values(next.compositions.main.layers).find((l) => l.type === 'shape.path')!;
    const group = Object.values(next.compositions.main.layers).find((l) => l.type === 'group')!;
    // the contours stay on the 24-unit grid: the group's scale carries the size, the stroke rides it
    expect(group.transform!.scale).toEqual([5, 5]);
    // anchored on the grid's centre: the icon sits centred on its place
    expect(group.transform!.anchor).toEqual([12, 12]);
    expect(contour.props!.strokeWidth).toBe(2);
    expect((contour.props!.trimEnd as { $k: unknown[] }).$k).toHaveLength(2);
    expect(contour.props!.trimStart).toBe(0);
  });

  it('lays the one icon asked for, not a contact sheet', async () => {
    const { doc } = newProject({ name: 'T', width: 1280, height: 720, fps: 30, duration: 3 });
    const out = await icons.tools[0].run({ icons: 'shield-check', count: 1 } as never, {
      doc, compId: 'main', time: 0, selection: [], registry: builtinRegistry(),
      packFile: async () => readFileSync(new URL('../../../plugins/icons/lucide.json', import.meta.url), 'utf8'),
    } as never as ToolContext);
    const next = JSON.parse(JSON.stringify(doc)) as TrammeDoc;
    for (const op of out.ops as never[]) applyOp(next, op);
    const layers = Object.values(next.compositions.main.layers);
    expect(layers.filter((l) => l.type === 'group').map((l) => l.name)).toEqual(['icon:shield-check']);
    expect(layers.some((l) => l.type === 'text')).toBe(false); // no sheet labels
  });

  it('draws the shipped circle round', () => {
    const [circle] = data.icons.circle.d as { v: [number, number][]; i: [number, number][]; o: [number, number][] }[];
    // the right point's handle leaves downwards, towards the bottom point that follows
    expect(circle.v[0]).toEqual([22, 12]);
    expect(circle.o[0][1]).toBeGreaterThan(0);
    expect(circle.i[0][1]).toBeLessThan(0);
  });
});

describe('diagrams', () => {
  it('the parser reads every form and names its errors', () => {
    const dia = parseDiagram('flowchart TB\nA[Pull] --> B(Build)\nB -->|ok| C\nA --- D\nD -.-> E\nsubgraph s [Zone]\nA\nB\nend');
    expect(dia.direction).toBe('TB');
    expect(dia.nodes.map((n) => `${n.id}:${n.label}:${n.shape}`)).toEqual(['A:Pull:rect', 'B:Build:round', 'C:C:rect', 'D:D:rect', 'E:E:rect']);
    expect(dia.edges.map((e) => `${e.from}${e.kind}${e.to}`)).toEqual(['AarrowB', 'BarrowC', 'AlineD', 'DdashedE']);
    expect(dia.edges[1].label).toBe('ok');
    expect(dia.groups[0]).toMatchObject({ id: 's', title: 'Zone' });
    expect(() => parseDiagram('flowchart XX\nA --> B')).toThrow(/line 1/);
    expect(() => parseDiagram('flowchart LR\nA -->')).toThrow(/line 2/);
    const json = parseDiagram({ direction: 'TB', nodes: [{ id: 'a', label: 'One' }, { id: 'b' }], edges: [{ from: 'a', to: 'b', kind: 'dashed' }], groups: [] });
    expect(json.edges[0].kind).toBe('dashed');
    // Mermaid's spaceless arrows, and ids that hold a hyphen
    const tight = parseDiagram('flowchart LR\nA-->B[Build]-.->C\nmy-step --> A');
    expect(tight.edges.map((e) => `${e.from}${e.kind}${e.to}`)).toEqual(['AarrowB', 'BdashedC', 'my-steparrowA']);
  });

  it('reads Mermaid shapes, icons and an indented list (plan P9.1)', async () => {
    const dia = parseDiagram('flowchart LR\nA((Start)) --> B{Ok?}\nB --> C[(Base)]\nC --> D([End])\nD --> E{{Hex}}\nE --> F[icon:database Orders]\nF --> G[fa:fa-user Ada]');
    expect(dia.nodes.map((n: any) => `${n.shape}:${n.label}${n.icon ? `:${n.icon}` : ''}`)).toEqual(['circle:Start', 'diamond:Ok?', 'cylinder:Base', 'stadium:End', 'hexagon:Hex', 'rect:Orders:database', 'rect:Ada:user']);
    // an icon the pack does not hold stays part of the label
    expect(parseDiagram('flowchart\nA[icon:unicorn Magic]').nodes[0]).toMatchObject({ label: 'icon:unicorn Magic', shape: 'rect' });
    expect(Object.keys(ICONS)).toContain('server');
    const list = '- Direction\n  - Ventes\n    - Nord\n    - Sud\n  - Produit\n- Conseil';
    expect(isIndented(list)).toBe(true);
    expect(isIndented('flowchart\nA --> B')).toBe(false);
    const tree = parseDiagram(list);
    expect(tree.direction).toBeNull();
    expect(tree.nodes.map((n: any) => n.label)).toEqual(['Direction', 'Ventes', 'Nord', 'Sud', 'Produit', 'Conseil']);
    expect(tree.edges.map((e: any) => `${e.from}-${e.to}:${e.kind}`)).toEqual(['n1-n2:line', 'n2-n3:line', 'n2-n4:line', 'n1-n5:line']);
    // a diamond's box is grown so its label stays inside; a circle's is square
    const lay = layoutDiagram(parseDiagram('flowchart\nA[Same label] --> B{Same label}\nB --> C((Same label))'), { typeSize: 20 });
    const placed = lay.placed as Record<string, { w: number; h: number }>;
    expect(placed.B.w).toBeGreaterThan(placed.A.w * 1.3);
    expect(placed.C.w).toBe(placed.C.h);
    // a curved edge: two ends with their tangents along the direction, the arrowhead pointing along its last tangent
    const r = routeEdge({ id: 'a', x: 0, y: 0, w: 100, h: 40 }, { id: 'b', x: 300, y: 120, w: 100, h: 40 }, 'LR', 'arrow', 'curved');
    expect(r.curve).toEqual({ o: { x: 100, y: 0 }, i: { x: -100, y: 0 } });
    expect(r.pts.slice(0, 2)).toEqual([{ x: 100, y: 20 }, { x: 300, y: 140 }]);
    expect(r.pts[2].x).toBeLessThan(300);
    expect(routeEdge({ id: 'a', x: 0, y: 0, w: 100, h: 40 }, { id: 'b', x: 300, y: 120, w: 100, h: 40 }, 'LR', 'line', 'straight').pts).toHaveLength(2);
    // the tool draws each shape, the icon's contours beside the label, a curve's tangents
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 6 });
    const out = await runTool(diagram.tools[0] as never, doc, { text: 'flowchart LR\nA((Start)) --> B{Ok?} --> C[(Base)] --> F[icon:database Orders]', edges: 'curved' });
    const layers = (out.ops as any[]).filter((o) => o.op === 'add' && /\/layers\//.test(o.path)).map((o) => o.value);
    const box = (label: string) => layers.find((l) => l.name === `box ${label}`);
    expect(box('Start').type).toBe('shape.ellipse');
    expect(box('Ok?').props.path.v).toHaveLength(4);
    expect(box('Base').props.path.i).toHaveLength(6);
    expect(layers.some((l) => l.name === 'box Base rim')).toBe(true);
    expect(layers.filter((l) => l.name === 'icon database Orders').length).toBe(ICONS.database.length);
    const edge = layers.find((l) => l.name?.startsWith('edge A to B'));
    expect(edge.props.path.o[0][0]).toBeGreaterThan(0);
  });

  it('orders each rank to cross fewer edges, measured on test graphs (plan P9.4)', () => {
    // each graph with its edges crossing in the text's order, and the fewest crossings it can be drawn with
    const graphs: [string, number][] = [
      ['A-->D\nB-->C\nA-->E\nB-->F\nC-->G\nD-->H', 0],
      ['A-->X\nB-->Y\nC-->Z\nA-->Z\nC-->X', 1],
      ['A-->B\nA-->C\nA-->D\nB-->E\nC-->F\nD-->E\nB-->G\nE-->H\nF-->H\nG-->H\nA-->H\nC-->G', 0],
      // a cycle of eight across two ranks: three crossings at the least
      ['u1-->v3\nu1-->v4\nu2-->v1\nu2-->v4\nu3-->v2\nu3-->v1\nu4-->v3\nu4-->v2', 3],
    ];
    for (const [text, least] of graphs) {
      const dia = parseDiagram(`flowchart LR\n${text}`);
      const ins: Record<string, string[]> = {};
      for (const n of dia.nodes) ins[n.id] = [];
      for (const e of dia.edges) ins[e.to].push(e.from);
      const rank: Record<string, number> = {};
      const rankOf = (id: string): number => (rank[id] ??= ins[id].length ? Math.max(...ins[id].map((p) => rankOf(p) + 1)) : 0);
      dia.nodes.forEach((n) => rankOf(n.id));
      const first: string[][] = [];
      for (const n of dia.nodes) (first[rank[n.id]] ??= []).push(n.id);
      const links = dia.edges.map((e) => [e.from, e.to]);
      const got = orderLayers(first, links, rank);
      expect(got.crossings, text).toBe(least);
      expect(layerCrossings(first, links), text).toBeGreaterThan(least);
      // every node kept, in its own rank
      expect(got.ranks.flat().sort()).toEqual(dia.nodes.map((n) => n.id).sort());
      // the layout places them in that order down each column
      const lay = layoutDiagram(dia, { wide: true, typeSize: 20 });
      const P = lay.placed as Record<string, { cx: number; cy: number }>;
      for (const list of got.ranks) for (let i = 1; i < list.length; i++) expect(P[list[i]].cy, text).toBeGreaterThan(P[list[i - 1]].cy);
    }
  });

  it('reads a Mermaid sequence and lays its messages out in order (plan P9.3)', async () => {
    const seq = parseDiagram('sequenceDiagram\n  autonumber\n  participant A as Alice\n  actor B as Bob\n  A->>B: Hello Bob\n  loop Every minute\n    B-->>A: Hi Alice\n  end\n  alt fine\n    A->>A: think\n  else not\n    A-xB: lost\n  end\n  Note over A,B: done\n  A-)C: ping') as any;
    expect(seq.kind).toBe('sequence');
    expect(seq.nodes.map((n: any) => [n.id, n.label, n.role])).toEqual([['A', 'Alice', 'participant'], ['B', 'Bob', 'actor'], ['C', 'C', 'participant']]);
    expect(seq.messages.map((m: any) => [m.from, m.to, m.dotted, m.head])).toEqual([['A', 'B', false, 'triangle'], ['B', 'A', true, 'triangle'], ['A', 'A', false, 'triangle'], ['A', 'B', false, 'cross'], ['A', 'C', false, 'open']]);
    expect(seq.blocks.map((b: any) => [b.kind, b.label, b.from, b.to, b.splits.length])).toEqual([['loop', 'Every minute', 1, 2, 0], ['alt', 'fine', 2, 4, 1]]);
    expect(seq.notes[0]).toMatchObject({ at: 4, side: 'over', ids: ['A', 'B'] });
    expect(() => parseDiagram('sequenceDiagram\n  loop x\n  A->>B: y')).toThrow(/no "end"/);
    expect(() => parseDiagram('sequenceDiagram\n  A to B')).toThrow(/not a sequence line/);
    const lay = layoutDiagram(seq, { typeSize: 20 }) as any;
    expect(lay.kind).toBe('sequence');
    // the participants in a row, the messages one below the other in the text's order, each between its lifelines
    expect(lay.placed.A.cy).toBe(lay.placed.C.cy);
    expect(lay.placed.A.cx).toBeLessThan(lay.placed.B.cx);
    const ys = lay.messages.map((m: any) => m.y);
    expect([...ys].sort((p: number, q: number) => p - q)).toEqual(ys);
    const life = Object.fromEntries(lay.lifelines.map((l: any) => [l.id, l.x]));
    expect([lay.messages[0].x0, lay.messages[0].x1]).toEqual([life.A, life.B]);
    expect(lay.messages[2].self).toBe(true);
    // the loop frames its one message; the note sits below the alt's last message
    expect(lay.blocks[0].y).toBeLessThan(lay.messages[1].y);
    expect(lay.blocks[0].y + lay.blocks[0].h).toBeGreaterThan(lay.messages[1].y);
    expect(lay.notes[0].y).toBeGreaterThan(lay.messages[3].y);
    expect(lay.notes[0].y).toBeLessThan(lay.messages[4].y);
    // the tool draws lifelines, arrows with their heads (dotted replies dashed) and the numbered labels
    const { doc } = newProject({ name: 'S', width: 1920, height: 1080, fps: 30, duration: 6 });
    const ls = ((await runTool(diagram.tools[0] as never, doc, { text: 'sequenceDiagram\n  autonumber\n  A->>B: Hello\n  B-->>A: Hi' })).ops as any[]).filter((o) => o.op === 'add' && /\/layers\//.test(o.path)).map((o) => o.value);
    expect(ls.filter((l) => l.name.startsWith('lifeline')).length).toBe(2);
    const reply = ls.find((l) => l.name === 'message 2 B to A');
    // a dotted reply: its line dashed, its head a whole layer of its own
    expect(reply.props.dash).toBeGreaterThan(0);
    expect(reply.props.endHead).toBe('none');
    expect(ls.find((l) => l.name === 'message 2 head').props).toMatchObject({ endHead: 'triangle' });
    expect(ls.find((l) => l.name === 'message 1 label').props.text).toBe('1. Hello');
    const t1 = ls.find((l) => l.name === 'message 1 A to B').props.trimEnd.$k[0].t, t2 = reply.props.trimEnd.$k[0].t;
    expect(t2).toBeGreaterThan(t1);
  });

  it('lays out an organisation chart, a tree, a cycle, a matrix, a pyramid and a timeline (plan P9.2)', async () => {
    const org = layoutDiagram(parseDiagram('- CEO\n  - Sales\n    - North\n    - South\n  - Product'), { typeSize: 20, kind: 'org' });
    const P = org.placed as Record<string, { cx: number; cy: number; x: number; w: number }>;
    expect(org.kind).toBe('org');
    // each parent centred over its children, the children a rank down
    expect(P.n2.cx).toBeCloseTo((P.n3.cx + P.n4.cx) / 2, 0);
    expect(P.n1.cx).toBeCloseTo((P.n2.cx + P.n5.cx) / 2, 0);
    expect(P.n3.cy).toBeGreaterThan(P.n2.cy);
    expect(P.n3.x + P.n3.w).toBeLessThanOrEqual(P.n4.x);
    // the same list as a tree runs left to right in 16:9
    const tree = layoutDiagram(parseDiagram('- CEO\n  - Sales\n  - Product'), { typeSize: 20, kind: 'tree', wide: true });
    expect((tree.placed as any).n2.cx).toBeGreaterThan((tree.placed as any).n1.cx);
    // a cycle asked of a chain: a ring in the text's order
    expect(layoutDiagram(parseDiagram('flowchart\nA --> B --> C --> D'), { kind: 'cycle' }).kind).toBe('ring');
    // a matrix: equal cells, two by two
    const mx = layoutDiagram(parseDiagram('flowchart\nA[Quick wins]\nB[Big bets]\nC[Fill-ins]\nD[Money pits]'), { typeSize: 20, kind: 'matrix' });
    const M = mx.placed as Record<string, { cx: number; cy: number; w: number }>;
    expect([M.A.cy === M.B.cy, M.C.cy === M.D.cy, M.A.cx === M.C.cx, M.A.w === M.D.w]).toEqual([true, true, true, true]);
    // a pyramid: levels from a tip, each top as wide as the bottom above
    const py = layoutDiagram(parseDiagram('flowchart\nA[Vision]\nB[Strategy]\nC[Tactics]'), { typeSize: 20, kind: 'pyramid' });
    const L = py.placed as unknown as Record<string, { top: number; bottom: number; shape: string; cy: number }>;
    expect(L.A).toMatchObject({ shape: 'level', top: 0 });
    expect(L.B.top).toBe(L.A.bottom);
    expect(L.C.cy).toBeGreaterThan(L.B.cy);
    // a timeline: Mermaid's text, periods on one axis, events above their period
    const tl = parseDiagram('timeline\n  title The web\n  2002 : LinkedIn\n  2004 : Facebook : Google\n         : Gmail\n  section Later\n  2011 : Snapchat');
    expect(tl.nodes.filter((n: any) => n.role === 'period').map((n: any) => n.label)).toEqual(['2002', '2004', '2011']);
    expect(tl.nodes.filter((n: any) => n.of === 'p2').map((n: any) => n.label)).toEqual(['Facebook', 'Google', 'Gmail']);
    expect(tl.groups[0]).toMatchObject({ title: 'Later', nodeIds: ['p3', 'p3e1'] });
    expect(() => parseDiagram('timeline\n  : Orphan')).toThrow(/period first/);
    const tll = layoutDiagram(tl, { typeSize: 20 });
    const T = tll.placed as Record<string, { cx: number; cy: number }>;
    expect(tll.kind).toBe('timeline');
    expect(T.p1.cy).toBe(T.p3.cy);
    expect(T.p2e1.cy).toBeLessThan(T.p2.cy);
    expect(T.p2e2.cy).toBeLessThan(T.p2e1.cy);
    expect(tll.axis!.y).toBe(T.p1.cy);
    // the tool draws a pyramid's levels, a timeline's axis and title, a matrix's axes
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 6 });
    const names = async (input: any) => ((await runTool(diagram.tools[0] as never, doc, input)).ops as any[]).filter((o) => o.op === 'add' && /\/layers\//.test(o.path)).map((o) => o.value);
    const pyr = await names({ text: 'flowchart\nA[Vision]\nB[Strategy]\nC[Tactics]', kind: 'pyramid' });
    expect(pyr.find((l) => l.name === 'box Vision').props.path.v).toHaveLength(3);
    expect(pyr.find((l) => l.name === 'box Tactics').props.path.v).toHaveLength(4);
    const tlo = await names({ text: 'timeline\n  title The web\n  2002 : LinkedIn\n  2004 : Facebook' });
    expect(tlo.some((l) => l.name === 'timeline axis')).toBe(true);
    expect(tlo.find((l) => l.name === 'diagram title').props.text).toBe('The web');
    const mat = await names({ text: 'flowchart\nA[a]\nB[b]\nC[c]\nD[d]', kind: 'matrix', xAxis: 'Effort', yAxis: 'Value' });
    expect(mat.find((l) => l.name === 'matrix down').transform.rotation).toBe(-90);
  });

  it('routes a ring\'s edges by the sides facing each other, never through the boxes', () => {
    const ring = layoutDiagram(parseDiagram('flowchart LR\nA --> B --> C --> D --> E --> F --> A'), { wide: true, typeSize: 22 });
    const placed = ring.placed as Record<string, { x: number; y: number; w: number; h: number }>;
    for (const r of ring.routes as { from: string; to: string; pts: { x: number; y: number }[] }[]) {
      // the line between its two ends (the arrowhead left out) stays clear of both boxes' insides
      const [p0, p1] = [r.pts[0], r.pts[1]];
      for (const id of [r.from, r.to]) {
        const b = placed[id];
        for (let s = 1; s < 10; s++) {
          const x = p0.x + ((p1.x - p0.x) * s) / 10, y = p0.y + ((p1.y - p0.y) * s) / 10;
          const inside = x > b.x + 1 && x < b.x + b.w - 1 && y > b.y + 1 && y < b.y + b.h - 1;
          expect(inside, `${r.from}→${r.to} crosses ${id}`).toBe(false);
        }
      }
    }
  });

  it('scales the type with the boxes it fits', async () => {
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 6 });
    const reg = builtinRegistry().clone().use(diagram as never, 'diagram.js');
    const run = async (text: string) => {
      const out = await diagram.tools[0].run({ text, typeSize: 20 } as never, { doc, compId: 'main', time: 0, selection: [], registry: reg } as never as ToolContext);
      const next = JSON.parse(JSON.stringify(doc)) as TrammeDoc;
      for (const op of out.ops as never[]) applyOp(next, op);
      const layers = Object.values(next.compositions.main.layers);
      const box = layers.find((l) => String(l.name).startsWith('box '))!;
      const label = layers.find((l) => String(l.name).startsWith('label '))!;
      return (label.props!.size as number) / (box.props!.size as number[])[1];
    };
    // a short flow grows to fill the frame, a long one shrinks: the label keeps its share of its box
    const few = await run('flowchart LR\nA[Pull] --> B[Ship]');
    const many = await run('flowchart LR\nA[One] --> B[Two] --> C[Three] --> D[Four] --> E[Five] --> F[Six] --> G[Seven] --> H[Eight] --> I[Nine] --> J[Ten]');
    expect(few).toBeCloseTo(many, 1);
  });

  it('the layouts place without overlap, read in order, and switch to portrait', () => {
    const chain = parseDiagram('flowchart LR\nA --> B --> C --> D --> E');
    const wide = layoutDiagram(chain, { wide: true, typeSize: 22 });
    expect(wide.kind).toBe('layered');
    const outs = Object.fromEntries(chain.nodes.map((n) => [n.id as string, chain.edges.filter((e) => e.from === n.id).map((e) => e.to as string)]));
    expect(topoOrder(chain.nodes.map((n) => n.id), outs)).toEqual(['A', 'B', 'C', 'D', 'E']);
    // one column: the boxes line up, no two overlap
    const placedWide = wide.placed as Record<string, { cx: number; cy: number; x: number; y: number; w: number; h: number }>;
    const xs = wide.order.map((id) => placedWide[id].cx);
    expect(new Set(xs).size).toBe(5);
    for (const a of wide.order) for (const b of wide.order) {
      if (a >= b) continue;
      const A = placedWide[a], B = placedWide[b];
      const overlap = A.x < B.x + B.w && B.x < A.x + A.w && A.y < B.y + B.h && B.y < A.y + A.h;
      expect(overlap, `${a} overlaps ${b}`).toBe(false);
    }
    expect(JSON.stringify(layoutDiagram(chain, { wide: true, typeSize: 22 }))).toBe(JSON.stringify(wide));
    // without a direction, the format picks it: left to right in 16:9, top to bottom in 9:16
    const free = parseDiagram('flowchart\nA --> B --> C --> D --> E');
    expect(free.direction).toBeNull();
    expect(layoutDiagram(free, { wide: true, typeSize: 22 }).direction).toBe('LR');
    const tall = layoutDiagram(free, { wide: false, typeSize: 22 });
    expect(tall.direction).toBe('TB');
    expect(new Set(tall.order.map((id) => (tall.placed as typeof placedWide)[id].cy)).size).toBe(5);
    // a direction the text writes holds in any format
    expect(layoutDiagram(chain, { wide: false, typeSize: 22 }).direction).toBe('LR');
    expect(layoutDiagram(parseDiagram('flowchart TB\nA --> B'), { wide: true, typeSize: 22 }).direction).toBe('TB');
    expect(() => parseDiagram({ direction: 'XY', nodes: [{ id: 'a' }], edges: [] })).toThrow(/direction/);
    // RL and BT run backwards: the first box sits right of (under) the last, the edges leave by the facing side
    const rl = layoutDiagram(parseDiagram('flowchart RL\nA --> B'), { wide: true, typeSize: 22 });
    const pr = rl.placed as typeof placedWide;
    expect(pr.A.cx).toBeGreaterThan(pr.B.cx);
    expect(rl.routes[0].pts[0].x).toBe(pr.A.x); // out of A's left side
    const bt = layoutDiagram(parseDiagram('flowchart BT\nA --> B'), { wide: true, typeSize: 22 });
    const pb = bt.placed as typeof placedWide;
    expect(pb.A.cy).toBeGreaterThan(pb.B.cy);
    const ring = layoutDiagram(parseDiagram('flowchart LR\nA --> B --> C --> A'), { wide: true, typeSize: 22 });
    expect(ring.kind).toBe('ring');
    // the barycentre sweep untangles a known crossing: A feeds Z, B feeds Y, and the layout lines them up
    const crossed = parseDiagram('flowchart LR\nA --> Z\nB --> Y');
    const laid = layoutDiagram(crossed, { wide: true, typeSize: 22 });
    const placed = laid.placed as Record<string, { cy: number }>; // the pack is JavaScript: its placed boxes type loosely
    expect(placed.Z.cy).toBeLessThan(placed.Y.cy);
    expect(layoutKind(['h', 'a', 'b', 'c'], { h: ['a', 'b', 'c'], a: [], b: [], c: [] }, { h: [], a: ['h'], b: ['h'], c: ['h'] }, 3)).toBe('hub');
  });

  it('the tool builds a diagram that validates, the highlight lifting one route', async () => {
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 6 });
    doc.tokens.ink = { type: 'color', value: '#1c1917' };
    doc.tokens.plate = { type: 'color', value: '#f4f1ea' };
    doc.tokens.accent = { type: 'color', value: '#0d99ff' };
    const reg = builtinRegistry().clone().use(diagram as never, 'diagram.js');
    const tool = diagram.tools[0];
    const out = await tool.run({ text: 'flowchart LR\nA[Pull] --> B[Build] --> C[Test]\nC -->|ok| D[Ship]\nC -.->|fail| B', highlight: 'Ship' } as never, {
      doc, compId: 'main', time: 0.5, selection: [], registry: reg,
    } as never as ToolContext);
    const next = JSON.parse(JSON.stringify(doc)) as TrammeDoc;
    for (const op of out.ops as never[]) applyOp(next, op);
    expect(validate(next, reg)).toEqual([]);
    const layers = next.compositions.main.layers;
    const accents = Object.values(layers).filter((l) => (l.props?.stroke as string) === '@accent');
    expect(accents.map((l) => l.name)).toEqual(['edge A to B', 'edge B to C', 'edge C to D (ok)']);
    const dimmed = Object.values(layers).filter((l) => (l.transform?.opacity as number) === 0.35);
    expect(dimmed.length).toBe(2);
    const edges = Object.values(layers).filter((l) => String(l.name).startsWith('edge ') && !String(l.name).endsWith(' label'));
    for (const e of edges) expect((e.props!.trimEnd as { $k: unknown[] }).$k).toHaveLength(2);
  });
});

describe('localize', () => {
  const transcript = {
    version: 1 as const, duration: 4, language: 'en',
    words: [
      { w: 'One', s: 0, e: 0.5 }, { w: 'two.', s: 0.5, e: 1 },
      { w: 'Three,', s: 2, e: 2.5 }, { w: 'four!', s: 2.5, e: 3 },
    ],
  };

  it('cuts the transcript into sentences', () => {
    const lines = sentencesOf(transcript);
    expect(lines).toEqual([
      { s: 0, e: 1, text: 'One two.' },
      { s: 2, e: 3, text: 'Three, four!' },
    ]);
  });

  it('spreads the translation over the line it translates', () => {
    const out = retimed(sentencesOf(transcript), ['Un deux trois', 'Quatre !']);
    expect(out.words.map((w) => w.w)).toEqual(['Un', 'deux', 'trois', 'Quatre', '!']);
    expect(out.words[0].s).toBe(0);
    expect(out.words[2].e).toBeLessThanOrEqual(1);
    expect(out.words[3].s).toBeCloseTo(2);
    expect(out.duration).toBeGreaterThanOrEqual(3);
    // an empty translation still holds its slot
    const held = retimed(sentencesOf(transcript), ['', 'Quatre !']);
    expect(held.words[0].w).toBe('·');
  });

  it('the apply tool writes the asset and duplicates the captioning compositions', async () => {
    const mod = localize as { tools: { name: string; run: (i: never, c: ToolContext) => Promise<{ ops: unknown[]; text: string }> }[] };
    const apply = mod.tools.find((t) => t.name === 'localize-apply')!;
    const { doc } = newProject({ name: 'T', width: 1000, height: 600, fps: 30, duration: 4 });
    doc.assets.talk = { type: 'video', src: 'assets/video/talk.mp4' };
    doc.assets['transcription-talk'] = { type: 'json', src: 'assets/transcripts/talk.json' };
    doc.compositions.main.layers.cap = { type: 'captions', props: { transcript: 'transcription-talk' } } as never;
    doc.compositions.main.order = ['cap'];
    const written = new Map<string, string>();
    const ctx = {
      doc, compId: 'main', registry: builtinRegistry(), time: 0, selection: [],
      transcript: async () => transcript,
      writeFile: async (p: string, d: string | Blob) => { written.set(p, typeof d === 'string' ? d : ''); return p; },
      assetUrl: () => '', fileUrl: () => '', readText: async () => null, files: async () => [], signal: new AbortController().signal,
    } as unknown as ToolContext;
    const out = await apply.run({ transcript: 'transcription-talk', lang: 'fr', lines: ['Un deux.', 'Trois, quatre !'] } as never, ctx);
    const next = JSON.parse(JSON.stringify(doc)) as TrammeDoc;
    for (const op of out.ops as never[]) applyOp(next, op);
    expect(next.assets['transcription-talk-fr']).toBeDefined();
    expect(next.compositions['main-fr']?.name).toContain('fr');
    expect(next.compositions['main-fr']?.layers.cap?.props?.transcript).toBe('transcription-talk-fr');
    expect(written.has('assets/transcripts/transcription-talk-fr.json')).toBe(true);
  });
});

// the few patch operations the tests need, applied in place (add and replace both set; '-' appends to an array)
function applyOp(doc: TrammeDoc, op: { op: string; path: string; value?: unknown }) {
  const parts = op.path.split('/').filter(Boolean);
  let container = doc as unknown as Record<string, unknown>;
  for (let i = 0; i < parts.length - 1; i++) container = container[parts[i]] as Record<string, unknown>;
  const last = parts[parts.length - 1];
  if (op.op === 'remove') { if (Array.isArray(container)) container.splice(Number(last), 1); else delete container[last]; return; }
  if (last === '-' && op.op === 'add' && Array.isArray(container)) container.push(op.value);
  else container[last] = op.value;
}

describe('the fixes of the packs', () => {
  const host = (extra: Record<string, unknown> = {}) => ({ layerId: 'a', t: 1, frame: 30, fps: 30, width: 1920, height: 1080, duration: 6, asset: () => null, assetInfo: () => ({}), assetUrl: () => '', ...extra }) as never;

  it('screencast: the zoom brings the action to the centre without showing past the picture\'s edge', () => {
    const frame = { w: 1920, h: 1080 };
    // a point right of centre at 2x: the picture moves left, its right edge stays on the frame's
    const P = positionFor([1500, 540], 2, frame);
    expect(P[0]).toBeLessThan(960);
    expect(P[0]).toBeGreaterThanOrEqual(960 - 960);
    // a corner asks too much: clamped so the picture still covers the frame
    const C = positionFor([1920, 1080], 2, frame);
    expect(C).toEqual([0, 0]);
    expect(positionFor([200, 200], 1, frame)).toEqual([960, 540]);
  });

  it('screencast: the tool keys scale and position on the composition\'s clock, from the layer\'s start', async () => {
    const W = 320, H = 180;
    const page = (dot: boolean) => { const px = new Uint8ClampedArray(W * H * 4).fill(240); if (dot) for (let y = 60; y < 90; y++) for (let x = 200; x < 230; x++) { const i = (y * W + x) * 4; px[i] = px[i + 1] = px[i + 2] = 20; } return px; };
    const { doc } = newProject({ name: 'T', width: W, height: H, fps: 30, duration: 10 });
    doc.assets.rec = { type: 'video', src: 'assets/video/rec.mp4', name: 'Rec' } as never;
    doc.compositions.main.layers.rec = { type: 'video', in: 1, out: 9, transform: { position: [W / 2, H / 2] }, props: { video: 'rec', size: [W, H] } } as never;
    doc.compositions.main.order = ['rec'];
    // a mark blinks on the page from 2 s to 5 s of the recording: activity at each look
    const out = await runTool(screencast.tools[0], doc, { layer: 'rec' }, { extra: { readStill: async (t: number) => ({ data: page(t >= 2 && t < 5 && Math.round(t * 2) % 2 === 0), w: W, h: H }) } });
    const scale = out.ops.find((o) => o.path.endsWith('/transform/scale')) as { value: { $k: { t: number; v: number[] }[] } } | undefined;
    const position = out.ops.find((o) => o.path.endsWith('/transform/position')) as { value: { $k: { t: number; v: number[] }[] } } | undefined;
    expect(scale && position).toBeTruthy();
    // the recording's 2 s are the composition's 3 s
    expect(scale!.value.$k[0].t).toBeGreaterThanOrEqual(3 - 1e-6);
    expect(position!.value.$k.map((k) => k.t)).toEqual(scale!.value.$k.map((k) => k.t));
    // the zoomed keys move the picture toward the mark (right and up of centre: the layer goes left and down)
    const zoomed = position!.value.$k.find((_, i) => scale!.value.$k[i].v[0] > 1.05)!;
    expect(zoomed.v[0]).toBeLessThan(W / 2);
    // its own check stays silent on what it keyed
    const next = applyOps(doc, out.ops as never).doc;
    const issues = screencast.checks[0].run({ doc: next, compId: 'main', comp: next.compositions.main, samples: [], data: () => null } as never) as unknown[];
    expect(issues).toEqual([]);
  });

  it('audiogram: the wave shows the extract, not the whole sound, and its meter falls back slowly', () => {
    expect(soundTime({ from: 30, span: 10, progress: 0.5 }, 120)).toBeCloseTo(35, 6);
    expect(soundTime({ progress: 1 }, 60)).toBeCloseTo(59.99, 2);
    // a band loud at 1 s then silent: just after, the meter still shows it, fading
    const bands = [[0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]];
    const now = barsAt(bands, 4, 1.25, 1)[0], meter = meterAt(bands, 4, 1.25, 1)[0];
    expect(now).toBe(0);
    expect(meter).toBeGreaterThan(0.2);
    expect(meterAt(bands, 4, 2, 1)[0]).toBe(0);
  });

  it('audiogram: the bars stay in their box, every style drawn without error', () => {
    const analysis = { duration: 4, rate: 50, bandsRate: 12.5, bands: Array.from({ length: 32 }, () => Array(50).fill(1)) };
    for (const style of ['bars', 'mirror', 'line', 'ring']) {
      const ctx = recorder();
      audiogram.nodes[0].render.canvas2d!(ctx, { analysis: 'a', style, count: 16, fill: '#fff', ink: '#fff', from: 0, span: 4, progress: 0.5, size: [400, 100] } as never, host({ asset: () => analysis }));
      for (const c of ctx.calls.filter((x) => x.startsWith('roundRect('))) {
        const [, y, , h] = c.slice(10, -1).split(',').map(Number);
        expect(y).toBeGreaterThanOrEqual(-51);
        expect(y + h).toBeLessThanOrEqual(51);
      }
    }
  });

  it('audiogram: a video\'s sound plays from the video itself, the tool\'s operations valid', async () => {
    const analysis = JSON.stringify({ version: 1, kind: 'audio-analysis', duration: 60, rate: 50, envelope: { rms: [], low: [], mid: [], high: [] }, onsets: [], tempo: null, beats: [], downbeats: [], sections: [], bands: Array.from({ length: 32 }, () => [0.2, 0.5]) });
    const { doc } = newProject({ name: 'T', width: 1080, height: 1920, fps: 30, duration: 30 });
    doc.assets.talk = { type: 'video', src: 'assets/video/talk.mp4', name: 'Talk' } as never;
    doc.assets['analysis-talk'] = { type: 'json', src: 'assets/analyses/talk.json' } as never;
    doc.assets['transcription-talk'] = { type: 'json', src: 'assets/transcripts/talk.json' } as never;
    const out = await runTool(audiogram.tools[0], doc, { asset: 'talk', at: 12, duration: 20 }, { extra: { readText: async () => analysis } });
    const comp = Object.values(applyOps(doc, out.ops).doc.compositions).find((c) => c.name.startsWith('Audiogram'))!;
    const layers = Object.values(comp.layers);
    expect(layers.find((l) => l.type === 'video')?.props).toMatchObject({ video: 'talk', start: 12 });
    expect(layers.find((l) => l.type === 'audiogram.wave')?.props).toMatchObject({ from: 12, span: 20 });
    expect(layers.find((l) => l.type === 'captions')?.props).toMatchObject({ transcript: 'transcription-talk', start: 12 });
  });

  it('codeview: a highlighted line keeps its place when the file is cut to what fits', async () => {
    const big = Array.from({ length: 400 }, (_, i) => `const v${i + 1} = ${i + 1};`).join('\n');
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 10 });
    const out = await runTool(codeview.tools[0], doc, { code: big, lines: [300] });
    const comp = Object.values(applyOps(doc, out.ops).doc.compositions).find((c) => c.name.startsWith('Code'))!;
    const screen = Object.values(comp.layers).find((l) => l.type === 'codeview.code')!;
    const code = String(screen.props!.code).split('\n'), hl = screen.props!.highlight as number[];
    expect(hl).toHaveLength(1);
    expect(code[hl[0] - 1]).toBe('const v300 = 300;');
  });

  it('codeview: folds blocks into one line, reads a file\'s language from its name (plan P13.2)', () => {
    expect(codeview.foldLines('a\nb\nc\nd\ne', [[2, 4]])).toEqual({ text: 'a\n\ne', numbers: [1, -3, 5] });
    // ranges as objects, out of order, overlapping (the first kept), past the end (cut to it), a single line (left)
    expect(codeview.foldLines('1\n2\n3\n4\n5\n6', [{ from: 5, to: 9 }, [1, 2], [2, 3], [4, 4]]).numbers).toEqual([-2, 3, 4, -2]);
    expect(codeview.foldLines('x', 'nonsense' as never).numbers).toEqual([1]);
    expect(['app.tsx', 'main.rs', 'Dockerfile', 'lib/util.PY', 'notes.md', 'x.unknown', ''].map(codeview.langOfFile)).toEqual(['ts', 'rs', 'docker', 'py', 'md', null, null]);
  });

  it('codeview: several files go into tabs shown one after the other; folds keep a long file whole (plan P13.2)', async () => {
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 10 });
    const out = await runTool(codeview.tools[0], doc, { files: [{ name: 'app.ts', code: 'export const a = 1;' }, { name: 'style.css', code: '.a { color: red; }' }, { name: 'run.py', code: 'print(1)' }] });
    const comp = Object.values(applyOps(doc, out.ops).doc.compositions).find((c) => c.name.startsWith('Code'))!;
    const screen = Object.values(comp.layers).find((l) => l.type === 'codeview.code')!;
    expect((screen.props!.files as { lang: string }[]).map((f) => f.lang)).toEqual(['ts', 'css', 'py']);
    const keys = (screen.props!.file as { $k: { t: number; v: number }[] }).$k;
    expect(keys[0]).toEqual({ t: 0, v: 0 });
    expect(keys[keys.length - 1].v).toBe(2);
    expect(keys.every((k, i) => i === 0 || k.t > keys[i - 1].t)).toBe(true);
    await expect(runTool(codeview.tools[0], doc, { code: '  ' })).rejects.toThrow(/needs code/);
    // a 60-line file whose middle is folded fits whole, the folds passed on; the check counts the fold as one line
    const long = Array.from({ length: 60 }, (_, i) => `x${i + 1}();`).join('\n');
    const folded = await runTool(codeview.tools[0], doc, { code: long, fold: [[5, 55]] });
    const c2 = Object.values(applyOps(doc, folded.ops).doc.compositions).find((c) => c.name.startsWith('Code'))!;
    const s2 = Object.values(c2.layers).find((l) => l.type === 'codeview.code')!;
    expect(String(s2.props!.code).split('\n')).toHaveLength(60);
    expect(s2.props!.fold).toEqual([[5, 55]]);
    const placed = (props: object) => ({ id: 'c', layer: { name: 'Code', type: 'codeview.code' }, node: { type: 'codeview.code' }, props, opacity: 1, box: null });
    const issues = (props: object) => codeview.checks[0].run({ comp: { width: 1920, height: 1080 }, samples: [{ t: 0, layers: [placed(props)] }] } as never).filter((i: { message: string }) => /lines for/.test(i.message));
    expect(issues({ code: long, size: 30, panel: [1600, 800] })).toHaveLength(1);
    expect(issues({ code: long, size: 30, panel: [1600, 800], fold: [[5, 55]] })).toHaveLength(0);
  });

  it('codeview: annotations follow the window a long file is cut to, shown once the typing is over (plan P13.3)', async () => {
    const big = Array.from({ length: 400 }, (_, i) => `const v${i + 1} = ${i + 1};`).join('\n');
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 10 });
    const out = await runTool(codeview.tools[0], doc, { code: big, lines: [300], marks: [{ line: 300, text: 'v300' }], notes: [{ line: 301, text: 'next' }], errors: [{ line: 2, message: 'cut away' }] });
    const comp = Object.values(applyOps(doc, out.ops).doc.compositions).find((c) => c.name.startsWith('Code'))!;
    const screen = Object.values(comp.layers).find((l) => l.type === 'codeview.code')!;
    const code = String(screen.props!.code).split('\n');
    const marks = screen.props!.marks as { line: number; text: string }[], notes = screen.props!.notes as { line: number }[];
    expect(code[marks[0].line - 1]).toContain('v300');
    expect(code[notes[0].line - 1]).toBe('const v301 = 301;');
    // the error's line is not in the window: left out
    expect(screen.props!.errors).toBeUndefined();
    const keys = (screen.props!.annotate as { $k: { t: number; v: number }[] }).$k;
    const typed = (screen.props!.progress as { $k: { t: number }[] }).$k[1].t;
    expect(keys).toEqual([{ t: typed, v: 0 }, { t: Math.round((typed + 0.6) * 100) / 100, v: 1 }]);
  });

  it('codeview: a series of versions, one change after another; the code read from a file of the project (plan P13.4)', async () => {
    expect(codeview.versionStep(4, 0)).toEqual({ from: 0, to: 1, local: 0 });
    expect(codeview.versionStep(4, 0.5)).toMatchObject({ from: 1, to: 2 });
    expect(codeview.versionStep(4, 0.5).local).toBeCloseTo(0.5);
    expect(codeview.versionStep(4, 1)).toEqual({ from: 2, to: 3, local: 1 });
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 10 });
    const out = await runTool(codeview.tools[0], doc, { versions: ['let a = 1;', 'let a = 2;', 'const a = 2;'] });
    const comp = Object.values(applyOps(doc, out.ops).doc.compositions).find((c) => c.name.startsWith('Code'))!;
    const screen = Object.values(comp.layers).find((l) => l.type === 'codeview.code')!;
    expect(screen.props!.versions).toEqual(['let a = 1;', 'let a = 2;', 'const a = 2;']);
    const keys = (screen.props!.progress as { $k: { t: number; v: number }[] }).$k;
    expect(keys.map((k) => k.v)).toEqual([0, 0, 0.5, 0.5, 1]);
    expect(keys.every((k, i) => i === 0 || k.t > keys[i - 1].t)).toBe(true);
    // drawn half way through the second change: the text of the second and third versions both (sliding or arriving)
    const drawn: string[] = [];
    const ctx = new Proxy({ measureText: (t: string) => ({ width: String(t).length * 10 }) } as Record<string, unknown>, { get: (t, k: string) => (k in t ? t[k] : k === 'fillText' ? (x: string) => drawn.push(x) : () => {}), set: (t, k: string, v) => { t[k] = v; return true; } }) as never;
    codeview.nodes[0].render.canvas2d!(ctx, { code: '', lang: 'js', versions: ['let a = 1;', 'let a = 2;', 'const a = 2;'], from: '', progress: 0.99, highlight: [], size: 20, panel: [600, 300], ink: '#fff', accent: '#2ec4b6', accent2: '#2ec4b6', plate: '#000000', font: null } as never, { frame: 0 } as never);
    expect(drawn).toContain('2');
    // a file of the project: read in place of the code, its language and its title from its path
    const files: Record<string, string> = { 'assets/chat/app.py': 'def main():\r\n    print("hi")\r\n' };
    const read = await runTool(codeview.tools[0], doc, { file: 'assets/chat/app.py' }, { extra: { readText: async (path: string) => files[path] ?? null } });
    const c2 = Object.values(applyOps(doc, read.ops).doc.compositions).find((c) => c.name.startsWith('Code'))!;
    const s2 = Object.values(c2.layers).find((l) => l.type === 'codeview.code')!;
    expect(s2.props).toMatchObject({ code: 'def main():\n    print("hi")', lang: 'py' });
    expect(c2.name).toBe('Code · app.py');
    await expect(runTool(codeview.tools[0], doc, { file: 'assets/chat/none.py' })).rejects.toThrow(/no file/);
  });

  it('codeview: reads an asciinema recording and plays it through a small terminal (plan P13.5)', async () => {
    const v2 = [JSON.stringify({ version: 2, width: 20, height: 4, idle_time_limit: 1 }), JSON.stringify([0.2, 'o', '$ npm test\r\n']), JSON.stringify([0.3, 'i', 'x']), JSON.stringify([7.3, 'o', '\u001b[32m3 passed\u001b[0m\r\n']), JSON.stringify([7.4, 'o', '[#   ] 25%\r[####] 100%\r\n']), JSON.stringify([7.5, 'm', 'mark'])].join('\n');
    const cast = codeview.parseCast(v2);
    // the input and the marker left out (the input still moves the clock), the seven-second pause cut to the recording's own limit
    expect(cast).toMatchObject({ cols: 20, rows: 4 });
    expect(cast.events.map((e: { t: number }) => e.t)).toEqual([0.2, 1.3, 1.4]);
    expect(codeview.castScreen(cast, 0.5)).toEqual([[{ text: '$ npm test', colour: null }], []]);
    // the colours read, a carriage return writing over its line
    expect(codeview.castScreen(cast, 99)).toEqual([[{ text: '$ npm test', colour: null }], [{ text: '3 passed', colour: 'accent' }], [{ text: '[####] 100%', colour: null }], []]);
    // version 3: each time after the one before
    const v3 = [JSON.stringify({ version: 3, term: { cols: 10, rows: 3 } }), JSON.stringify([0.5, 'o', 'ab']), JSON.stringify([0.5, 'o', 'cd'])].join('\n');
    expect(codeview.parseCast(v3).events.map((e: { t: number }) => e.t)).toEqual([0.5, 1]);
    // a long line wraps at the width, the screen keeps its last rows, an erased line and a cleared screen
    const wide = codeview.parseCast([JSON.stringify({ version: 2, width: 4, height: 2 }), JSON.stringify([0, 'o', 'abcdefghij'])].join('\n'));
    expect(codeview.castScreen(wide, 1).map((r: { text: string }[]) => r.map((x) => x.text).join(''))).toEqual(['efgh', 'ij']);
    const erase = codeview.parseCast([JSON.stringify({ version: 2, width: 20, height: 3 }), JSON.stringify([0, 'o', 'hello\rhe\u001b[K']), JSON.stringify([1, 'o', '\r\nx\u001b[2Jy'])].join('\n'));
    expect(codeview.castScreen(erase, 0.5)).toEqual([[{ text: 'he', colour: null }]]);
    // cleared: the cursor stays on its row and column, as a terminal leaves it
    expect(codeview.castScreen(erase, 2)).toEqual([[], [{ text: ' y', colour: null }]]);
    expect(() => codeview.parseCast('{"hello": 1}')).toThrow(/asciinema/);
    // the tool replays one in a terminal over its length
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 10 });
    const out = await runTool(codeview.tools[0], doc, { castFile: 'assets/chat/demo.json' }, { extra: { readText: async (path: string) => (path === 'assets/chat/demo.json' ? v2 : null) } });
    const comp = Object.values(applyOps(doc, out.ops).doc.compositions).find((c) => c.name.startsWith('Code'))!;
    const term = Object.values(comp.layers).find((l) => l.type === 'codeview.terminal')!;
    expect(term.props!.cast).toBe(v2);
    expect((term.props!.progress as { $k: { t: number; v: number }[] }).$k).toEqual([{ t: 0.15, v: 0 }, { t: 1.55, v: 1 }]);
    await expect(runTool(codeview.tools[0], doc, { cast: 'not a recording' })).rejects.toThrow(/asciinema/);
  });

  it('codeview: the typing reveals the text in order, line breaks counted', () => {
    const code = 'ab\ncd\nef';
    const at = (progress: number) => {
      const ctx = recorder();
      codeview.nodes[0].render.canvas2d!(ctx, { code, lang: 'js', from: '', progress, highlight: [], size: 20, panel: [600, 400], ink: '#ffffff', accent: '#2ec4b6', accent2: '#2ec4b6', plate: '#0d1117', font: null } as never, host());
      return ctx.calls.filter((c) => c.startsWith('fillText(string')).length;
    };
    // more text drawn as the typing goes on, all of it at the end
    expect(at(0.3)).toBeLessThanOrEqual(at(0.7));
    expect(at(0.998)).toBeGreaterThanOrEqual(at(0.7));
  });

  it('math: a change between two formulas draws, centred on the layer', () => {
    const glyphs = JSON.parse(readFileSync(new URL('../../../plugins/math/glyphs.json', import.meta.url), 'utf8'));
    for (const progress of [0, 0.5, 1]) {
      const ctx = recorder();
      expect(() => math.nodes[0].render.canvas2d!(ctx, { tex: 'a^2 + b^2 = c^2', to: 'c = \\sqrt{a^2 + b^2}', glyphs: 'g', progress, size: 48, colours: {}, fill: '#fff', accent: '#2ec4b6', accent2: '#2ec4b6' } as never, host({ asset: () => glyphs }))).not.toThrow();
      // the first move is the centring: half the formula's width to the left
      const first = ctx.calls.find((c) => c.startsWith('translate('))!;
      expect(Number(first.slice(10).split(',')[0])).toBeLessThan(0);
    }
    // \text and \color read; a symbol the font lacks is refused by the tool before anything is written
    expect(() => parseTex('\\color{accent}{x} + \\text{area}')).not.toThrow();
  });

  it('math: the tool reuses the glyph table a project already holds', async () => {
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 6 });
    const first = await runTool(math.tools[0], doc, { tex: 'a + b' });
    const after = applyOps(doc, first.ops).doc;
    const second = await runTool(math.tools[0], after, { tex: 'x^2' });
    expect(second.ops.filter((o) => o.path.startsWith('/assets/'))).toEqual([]);
    await expect(runTool(math.tools[0], doc, { tex: 'a ⊕ b' })).rejects.toThrow(/no glyph/);
  });

  it('matter: contours paired by size, wound alike, the extra one growing from a point', () => {
    const sq = (x: number, y: number, s: number) => ({ v: [[x, y], [x + s, y], [x + s, y + s], [x, y + s]], closed: true });
    const pairs = pairContours([sq(0, 0, 100)], [sq(0, 0, 100), sq(300, 0, 20)], 16);
    expect(pairs).toHaveLength(2);
    // the small square of the second shape grows from its centre
    const grow = pairs[1];
    expect(new Set(grow[0].map((p: number[]) => p.join(','))).size).toBe(1);
    // a shape walked the other way is turned round before the morph
    const A = resample(sq(0, 0, 100), 9).slice(0, 8), B = [...A].reverse();
    expect(aligned(A, B)).toEqual(A);
  });

  it('matter: the morph reads the Béziers, not only the vertices', () => {
    // a circle of four vertices and their tangents: its outline is round, not a diamond
    const k = 55.2;
    const circle = { v: [[100, 0], [0, 100], [-100, 0], [0, -100]], i: [[0, -k], [k, 0], [0, k], [-k, 0]], o: [[0, k], [-k, 0], [0, -k], [k, 0]], closed: true };
    const pts = resample(circle, 33);
    for (const [x, y] of pts) expect(Math.hypot(x, y)).toBeGreaterThan(97);
  });

  it('matter: the flood covers the frame at 1 and leaves it dry at 0; the paper covers it at the cut', () => {
    const draw = (progress: number) => {
      const ctx = recorder();
      matter.nodes[1].render.canvas2d!(ctx, { seed: 1, blobs: 6, mode: 'flood', progress, speed: 1, cell: 20, fill: '#fff', size: [400, 240] } as never, host());
      return ctx.calls.filter((c) => c.startsWith('lineTo(')).length;
    };
    expect(draw(0)).toBe(0);
    expect(draw(1)).toBeGreaterThan(0);
    const { outline } = sheetOf(1920, 1080, 0.5, 1, 16);
    const xs = outline.map((p: number[]) => p[0]), ys = outline.map((p: number[]) => p[1]);
    expect(Math.min(...xs)).toBeLessThan(-960);
    expect(Math.max(...xs)).toBeGreaterThan(960);
    expect(Math.min(...ys)).toBeLessThan(-540);
    expect(Math.max(...ys)).toBeGreaterThan(540);
  });

  it('maps: the camera\'s centre lands in the middle, the world one aspect in any format', () => {
    for (const kind of ['equirect', 'naturalEarth', 'mercator', 'ortho']) {
      const c = toFrame(kind, [4.83, 45.76], [4.83, 45.76], 6, 1080)!;
      expect(Math.abs(c[0])).toBeLessThan(1e-6);
      expect(Math.abs(c[1])).toBeLessThan(1e-6);
    }
    // a degree east and a degree north cover the same pixels at the equator (equirect)
    const e = toFrame('equirect', [1, 0], [0, 0], 1, 1000)!, n = toFrame('equirect', [0, 1], [0, 0], 1, 1000)!;
    expect(Math.abs(e[0])).toBeCloseTo(Math.abs(n[1]), 6);
  });

  it('maps: labels kept apart, a flight never faster than the eye, the routes drawn in turn', () => {
    const pins = [{ name: 'Lyon', x: 0, y: 0 }, { name: 'Grenoble', x: 30, y: 4 }, { name: 'Dakar', x: 400, y: 300 }];
    const labels = placeLabels(pins, (s: string) => s.length * 12, 20);
    const boxes = labels.map((l, i) => l && { x: l.align === 'left' ? l.x : l.align === 'right' ? l.x - pins[i].name.length * 12 : l.x - (pins[i].name.length * 12) / 2, y: l.y - 10, w: pins[i].name.length * 12, h: 20 });
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      if (a && b) expect(a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y).toBe(false);
    }
    const f = flightKeys([{ lon: 4.8, lat: 45.7 }, { lon: -17.4, lat: 14.7 }], 12, { center: [-6, 30], zoom: 3 });
    for (let k = 1; k < f.keys.length; k++) {
      const dt = f.keys[k].t - f.keys[k - 1].t;
      if (dt > 0.05) expect(Math.abs(Math.log2(f.keys[k].z / f.keys[k - 1].z)) / dt).toBeLessThanOrEqual(1.7);
    }
    expect(f.keys.at(-1)).toMatchObject({ x: -6, y: 30, z: 3 });
    expect(routeShare(0.5, 0, 2)).toBe(1);
    expect(routeShare(0.5, 1, 2)).toBe(0);
  });

  it('maps: a still map exports its countries, routes and pins as SVG', () => {
    const shapes = { countries: [{ name: 'France', rings: [{ pts: [[-4, 48], [8, 49], [7, 43], [-1, 43]] }] }] };
    const svg = maps.nodes[0].export!.svg!({ shapes: 'atlas', projection: 'mercator', centerX: 2, centerY: 46, zoom: 8, highlight: ['France'], pins: [{ name: 'Lyon', lon: 4.8, lat: 45.7 }], routes: [], progress: 1, land: '#2b3440', plate: '#0e1420', accent: '#2ec4b6', ink: '#f4f5f7', labels: true, font: null } as never, { width: 1920, height: 1080, json: () => shapes });
    expect(svg).toMatch(/<path d="M/);
    expect(svg).toMatch(/fill="#2ec4b6"/);
    expect(svg).toMatch(/>Lyon</);
  });

  it('charts: a function needs no data set, a scatter reads its points, a race runs over the composition', async () => {
    const { doc } = newProject({ name: 'T', width: 1080, height: 1920, fps: 30, duration: 12 });
    const fn = await runTool(charts.tools[0], doc, { kind: 'function', points: [[0, 0], [0.5, 0.25], [1, 1]] });
    expect(fn.ops.length).toBeGreaterThan(0);
    doc.assets.pts = { type: 'json', src: 'assets/data/pts.json' } as never;
    const sc = await runTool(charts.tools[0], doc, { data: 'pts', kind: 'scatter' }, { extra: { readText: async () => JSON.stringify([{ name: 'A', x: 1, y: 2 }, { name: 'B', x: 3, y: 1 }]) } });
    const scatter = sc.ops.find((o) => (o as { value?: { type?: string } }).value?.type === 'chart.scatter') as { value: { props: { values: unknown[] } } };
    expect(scatter.value.props.values).toHaveLength(2);
    doc.assets.race = { type: 'json', src: 'assets/data/race.csv' } as never;
    const csv = 'year,A,B\n2000,1,2\n2001,3,1\n2002,4,5';
    const rc = await runTool(charts.tools[0], doc, { data: 'race', kind: 'race' }, { extra: { readText: async () => csv } });
    const race = rc.ops.find((o) => (o as { value?: { type?: string } }).value?.type === 'chart.race') as { value: { props: { progress: { $k: { t: number }[] } } } };
    expect(race.value.props.progress.$k.at(-1)!.t).toBeGreaterThan(2);
  });

  it('chat: the thread lives in the phone\'s screen, inside the frame in 16:9', async () => {
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 12 });
    const out = await runTool(chat.tools[0], doc, { script: 'A: hi\nB: hello 👀\nA: so?' });
    const comp = Object.values(applyOps(doc, out.ops).doc.compositions).find((c) => c.name === 'Chat')!;
    const thread = comp.layers.thread, phone = comp.layers.phone;
    const [sw, sh] = thread.props!.screen as number[], [pw, ph] = phone.props!.size as number[];
    expect(sw).toBeLessThan(pw);
    expect(sh).toBeLessThan(ph);
    expect(ph).toBeLessThanOrEqual(1080);
    expect(out.text).toMatch(/emoji tool/);
  });

  it('emoji: a chat thread\'s emoji become the pack\'s pictures', async () => {
    const { doc } = newProject({ name: 'T', width: 1080, height: 1920, fps: 30, duration: 6 });
    doc.compositions.main.layers.thread = { type: 'chat.thread', props: { script: 'A: look 🔥\nB: wow 👍🏽' } } as never;
    doc.compositions.main.order = ['thread'];
    const out = await runTool(emoji.tools[0], doc, { layer: 'thread' }, { extra: { writeFile: async (p: string) => p } });
    const map = (out.ops.find((o) => o.path.endsWith('/props/emoji')) as { value: Record<string, string> }).value;
    expect(Object.keys(map)).toContain('🔥');
    expect(Object.keys(map)).toContain('👍🏽');
  });

  it('handmade: twos jitter a position by pixels, a factor by a hundredth of that', () => {
    const at = (v: unknown) => handmade.modifiers[0].apply(v, { n: 2, jitter: 4 }, { t: 0.5, fps: 30, base: () => v, seed: 3 } as never);
    const moved = at([500, 300]) as number[];
    expect(Math.abs(moved[0] - 500) + Math.abs(moved[1] - 300)).toBeGreaterThan(0.01);
    const scale = at([1, 1]) as number[];
    expect(Math.abs(scale[0] - 1)).toBeLessThanOrEqual(0.04);
  });

  it('print: the risograph preset sets the inks the riso pass reads', () => {
    const riso = print.presets.find((p) => p.name === 'risograph')!;
    expect(Object.keys(riso.effects![0].props!)).toEqual(expect.arrayContaining(['inkA', 'inkB']));
  });
});

describe('qr', () => {
  // reference symbols from another encoder (segno, its byte-mode padding brought to the spec's): rows as hex, the top left module the highest bit
  const VECTORS = [
    { text: "tramme", level: 'L', version: 1, mask: 0, rows: ["1fc57f","104141","17545d","17415d","174b5d","104e41","1fd57f","1400","1df5c4","f1ea9","45ae3","18a3b2","f7ee3","1469","1fd11f","105043","175973","1742b6","1752fd","105382","1fd2e3"] },
    { text: "https://example.com", level: 'M', version: 2, mask: 1, rows: ["1fd547f","104dd41","175c95d","1749c5d","174a45d","105b441","1fd557f","9700","1467d25","1b9faeb","12ee29d","99f928","3f5b61","d1d363","1dd1fcd","2b5b8","1968df2","10d11","1fd6151","1040b13","174bbf3","1749096","1759fbb","104b7f0","1fdcd49"] },
    { text: 'x'.repeat(120), level: 'M', version: 7, mask: 2, rows: ["1fc10aeac97f","104820bf9a41","175d75153a5d","17582f40635d","17517bfac75d","105b091f9041","1fd55555557f","1d01153c00","17c0a9f06a7c","3f5eac3a3","86000bf95f6","1c8e04153c5c","184fbc406a09","706f9eac3a3","1569e3bf95f6","b636153c5c","1b6bdc406a09","1aa6e9eac3a3","e4903bf95f6","1e9646153c5c","ff9fdf06bf9","1716791ac313","b56855f9756","b14df153d1c","1ffa37f069f9","623bf4ac103","b7580ef96a6","b08d4b53efc","1edc13106959","41bbb4ac103","1640cef96a6","171944b53efc","bdc07106959","c1f8b4ac103","1647cef96a6","f19b4b53efc","137cc7f069f9","1c2b1ac113","1fc2675f9556","105a13153d1c","175649f06bf9","1752241ac253","1751614f9706","104f13e53dac","1fd54ab068fa"] },
  ];
  const rowsOf = (m: boolean[][]) => m.map((row) => BigInt('0b' + row.map((v) => (v ? '1' : '0')).join('')).toString(16));

  it('encodes the reference symbols module for module, the mask chosen by its penalty', () => {
    for (const v of VECTORS) {
      const code = qr.encodeQr(v.text, v.level);
      expect([code.version, code.mask], v.text.slice(0, 20)).toEqual([v.version, v.mask]);
      expect(rowsOf(code.matrix!)).toEqual(v.rows);
    }
  });

  it('computes the Reed-Solomon codewords, the format and version bits of the standard', () => {
    // HELLO WORLD at 1-M: its 16 data codewords and their 10 of correction
    expect(qr.rsRemainder([32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17], 10)).toEqual([196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
    expect(qr.formatBits('L', 0).toString(2).padStart(15, '0')).toBe('111011111000100');
    expect(qr.formatBits('M', 5).toString(2).padStart(15, '0')).toBe('100000011001110');
    expect(qr.versionBits(7)).toBe(0x07c94);
    expect(qr.versionBits(8)).toBe(0x085bc);
    expect(qr.alignmentPositions(7)).toEqual([6, 22, 38]);
    expect(qr.alignmentPositions(20)).toEqual([6, 34, 62, 90]);
    // the byte capacities of the standard's table
    expect(['L', 'M', 'Q', 'H'].map((l) => qr.byteCapacity(1, l))).toEqual([17, 14, 11, 7]);
    expect(['L', 'M', 'Q', 'H'].map((l) => qr.byteCapacity(10, l))).toEqual([271, 213, 151, 119]);
    expect(['L', 'M', 'Q', 'H'].map((l) => qr.byteCapacity(20, l))).toEqual([858, 666, 482, 382]);
  });

  it('scores the masks as the standard does', () => {
    const blank = Array.from({ length: 21 }, () => new Array(21).fill(false));
    // 21 runs of 21 each way (3 + 16 each), 400 blocks, no finder-like pattern, all light (10 x 10)
    expect(qr.penalty(blank)).toBe(21 * 2 * 19 + 400 * 3 + 100);
    const checker = Array.from({ length: 21 }, (_, y) => Array.from({ length: 21 }, (_, x) => (x + y) % 2 === 0));
    expect(qr.penalty(checker)).toBe(0);
  });

  it('grows the version with the text, the level, and refuses past version 20', () => {
    expect(qr.encodeQr('a', 'L').version).toBe(1);
    expect(qr.encodeQr('a'.repeat(18), 'L').version).toBe(2);
    expect(qr.encodeQr('a'.repeat(858), 'L').version).toBe(20);
    expect(() => qr.encodeQr('a'.repeat(859), 'L')).toThrow(/too long/);
    // UTF-8: an accent or an emoji takes its bytes
    expect(qr.encodeQr('é'.repeat(9), 'L').version).toBe(2);
  });

  it("leaves the picture's hole at level H, the reveal deterministic, any frame alone", () => {
    const hole = qr.pictureHole(41);
    expect(hole.to - hole.from).toBeLessThanOrEqual(Math.ceil(41 * 0.25));
    const draw = (progress: number) => {
      const ctx = recorder();
      qr.nodes[0].render.canvas2d!(ctx, { text: 'https://example.com', level: 'M', style: 'square', size: 400, quiet: 4, picture: null, progress, reveal: 'random', ink: '#111111', plate: '#ffffff' } as never, { layerId: 'q', t: 0, frame: 0, fps: 30, width: 1920, height: 1080, duration: 4, asset: () => null, assetInfo: () => ({}), assetUrl: () => '' } as never);
      return ctx.calls.filter((c) => c.startsWith('fillRect(')).length;
    };
    expect(draw(0.5)).toBe(draw(0.5));
    expect(draw(0.2)).toBeLessThan(draw(0.8));
    expect(draw(0)).toBe(1); // the plate alone
  });

  it('exports a still code to SVG and Lottie', () => {
    const p = { text: 'tramme', level: 'L', style: 'square', size: 210, quiet: 4, picture: null, progress: 1, reveal: 'scan', ink: '#111111', plate: '#ffffff' };
    const svg = qr.nodes[0].export!.svg!(p as never);
    expect(svg).toMatch(/^<rect/);
    expect(svg).toMatch(/<path d="M/);
    const lottie = qr.nodes[0].export!.lottie!(p as never) as { ty: string; it: { ty: string }[] }[];
    expect(lottie.map((g) => g.ty)).toEqual(['gr', 'gr']);
    expect(lottie[0].it.filter((i) => i.ty === 'rc').length).toBeGreaterThan(20);
  });

  it('the check flags small modules, a thin quiet zone, an inverted or faint code, and a short stay', () => {
    const placed = (props: Record<string, unknown>, layer: Record<string, unknown> = {}) => ({ id: 'q', layer: { name: 'Code', type: 'qr.code', in: 0, out: 6, ...layer }, node: { type: 'qr.code' }, props: { text: 'https://example.com', level: 'M', style: 'square', size: 520, quiet: 4, picture: null, progress: 1, reveal: 'scan', ink: '#111111', plate: '#ffffff', ...props }, opacity: 1, box: null });
    const run = (pl: ReturnType<typeof placed>) => (qr.checks[0].run({ doc: {}, compId: 'main', comp: { width: 1080, height: 1920, fps: 30, duration: 10 }, samples: [{ t: 1, layers: [pl] }], data: () => null } as never) as { message: string }[]).map((i) => i.message);
    expect(run(placed({}))).toEqual([]);
    expect(run(placed({ size: 90 })).join()).toMatch(/under 5/);
    expect(run(placed({ quiet: 1 })).join()).toMatch(/quiet zone/);
    expect(run(placed({ ink: '#ffffff', plate: '#111111' })).join()).toMatch(/light modules on a dark plate/);
    expect(run(placed({ ink: '#9a9a9a' })).join()).toMatch(/under 4:1/);
    expect(run(placed({}, { out: 2 })).join()).toMatch(/3 s/);
  });
});

describe('extrude', () => {
  const sq = (x: number, y: number, w: number) => [[x, y], [x + w, y], [x + w, y + w], [x, y + w]] as [number, number][];
  const triArea = (pts: number[][], t: number[]) => {
    let s = 0;
    for (let k = 0; k < t.length; k += 3) { const [a, b, c] = [pts[t[k]], pts[t[k + 1]], pts[t[k + 2]]]; s += ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2; }
    return s;
  };

  it('triangulates a shape with holes: every triangle facing up, the holes left empty', () => {
    const shapes = extrude.shapesOf([sq(0, 0, 10), sq(2, 2, 2), sq(6, 6, 2)]);
    expect(shapes).toHaveLength(1);
    expect(shapes[0].holes).toHaveLength(2);
    const { points, triangles } = extrude.triangulate(shapes[0].outer, shapes[0].holes);
    // n + 2h - 2 triangles, their areas summing to the outline less its holes
    expect(triangles.length / 3).toBe(12 + 2 * 2 - 2);
    expect(triArea(points, triangles)).toBeCloseTo(100 - 4 - 4, 6);
    for (let k = 0; k < triangles.length; k += 3) expect(triArea(points, triangles.slice(k, k + 3))).toBeGreaterThan(0);
  });

  it('triangulates a concave outline, and an island inside a hole stays solid', () => {
    const L = [[0, 0], [6, 0], [6, 2], [2, 2], [2, 6], [0, 6]] as [number, number][];
    const { points, triangles } = extrude.triangulate(L);
    expect(triArea(points, triangles)).toBeCloseTo(6 * 2 + 2 * 4, 6);
    // a target: a disc, its hole, a dot inside the hole
    const shapes = extrude.shapesOf([sq(0, 0, 12), sq(3, 3, 6), sq(5, 5, 2)]);
    expect(shapes).toHaveLength(2);
    expect(shapes.map((x: { holes: unknown[] }) => x.holes.length).sort()).toEqual([0, 1]);
  });

  it('writes a .glb the 3D model node reads back, a primitive per colour', () => {
    const shape = extrude.shapesOf([sq(-1, -1, 2), sq(-0.4, -0.4, 0.8)])[0];
    const mesh = extrude.extrudeShape(shape, 0.5, 0.05);
    const glb = extrude.writeGlb([{ ...mesh, color: [1, 0, 0, 1] }, { ...extrude.extrudeShape(extrude.shapesOf([sq(2, 2, 1)])[0], 0.5, 0), color: [0, 0, 1, 1] }]);
    const model = parseGltf(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength));
    expect(model.roots[0].prims).toHaveLength(2);
    expect(model.roots[0].prims[0].color).toEqual([1, 0, 0, 1]);
    expect(model.roots[0].prims[0].positions.length).toBe(mesh.positions.length);
    expect(Array.from(model.roots[0].prims[0].indices)).toEqual(mesh.indices);
    // the solid is closed: as deep as asked, front and back faces facing out
    const zs = mesh.positions.filter((_: number, i: number) => i % 3 === 2);
    expect(Math.max(...zs) - Math.min(...zs)).toBeCloseTo(0.5, 6);
    expect(model.radius).toBeGreaterThan(1);
  });

  it('the tool extrudes a group of paths into a turning model, the flat logo hidden', async () => {
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 6 });
    const pv = (pts: [number, number][]) => ({ v: pts, closed: true });
    doc.compositions.main.layers.outer = { type: 'shape.path', props: { path: pv(sq(0, 0, 200)), fill: '@accent' } } as never;
    doc.compositions.main.layers.hole = { type: 'shape.path', props: { path: pv(sq(60, 60, 80)), fill: '@accent' } } as never;
    doc.compositions.main.layers.logo = { type: 'group', name: 'Logo', transform: { anchor: [100, 100], position: [960, 540], scale: [2, 2] }, children: ['outer', 'hole'] } as never;
    doc.compositions.main.order = ['logo'];
    const written: Record<string, Blob> = {};
    const out = await runTool(extrude.tools[0], doc, { layer: 'logo' }, { extra: { writeFile: async (p: string, d: Blob) => { written[p] = d; return p; } } });
    const next = applyOps(doc, out.ops as never).doc;
    const model = Object.values(next.compositions.main.layers).find((l) => l.type === 'model.3d')!;
    expect(model.props).toMatchObject({ spin: 30, light: 'studio' });
    expect(model.transform!.position).toEqual([960, 540]);
    expect(next.compositions.main.layers.logo.visible).toBe(false);
    const file = Object.values(written)[0];
    const glb = parseGltf(await file.arrayBuffer());
    expect(glb.roots[0].prims).toHaveLength(1);
    // the accent, as a linear colour
    expect(glb.roots[0].prims[0].color[1]).toBeGreaterThan(glb.roots[0].prims[0].color[0]);
    await expect(runTool(extrude.tools[0], doc, { layer: 'hole', bevel: 0 })).resolves.toBeTruthy();
  });

  const face = (name: string) => JSON.parse(readFileSync(new URL(`../../../plugins/extrude/${name}.json`, import.meta.url), 'utf8'));

  it('sets words in a shipped face: its advances and kerning, the lines centred, the characters it has not named', () => {
    const archivo = face('archivo-black');
    expect(Object.keys(extrude.FACES)).toEqual(['archivo-black', 'dm-serif-display', 'bebas-neue']);
    for (const f of Object.keys(extrude.FACES)) expect(Object.keys(face(f).glyphs).length).toBeGreaterThan(190);
    const { contours, missing } = extrude.textContours(archivo, 'Été', 200);
    expect(missing).toEqual([]);
    const xs = contours.flat().map((p: number[]) => p[0]);
    // the line centred on 0
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(0, -1);
    // a kerned pair sits closer than the sum of its advances
    const pair = Object.entries(archivo.kern as Record<string, number>).find(([k, v]) => v < 0 && [...k].length === 2 && [...k].every((c) => archivo.glyphs[c]?.v?.length))!;
    const widthOf = (t: string) => { const all = extrude.textContours(archivo, t, 1000).contours.flat().map((p: number[]) => p[0]); return Math.max(...all) - Math.min(...all); };
    const [a, b] = [...pair[0]], apart = widthOf(`${a} ${b}`) - archivo.glyphs[' '].adv;
    expect(widthOf(pair[0])).toBeLessThan(apart);
    // two lines: the second below the first, both centred
    const two = extrude.textContours(archivo, 'A\nA', 200).contours;
    const ys = two.map((c: number[][]) => Math.min(...c.map((p) => p[1])));
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(200);
    expect(extrude.textContours(archivo, 'A✓', 200).missing).toEqual(['✓']);
  });

  it('the words tool writes a model the 3D node reads, its letters with their counters', async () => {
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 6 });
    const written: Record<string, Blob> = {};
    const packFile = async (p: string) => readFileSync(new URL(`../../../plugins/extrude/${p}`, import.meta.url), 'utf8');
    const words = extrude.tools[1];
    expect(words.name).toBe('extrude-text');
    const out = await runTool(words, doc, { text: 'BOOK', face: 'dm-serif-display' }, { extra: { packFile, writeFile: async (p: string, d: Blob) => { written[p] = d; return p; } } });
    const next = applyOps(doc, out.ops as never).doc;
    const model = Object.values(next.compositions.main.layers).find((l) => l.type === 'model.3d')!;
    expect(model.props).toMatchObject({ spin: 0, light: 'studio', height: 1440 });
    expect(model.transform!.position).toEqual([960, 540]);
    const glb = parseGltf(await Object.values(written)[0].arrayBuffer());
    expect(glb.roots[0].prims).toHaveLength(1);
    expect(glb.roots[0].prims[0].indices.length).toBeGreaterThan(300);
    expect(out.text).toContain('DM Serif Display');
    await expect(runTool(words, doc, { text: '  ' }, { extra: { packFile } })).rejects.toThrow(/which words/);
  });
});

describe('the device frame around built layers', () => {
  const device = walkthrough.nodes[0];
  const props = (extra: Record<string, unknown> = {}) => ({ screen: null, device: 'phone', scroll: 0, url: '', bezel: '#12171D', shadow: true, size: [560, 1120], font: null, fill: '#FFFFFF', part: 'whole', ...extra });
  const host = { asset: () => { throw new Error('no asset'); } } as never;

  it('gives the screen\'s rectangle of the frame, the numbers the drawing uses', () => {
    expect(walkthrough.screenOf({ size: [560, 1120], device: 'phone' })).toMatchObject({ x: -260.4, y: -540.4, w: 520.8, h: 1080.8 });
    expect(walkthrough.screenOf({ size: [560, 1120], device: 'phone' }).radius).toBeCloseTo(560 * 0.09 * 0.72, 6);
    // a browser keeps room for its bar under the top edge
    expect(walkthrough.screenOf({ size: [1100, 720], device: 'browser' })).toMatchObject({ x: -550, y: -360 + 720 * 0.075, w: 1100, h: 720 - 720 * 0.075 });
  });

  it('draws the frame without a screenshot, and each part apart', () => {
    const draw = (extra: Record<string, unknown>) => { const ctx = recorder(); device.render.canvas2d!(ctx, props(extra) as never, host); return ctx.calls; };
    expect(draw({}).filter((c) => c.startsWith('fill(')).length).toBeGreaterThan(1);
    const under = draw({ part: 'under' }), over = draw({ part: 'over' }), whole = draw({});
    // the notch (a rounded rect after the screen) belongs to the over part only
    expect(under.filter((c) => c.startsWith('roundRect(')).length).toBeLessThan(whole.filter((c) => c.startsWith('roundRect(')).length);
    expect(over.filter((c) => c.startsWith('roundRect(')).length).toBe(1);
    expect(over.some((c) => c.startsWith('clip('))).toBe(false);
  });

  it('draws the bar of a browser or a window at the top of the frame, not across its middle', () => {
    for (const kind of ['browser', 'window']) {
      const ctx = recorder();
      device.render.canvas2d!(ctx, props({ device: kind, part: 'over', size: [1100, 720] }) as never, host);
      const bar = ctx.calls.findIndex((c) => c.startsWith('roundRect(0,0,1100,54'));
      expect(bar, kind).toBeGreaterThan(-1);
      expect(ctx.calls.slice(0, bar), kind).toContain('translate(-550,-360)');
      expect(ctx.calls.slice(bar), kind).toContain('restore()');
    }
  });

  it('draws nothing of its own on an empty screen but the colour of the screen', () => {
    const ctx = recorder();
    device.render.canvas2d!(ctx, props() as never, host);
    expect(ctx.calls.some((c) => c.startsWith('fillText('))).toBe(false);
  });

  it('device-screen lays the frame around a content group the screen clips', async () => {
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 6 });
    const out = await runTool(walkthrough.tools[1], doc, { device: 'phone', name: 'Phone' });
    const comp = applyOps(doc, out.ops as never).doc.compositions[doc.root];
    const group = Object.values(comp.layers).find((l) => l.name === 'Phone')!;
    expect(group.type).toBe('group');
    const kids = (group.children ?? []).map((id) => ({ id, ...comp.layers[id] }));
    expect(kids.map((k) => k.type)).toEqual(['ui.device', 'shape.rect', 'group', 'ui.device']);
    expect(kids[1].name).toBe('Phone · screen');
    expect(kids[2].name).toBe('Phone · content');
    expect(kids[0].props).toMatchObject({ part: 'under' });
    expect(kids[3].props).toMatchObject({ part: 'over' });
    expect(kids[1].visible).toBe(false);
    expect(kids[2].clip).toBe(kids[1].id);
    // 86 % of the composition's height by default
    expect((kids[0].props!.size as number[])[1]).toBe(Math.round(1080 * 0.86));
    const s = walkthrough.screenOf({ size: kids[0].props!.size as [number, number], device: 'phone' });
    expect(kids[1].props).toMatchObject({ size: [s.w, s.h], radius: s.radius });
    expect(out.text).toContain(`${Math.round(s.w)} x ${Math.round(s.h)} px`);
    expect(out.text).toContain('Phone · content');
    expect(out.text).toMatch(/centre/);
    expect(comp.order).toContain(Object.entries(comp.layers).find(([, l]) => l === group)![0]);
  });
});

describe('the mockup frames (plan F10.1)', () => {
  const device = walkthrough.nodes[0];
  const NEW = ['phone-punch', 'phone-home', 'tablet', 'laptop', 'monitor', 'watch', 'browser-light', 'desktop', 'card', 'poster', 'box', 'mug', 'tshirt'];
  const host = { asset: () => { throw new Error('no asset'); } } as never;
  const propsOf = (kind: string, size: [number, number]) => ({ screen: null, device: kind, scroll: 0, url: 'Tramme', bezel: '#12171D', shadow: true, size, font: null, fill: '#FFFFFF', part: 'whole' });
  const presetOf = (kind: string) => (walkthrough.presets as unknown as { layer?: { props: { device?: string; size: [number, number] } } }[]).find((x) => x.layer?.props.device === kind);

  it('are the three of before and thirteen more, each with a preset of the library', () => {
    expect((device.props as unknown as { device: { options: string[] } }).device.options).toEqual(['phone', 'browser', 'window', ...NEW]);
    for (const kind of NEW) expect(presetOf(kind), kind).toBeDefined();
  });

  it('each has its screen or printed area inside its box, and draws its parts apart, the over part never clipping', () => {
    for (const kind of NEW) {
      const [rw, rh] = presetOf(kind)!.layer!.props.size, size: [number, number] = [Math.round(rw * 1000), Math.round(rh * 1000)];
      const s = walkthrough.screenOf({ size, device: kind });
      expect(s.w > 0 && s.h > 0, kind).toBe(true);
      expect(s.x >= -size[0] / 2 - 0.01 && s.y >= -size[1] / 2 - 0.01 && s.x + s.w <= size[0] / 2 + 0.01 && s.y + s.h <= size[1] / 2 + 0.01, kind).toBe(true);
      for (const part of ['whole', 'under', 'over']) {
        const ctx = recorder();
        device.render.canvas2d!(ctx, { ...propsOf(kind, size), part } as never, host);
        if (part === 'over') expect(ctx.calls.some((c) => c.startsWith('clip(')), kind).toBe(false);
        else expect(ctx.calls.some((c) => c.startsWith('clip(')), kind).toBe(true);
      }
    }
  });

  it('device-screen frames each one in both orientations, never wider than the composition', async () => {
    for (const kind of NEW) for (const [W, H] of [[1920, 1080], [1080, 1920]]) {
      const { doc } = newProject({ name: 'T', width: W, height: H, fps: 30, duration: 6 });
      const out = await runTool(walkthrough.tools[1], doc, { device: kind });
      const next = applyOps(doc, out.ops as never).doc, comp = next.compositions[next.root];
      const frame = Object.values(comp.layers).find((l) => l.type === 'ui.device')!;
      const [w, h] = frame.props!.size as number[];
      expect(w <= W * 0.92 + 1 && h <= H * 0.86 + 1, `${kind} ${W}x${H}: ${w}x${h}`).toBe(true);
      expect(validate(next, registryOf()), kind).toEqual([]);
    }
  });

  it('walkthrough lays its screens in every screen frame, a tall film for the tall ones', async () => {
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 6 });
    doc.assets.shot = { type: 'image', src: 'assets/shot.png' } as never;
    for (const kind of ['phone-punch', 'phone-home', 'tablet', 'laptop', 'monitor', 'watch', 'browser-light', 'desktop']) {
      const out = await runTool(walkthrough.tools[0], doc, { screens: ['shot'], device: kind });
      const next = applyOps(doc, out.ops as never).doc, comp = Object.values(next.compositions).find((c) => c.name.startsWith('Walkthrough'))!;
      expect(comp.height > comp.width, kind).toBe(['phone-punch', 'phone-home', 'watch'].includes(kind));
      const [w, h] = Object.values(comp.layers)[0].props!.size as number[];
      expect(w <= comp.width && h <= comp.height, kind).toBe(true);
      expect(validate(next, registryOf()), kind).toEqual([]);
    }
    await expect(runTool(walkthrough.tools[0], doc, { screens: ['shot'], device: 'mug' })).rejects.toThrow(/unknown device/);
  });
});

describe('a picture, a video or a composition on a mockup frame (plan F10.2)', () => {
  const project = () => {
    const { doc } = newProject({ name: 'T', width: 1920, height: 1080, fps: 30, duration: 6 });
    doc.assets.shot = { type: 'image', src: 'assets/shot.png' } as never;
    doc.assets.clip = { type: 'video', src: 'assets/clip.mp4' } as never;
    doc.compositions.app = { name: 'App', width: 400, height: 800, fps: 30, duration: 3, layers: {}, order: [] } as never;
    const c = doc.compositions[doc.root];
    c.layers.lap = { type: 'ui.device', name: 'My laptop', in: 1, out: 5, transform: { position: [700, 500], rotation: 4 }, props: { device: 'laptop', size: [900, 562] } } as never;
    c.layers.holder = { type: 'group', children: ['lap'] } as never;
    c.order.push('holder');
    return doc;
  };
  const tool = walkthrough.tools[1];

  it('turns a frame drawn whole into its parts where it stands, the screen covered by the picture, one undo away', async () => {
    const start = project();
    const out = await runTool(tool, start, { frame: 'lap', fill: 'shot' });
    const { doc, inverse } = applyCore(start, out.ops as never), c = doc.compositions[doc.root];
    expect(c.layers.holder.children).toEqual(['lap']);
    const g = c.layers.lap;
    expect(g).toMatchObject({ type: 'group', name: 'My laptop', in: 1, out: 5, transform: { position: [700, 500], rotation: 4 } });
    const [under, clip, content, over] = g.children!.map((k) => c.layers[k]);
    expect([under.type, clip.type, content.type, over.type]).toEqual(['ui.device', 'shape.rect', 'group', 'ui.device']);
    expect([under.props!.part, over.props!.part]).toEqual(['under', 'over']);
    expect(content.clip).toBe(g.children![1]);
    const s = walkthrough.screenOf({ size: [900, 562], device: 'laptop' });
    expect(c.layers[content.children![0]]).toMatchObject({ type: 'image', props: { image: 'shot', size: [s.w, s.h], fit: 'cover' }, transform: { position: [0, 0] } });
    expect(validate(doc, registryOf())).toEqual([]);
    expect(applyCore(doc, inverse).doc).toEqual(start);
  });

  it('puts a video or a composition on a frame already built, in place of what its screen showed', async () => {
    let doc = project();
    doc = applyOps(doc, (await runTool(tool, doc, { frame: 'lap', fill: 'shot' })).ops as never).doc;
    const c0 = doc.compositions[doc.root], picture = c0.layers[c0.layers.lap.children![2]].children![0];
    // dropped on the over part: the frame it belongs to
    doc = applyOps(doc, (await runTool(tool, doc, { frame: c0.layers.lap.children![3], fill: 'clip' })).ops as never).doc;
    let c = doc.compositions[doc.root], content = c.layers[c.layers.lap.children![2]];
    expect(content.children!.map((k) => c.layers[k].type)).toEqual(['video']);
    expect(c.layers[picture]).toBeUndefined();
    doc = applyOps(doc, (await runTool(tool, doc, { frame: 'lap', fill: 'app' })).ops as never).doc;
    c = doc.compositions[doc.root]; content = c.layers[c.layers.lap.children![2]];
    const s = walkthrough.screenOf({ size: [900, 562], device: 'laptop' }), k = Math.max(s.w / 400, s.h / 800);
    expect(c.layers[content.children![0]]).toMatchObject({ type: 'comp', props: { comp: 'app' } });
    expect((c.layers[content.children![0]].transform!.scale as number[])[0]).toBeCloseTo(k, 3);
    expect(validate(doc, registryOf())).toEqual([]);
  });

  // plan F14.5: a long picture scrolls on the screen, from its top to its bottom, over the frame's time
  it('scrolls a long picture on the screen, after a look at its top, until a look at its bottom', async () => {
    const start = project();
    const made = applyOps(start, (await runTool(tool, start, { device: 'phone', fill: 'shot', scroll: true, at: 1, duration: 4 })).ops as never).doc;
    const c = made.compositions[made.root], fill = Object.values(c.layers).find((l) => l.type === 'image')!;
    const k = (fill.props!.focus as { $k: { t: number; v: number[] }[] }).$k;
    expect(k.map((x) => x.v)).toEqual([[0.5, 0], [0.5, 1]]);
    expect(k[0].t).toBeCloseTo(1.6, 3);
    expect(k[1].t).toBeCloseTo(4.4, 3);
    expect(validate(made, registryOf())).toEqual([]);
    // on a frame already there: over its own time
    const framed = applyOps(start, (await runTool(tool, start, { frame: 'lap', fill: 'shot', scroll: true })).ops as never).doc, fc = framed.compositions[framed.root];
    const fk = (Object.values(fc.layers).find((l) => l.type === 'image')!.props!.focus as { $k: { t: number }[] }).$k;
    expect([fk[0].t, fk[1].t]).toEqual([1.6, 4.4]);
    // without scroll, the picture stays put; a video does not scroll
    const still = applyOps(start, (await runTool(tool, start, { device: 'phone', fill: 'shot' })).ops as never).doc;
    expect(Object.values(still.compositions[still.root].layers).find((l) => l.type === 'image')!.props!.focus).toBeUndefined();
    const clip = applyOps(start, (await runTool(tool, start, { device: 'phone', fill: 'clip', scroll: true })).ops as never).doc;
    expect(Object.values(clip.compositions[clip.root].layers).find((l) => l.type === 'video')!.props!.focus).toBeUndefined();
  });

  it('refuses what cannot cover a screen, and a layer that is no frame', async () => {
    const doc = project();
    await expect(runTool(tool, doc, { frame: 'lap', fill: 'nothing' })).rejects.toThrow(/no image, video or composition/);
    await expect(runTool(tool, doc, { frame: 'lap', fill: doc.root })).rejects.toThrow(/no image, video or composition/);
    await expect(runTool(tool, doc, { frame: 'holder', fill: 'shot' })).rejects.toThrow(/no device frame/);
  });
});

describe('interface pieces', () => {
  const node = (type: string) => iface.nodes.find((n) => n.type === type)!;
  /** a node's props at their defaults, then the given ones */
  const propsOf = (type: string, extra: Record<string, unknown> = {}) => ({ ...Object.fromEntries(Object.entries(node(type).props).map(([k, d]) => [k, (d as { default: unknown }).default])), ...extra });
  // the engine's host throws for an id the document does not hold, as `assetInfo` and `asset` do in the editor and the CLI
  const host = { t: 0, layerIn: 0, asset: (id: string) => { throw new Error(`unknown asset: ${id}`); }, assetInfo: (id: string) => { throw new Error(`unknown asset: ${id}`); } } as never;
  /** what a node writes, and the calls it makes */
  function draw(type: string, extra: Record<string, unknown> = {}) {
    const ctx = recorder() as CanvasRenderingContext2D & { calls: string[] };
    const texts: string[] = [];
    (ctx as unknown as Record<string, unknown>).fillText = (s: unknown) => { texts.push(String(s)); };
    node(type).render.canvas2d!(ctx, propsOf(type, extra) as never, host);
    return { calls: ctx.calls, texts };
  }
  const phone = async (comp = { width: 1080, height: 1920 }) => {
    const { doc } = newProject({ name: 'T', ...comp, fps: 30, duration: 6 });
    const out = await runTool(walkthrough.tools[1], doc, { device: 'phone', name: 'Phone' });
    const next = applyOps(doc, out.ops as never).doc;
    const layers = next.compositions[doc.root].layers;
    const content = Object.entries(layers).find(([, l]) => l.name === 'Phone · content')![0];
    return { doc: next, content, layers };
  };
  const screenTool = iface.tools.find((t) => t.name === 'screen')!;

  it('has its pieces and the screen tool', () => {
    expect(iface.nodes.map((n) => n.type).slice(0, 10)).toEqual(['ui.row', 'ui.plan', 'ui.cart', 'ui.ring', 'ui.bar', 'ui.badge', 'ui.toast', 'ui.toggle', 'ui.button', 'ui.table']);
    expect(iface.nodes.map((n) => n.type)).toEqual(expect.arrayContaining(['ui.field', 'ui.select', 'ui.search']));
    for (const n of iface.nodes) for (const k of ['theme', 'accent', 'font', 'width', 'scale']) expect(n.props, `${n.type} ${k}`).toHaveProperty(k);
  });

  it('every piece draws at both themes, at both ends of its scale, without throwing', () => {
    for (const n of iface.nodes) for (const theme of ['light', 'dark']) for (const scale of [0.5, 2]) {
      const { calls } = draw(n.type, { theme, scale });
      expect(calls.length, `${n.type} ${theme} ${scale}`).toBeGreaterThan(2);
    }
  });

  it('fills a form: a field typed letter by letter, a list that opens, a search with its results (plan P11.1)', () => {
    // the field: the typed part only, its caret while focused, dots for a password, the message in the error colour
    expect(draw('ui.field', { value: 'ada@example.com', typed: 0.2 }).texts).toContain('ada');
    expect(draw('ui.field', { value: 'secret', hidden: true }).texts).toContain('••••••');
    expect(draw('ui.field', { value: '', typed: 0 }).texts).toContain('you@example.com');
    const caret = (t: number) => { const ctx = recorder(); node('ui.field').render.canvas2d!(ctx, propsOf('ui.field', { state: 'focus' }) as never, { ...(host as object), t } as never); return ctx.calls.filter((c) => c.startsWith('fillRect(')).length; };
    expect(caret(0)).toBe(1);
    expect(caret(0.6)).toBe(0);
    const styles: string[] = [];
    const ctx = recorder();
    const watched = new Proxy(ctx, { set: (t, k, v) => { if (k === 'fillStyle' || k === 'strokeStyle') styles.push(String(v)); return Reflect.set(t, k, v); }, get: (t, k) => Reflect.get(t, k) });
    node('ui.field').render.canvas2d!(watched as never, propsOf('ui.field', { state: 'error', message: 'Not an email' }) as never, host);
    expect(styles).toContain(iface.PALETTE.light.danger);
    expect(iface.pieceHeight('field', { message: 'x' })).toBeGreaterThan(iface.pieceHeight('field', {}));
    // the list: closed, only the value; open, every option, the chosen one ticked
    expect(draw('ui.select', { open: 0 }).texts).toEqual(['Country', 'France']);
    expect(draw('ui.select', { open: 1 }).texts).toEqual(['Country', 'France', 'Benin', 'Canada', 'France', 'Japan']);
    // the search: the query typed, its results only once typed in full, the query's letters set apart in each
    expect(draw('ui.search', { typed: 0.5 }).texts).toEqual(['li']);
    expect(draw('ui.search', { typed: 1 }).texts).toEqual(['lin', 'Lin', 'en tote', 'Lin', 'en shirt', 'Lin', 'dt chocolate']);
    expect(draw('ui.search', { typed: 1, shown: 0.34 }).texts).toEqual(['lin', 'Lin', 'en tote', 'Lin', 'en shirt']);
    // the button: a success and an error with their mark and the result's label
    expect(draw('ui.button', { state: 'success', doneLabel: 'Paid' }).texts).toEqual(['Paid']);
    expect(draw('ui.button', { state: 'error' }).texts).toEqual(['Continue']);
    expect(iface.typedOf('héllo', 0.5)).toBe('hél');
  });

  it('navigates: tabs whose mark slides, a menu that opens, a window over a dimmed screen, settings (plan P11.2)', () => {
    // the tabs: the mark's rectangle moves with the active index, half-way at 0.5
    const markX = (active: number) => { const ctx = recorder(); node('ui.tabs').render.canvas2d!(ctx, propsOf('ui.tabs', { active }) as never, host); return Number(ctx.calls.filter((c) => c.startsWith('roundRect(')).at(-1)!.slice(10).split(',')[0]); };
    expect(markX(0.5)).toBeGreaterThan(markX(0));
    expect(markX(0.5)).toBeLessThan(markX(1));
    expect(draw('ui.tabs').texts).toEqual(['Overview', 'Activity', 'Settings']);
    // the menu: nothing closed, its items and shortcuts open, the divider not an item
    expect(draw('ui.menu', { open: 0 }).texts).toEqual([]);
    expect(draw('ui.menu', { open: 1 }).texts).toEqual(['Rename', 'F2', 'Duplicate', '⌘D', 'Delete']);
    expect(iface.pieceHeight('menu', {})).toBe(12 + 3 * 42 + 13);
    // the window: its title, text and two buttons; gone at 0
    expect(draw('ui.dialog', { open: 0 }).texts).toEqual([]);
    expect(draw('ui.dialog').texts).toEqual(expect.arrayContaining(['Delete this project?', 'Cancel', 'Delete']));
    // the settings: section titles in capitals, each setting, the values written, a switch for each on
    const st = draw('ui.settings');
    expect(st.texts).toEqual(['NOTIFICATIONS', 'Push', 'Email digest', 'ACCOUNT', 'Language', 'English', 'Plan', 'Pro']);
    expect(iface.pieceHeight('settings', {})).toBe(2 * (30 + 2 * 52 + 16));
  });

  it('shows contents: a calendar, a player, a profile, a message, a neutral card and a dashboard (plan P11.3)', () => {
    // the calendar: March 2026 starts on a Sunday, its weeks from Monday; the month named in the language
    expect(iface.monthGrid(2026, 3, 1)[0]).toEqual([null, null, null, null, null, null, 1]);
    expect(iface.monthGrid(2026, 3, 0)[0][0]).toBe(1);
    expect(draw('ui.calendar', { locale: 'fr' }).texts[0]).toBe('Mars 2026');
    expect(draw('ui.calendar').texts).toContain('31');
    // the player: the times from the progress, as m:ss
    expect(draw('ui.player', { progress: 0.5, duration: 200 }).texts).toEqual(['Morning light', 'The Quiet Rooms', '1:40', '-1:40']);
    // the profile: name, handle, figures and button
    expect(draw('ui.profile').texts).toEqual(['AL', 'Ada Lemaire', '@ada · Designer', '48', 'Projects', '1.2k', 'Followers', '310', 'Following', 'Follow']);
    // the message: typing dots first (no text), then the text; a notification with its sender and time
    expect(draw('ui.message', { typed: 0.1 }).texts).toEqual(['Sam']);
    expect(draw('ui.message', { typed: 1 }).texts.join(' ')).toBe('Sam Are you around for a call at 4? now');
    const note = draw('ui.message', { kind: 'notification' }).texts;
    expect(note.slice(0, 2)).toEqual(['Sam', 'now']);
    expect(note[2]).toMatch(/^Are you/);
    // the card: masked but for the last four figures, whatever is typed
    expect(draw('ui.payment', { last4: '4000 1234 5678 9010' }).texts).toContain('•••• •••• •••• 9010');
    expect(iface.pieceHeight('payment', {}, 340)).toBeCloseTo(340 / 1.586, 6);
    // the dashboard: the tiles in, then the curve drawn on with the progress
    const strokes = (progress: number) => draw('ui.dashboard', { progress }).calls.filter((c) => c.startsWith('lineTo(')).length;
    expect(draw('ui.dashboard', { progress: 0 }).texts).toEqual([]);
    expect(strokes(0.8)).toBeLessThan(strokes(1));
  });

  it('animates the states: hover, press, a button\'s round from loading to its result, a field\'s shake (plan P11.4)', async () => {
    // hover and press on the pieces the pointer touches, none on the others
    for (const n of iface.nodes) expect('press' in n.props, n.type).toBe(['ui.row', 'ui.plan', 'ui.button', 'ui.toggle', 'ui.field', 'ui.select', 'ui.tabs', 'ui.payment'].includes(n.type));
    const overlays = (extra: Record<string, unknown>) => draw('ui.row', extra).calls.filter((c) => c.startsWith('roundRect(')).length;
    expect(overlays({ hover: 0.5 })).toBe(overlays({}) + 1);
    expect(draw('ui.row', { press: 1 }).calls).toContain('scale(1,1)');
    // the button's phase: the label, then the spinner (no label), then the outcome's label and mark
    expect(draw('ui.button', { phase: 0.5 }).texts).toEqual(['Continue']);
    expect(draw('ui.button', { phase: 1.5 }).texts).toEqual([]);
    expect(draw('ui.button', { phase: 3, doneLabel: 'Sent' }).texts).toEqual(['Sent']);
    // the first move is the piece's own centring, the second the shake
    const shakeAt = (phase: number) => Number(draw('ui.button', { phase, outcome: 'error' }).calls.filter((c) => c.startsWith('translate('))[1].slice(10).split(',')[0]);
    expect(Math.abs(shakeAt(2.08))).toBeGreaterThan(0);
    expect(shakeAt(3)).toBe(0);
    // the field shakes while its shake runs, and stands still at both ends
    const moved = (shake: number) => draw('ui.field', { shake }).calls.filter((c) => c.startsWith('translate(')).length;
    expect(moved(0.1)).toBe(moved(0) + 1);
    expect(moved(1)).toBe(moved(0));
    // the screen tool takes every piece
    const { doc, content } = await phone();
    const out = await runTool(screenTool, doc, { into: content, theme: 'dark', pieces: [{ piece: 'tabs' }, { piece: 'field', props: { state: 'focus' } }, { piece: 'calendar' }] });
    expect(out.ops.filter((o: any) => o.op === 'add' && /\/layers\/ui-/.test(o.path)).map((o: any) => o.value.type)).toEqual(['ui.tabs', 'ui.field', 'ui.calendar']);
  });

  it('light and dark are two palettes, not one inverted', () => {
    const fills = (theme: string) => draw('ui.row', { theme }).calls.filter((c) => c.startsWith('fill(')).length;
    expect(fills('light')).toBe(fills('dark'));
    const colours = (theme: string) => { const ctx = recorder(); const seen: string[] = []; const proxy = new Proxy(ctx, { set: (t, k, v) => { if (k === 'fillStyle') seen.push(String(v)); return Reflect.set(t, k, v); } }); node('ui.row').render.canvas2d!(proxy, propsOf('ui.row', { theme }) as never, host); return seen; };
    expect(colours('light')).not.toEqual(colours('dark'));
    expect(colours('dark')).toContain(iface.PALETTE.dark.text);
    expect(iface.PALETTE.dark.text).not.toBe(iface.PALETTE.light.text);
    expect(iface.PALETTE.dark.surface).not.toBe(iface.PALETTE.light.surface);
  });

  it('a row that is done draws its check mark; one that is not draws none', () => {
    const ticks = (done: boolean, check = 'box') => draw('ui.row', { done, check }).calls.filter((c) => c.startsWith('lineTo(')).length;
    expect(ticks(true)).toBeGreaterThan(ticks(false));
    expect(ticks(true, 'circle')).toBeGreaterThan(ticks(false, 'circle'));
    expect(ticks(true, 'none')).toBe(ticks(false, 'none'));
  });

  it('the height of a plan grows with its features, for the same width', () => {
    const h = (n: number) => node('ui.plan').bounds!(propsOf('ui.plan', { features: Array.from({ length: n }, (_, i) => `feature ${i}`) }) as never)!.h;
    expect(h(5)).toBeGreaterThan(h(2));
    expect(h(2)).toBeGreaterThan(h(0));
    // the box is as wide as the piece, hung from its top edge so a stack of them does not overlap
    expect(node('ui.plan').bounds!(propsOf('ui.plan', { width: 600 }) as never)).toMatchObject({ x: -300, y: 0, w: 600 });
  });

  it('a cart without a total shows the sum of quantity by price, formatted for its language', () => {
    const items = [{ name: 'Mug', qty: 2, price: 30 }, { name: 'Tote', qty: 1, price: 60 }];
    const flat = (s: string[]) => s.map((t) => t.replace(/\s/g, ' '));
    expect(flat(draw('ui.cart', { items, currency: 'EUR', locale: 'fr', total: 0 }).texts)).toContain('120 €');
    expect(draw('ui.cart', { items, currency: 'EUR', locale: 'en', total: 0 }).texts).toContain('€120');
    // a total that is given wins over the sum, and a discount comes off the computed one
    expect(draw('ui.cart', { items, currency: 'EUR', locale: 'en', total: 99 }).texts).toContain('€99');
    expect(draw('ui.cart', { items, currency: 'EUR', locale: 'en', total: 0, discount: 20 }).texts).toContain('€100');
  });

  it('a ring and a bar draw more of themselves as their value grows', () => {
    const arcOf = (value: number) => draw('ui.ring', { value }).calls.filter((c) => c.startsWith('arc(')).length;
    expect(arcOf(0.5)).toBeGreaterThanOrEqual(2);
    // the track and the fill are the two rounded rectangles: the fill is the narrower
    const fillW = (value: number) => Math.min(...draw('ui.bar', { value, width: 340 }).calls.filter((c) => c.startsWith('roundRect(')).map((c) => Number(c.split(',')[2])));
    expect(fillW(0.9)).toBeGreaterThan(fillW(0.3));
    expect(fillW(0.5)).toBeLessThan(340);
    // the track is the same whatever the value: only the fill changes
    expect(draw('ui.bar', { value: 0.2 }).calls.length).toBe(draw('ui.bar', { value: 0.9 }).calls.length);
  });

  it('stacks pieces from the top with the gap between them', () => {
    const heights = [80, 120, 60];
    const rows = layoutPieces(heights.map(() => ({ piece: 'row', props: {} })), 300, 16, (_p, i) => heights[i]);
    expect(rows.map((r) => r.y)).toEqual([0, 96, 232]);
    expect(rows.map((r) => r.h)).toEqual(heights);
    // with the pieces' own heights: each starts where the one before ends, plus the gap
    const real = layoutPieces([{ piece: 'plan', props: {} }, { piece: 'row', props: {} }, { piece: 'button', props: {} }], 600, 24);
    expect(real[0].y).toBe(0);
    expect(real[1].y).toBeCloseTo(real[0].h + 24, 6);
    expect(real[2].y).toBeCloseTo(real[1].y + real[1].h + 24, 6);
    expect(real[0].h).toBe(node('ui.plan').bounds!(propsOf('ui.plan', { width: 600 }) as never)!.h);
  });

  it('screen lays one layer per piece in the content group device-screen made, as wide as the screen less two insets', async () => {
    const { doc, content, layers } = await phone();
    const s = walkthrough.screenOf({ size: [Math.round(Math.round(1920 * 0.86) * 0.5), Math.round(1920 * 0.86)], device: 'phone' });
    const out = await runTool(screenTool, doc, { into: content, pieces: [{ piece: 'row', props: { text: 'Buy milk' } }, { piece: 'plan' }, { piece: 'button', props: { label: 'Pay' } }] });
    const after = applyOps(doc, out.ops as never).doc.compositions[doc.root].layers;
    const added = (after[content].children ?? []).filter((id) => !(layers[content].children ?? []).includes(id)).map((id) => after[id]);
    expect(added.map((l) => l.type)).toEqual(['ui.row', 'ui.plan', 'ui.button']);
    for (const l of added) expect((l.props!.width as number)).toBe(Math.round(s.w) - 2 * insetOf(s.w));
    expect((added[0].props as Record<string, unknown>).text).toBe('Buy milk');
    // they enter one after the other, and nothing starts before the screen does
    const ins = added.map((l) => l.in ?? 0);
    expect(ins[1]).toBeGreaterThan(ins[0]);
    expect(ins[2]).toBeGreaterThan(ins[1]);
    expect(out.text).toContain('3 piece');
  });

  it('screen gives the screen the colour of its theme, and a title first', async () => {
    const { doc, content, layers } = await phone();
    const under = Object.entries(layers).find(([, l]) => l.type === 'ui.device' && (l.props as Record<string, unknown>).part === 'under')![0];
    const out = await runTool(screenTool, doc, { into: content, theme: 'dark', title: 'Your cart', pieces: [{ piece: 'badge', props: { text: 'New' } }] });
    expect(out.ops).toContainEqual(expect.objectContaining({ path: `/compositions/${doc.root}/layers/${under}/props/fill`, value: iface.PALETTE.dark.bg }));
    const after = applyOps(doc, out.ops as never).doc.compositions[doc.root].layers;
    const kids = (after[content].children ?? []).map((id) => after[id]);
    expect(kids.map((l) => l.type)).toEqual(['text', 'ui.badge']);
    expect((kids[1].props as Record<string, unknown>).theme).toBe('dark');
    // the badge sits under the title, not on it
    const y = (l: { transform?: { position?: unknown } }) => { const p = l.transform!.position as { $k?: { v: number[] }[] } | number[]; return Array.isArray(p) ? p[1] : p.$k!.at(-1)!.v[1]; };
    expect(y(kids[1])).toBeGreaterThan(y(kids[0]));
  });

  it('screen leaves out the pieces that do not fit, saying how many and the height they needed', async () => {
    const { doc, content, layers } = await phone();
    const out = await runTool(screenTool, doc, { into: content, pieces: Array.from({ length: 14 }, () => ({ piece: 'plan' })) });
    const after = applyOps(doc, out.ops as never).doc.compositions[doc.root].layers;
    const kept = (after[content].children ?? []).length - (layers[content].children ?? []).length;
    expect(kept).toBeGreaterThan(0);
    expect(kept).toBeLessThan(14);
    expect(out.text).toContain(`${14 - kept} of 14 pieces left out`);
    expect(out.text).toMatch(/need \d+ px/);
  });

  it('screen names the group when it is not a content group', async () => {
    const { doc } = await phone();
    const plain = { ...doc, compositions: { ...doc.compositions, [doc.root]: { ...doc.compositions[doc.root], layers: { ...doc.compositions[doc.root].layers, plain: { type: 'group', name: 'Plain', children: [] } } } } } as TrammeDoc;
    await expect(screenTool.run({ into: 'plain', pieces: [{ piece: 'row' }] } as never, { doc: plain, compId: plain.root, registry: registryOf() } as never)).rejects.toThrow(/plain/);
    await expect(screenTool.run({ into: 'nowhere', pieces: [{ piece: 'row' }] } as never, { doc: plain, compId: plain.root, registry: registryOf() } as never)).rejects.toThrow(/nowhere/);
  });

  it('the pack\'s index lines exist', () => {
    const entry = INDEX.find((e) => e.file === 'interface.js') as unknown as { entries: { name: string; kind: string }[] };
    expect(entry.entries.map((e) => e.name)).toEqual([...iface.nodes.map((n) => n.type), 'screen']);
  });
});

describe('the packs\' entries by need', () => {
  it('reads a line from the notes: the first sentence, one line, at most 110 characters', () => {
    expect(needLine({ ai: { when: 'a phone or browser frame for an interface. Then more detail' } })).toBe('a phone or browser frame for an interface');
    const long = needLine({ ai: { when: `${'word '.repeat(40)}end` } });
    expect(long.length).toBeLessThanOrEqual(110);
    expect(long.endsWith('…')).toBe(true);
    expect(needLine({ ai: { when: 'a "quoted"\n  thing; and more' } })).toBe('a "quoted" thing');
    expect(needLine({ description: 'what it does', title: 'Title' })).toBe('what it does');
    expect(needLine({ title: 'Only a title' })).toBe('Only a title');
  });

  const index = INDEX as unknown as { file: string; entries?: { name: string; kind: string; line: string }[] }[];
  it('the shipped index carries a short line for each node, tool and effect of every pack', () => {
    const modules = (import.meta as ImportMeta & { glob: (p: string, o: { eager: true }) => Record<string, unknown> }).glob('../../../plugins/*.js', { eager: true }) as Record<string, import('@tramme/core').PluginModule>;
    let total = 0;
    for (const { file, entries = [], lazy } of index as (typeof index[number] & { lazy?: boolean })[]) {
      const mod = modules[`../../../plugins/${file}`];
      const made = [...(mod.nodes ?? []), ...(mod.effects ?? []), ...(mod.tools ?? [])];
      expect(entries.length, file).toBe(made.length);
      for (const e of entries) {
        expect(e.line.length, `${file} ${e.name}`).toBeGreaterThan(0);
        expect(e.line.length, `${file} ${e.name}`).toBeLessThanOrEqual(110);
        // a lazy pack's entries stay out of the assistant's instructions (one line says the pack is there: plan G2.2)
        if (!lazy) total += e.line.length;
      }
    }
    expect(total).toBeLessThanOrEqual(6000);
    const walk = index.find((e) => e.file === 'walkthrough.js')!.entries!;
    expect(walk.find((e) => e.name === 'ui.device')?.kind).toBe('node');
    expect(walk.find((e) => e.name === 'device-screen')?.kind).toBe('tool');
  });
  it('lists the entries as prompt lines: the name, its pack, what it is for', async () => {
    const { packLines } = await import('../src/packs.ts');
    const lines = packLines(INDEX as never);
    expect(lines.length).toBe(index.reduce((n, e) => n + (e.entries?.length ?? 0), 0));
    expect(lines.some((l) => l.startsWith('ui.device (UI walkthrough): '))).toBe(true);
    expect(lines.every((l) => !l.includes(String.fromCharCode(10)))).toBe(true);
  });
});

describe('the icons data', () => {
  it('keeps the strokes drawn as line elements: the alert circle has its bar and its dot', () => {
    const data = JSON.parse(readFileSync(new URL('../../../plugins/icons/lucide.json', import.meta.url), 'utf8')) as { icons: Record<string, { d: unknown[] }> };
    expect(data.icons['circle-alert'].d).toHaveLength(3);
    expect(data.icons['circle-check'].d).toHaveLength(2);
  });
});

describe('the packs keep the engine\'s contracts', () => {
  const ALL = PACKS as unknown as import('@tramme/core').PluginModule[];
  const host = (t: number, size = [1920, 1080]) => ({
    layerId: 'sim', layerIn: 0, t, frame: Math.round(t * 30), fps: 30, width: size[0], height: size[1], duration: 4,
    asset: () => null, assetInfo: () => ({}), assetUrl: () => '', layer: () => null, value: () => undefined,
  }) as never;
  const defaults = (props: Record<string, { default: unknown }>) => Object.fromEntries(Object.entries(props).map(([k, d]) => [k, d.default]));
  const freeze = (x: unknown): unknown => { if (x && typeof x === 'object' && !Object.isFrozen(x)) { Object.freeze(x); Object.values(x).forEach(freeze); } return x; };

  it('every setting of every pack has a type the engine knows, written as the engine names it', async () => {
    const { PROP_TYPES } = await import('@tramme/core');
    for (const mod of ALL) {
      const schemas: [string, Record<string, { type: string }>][] = [
        ...(mod.nodes ?? []).map((n) => [`node ${n.type}`, n.props] as [string, never]),
        ...(mod.effects ?? []).map((e) => [`effect ${e.type}`, e.props ?? {}] as [string, never]),
        ...(mod.modifiers ?? []).map((m) => [`modifier ${m.type}`, m.params ?? {}] as [string, never]),
      ];
      for (const [where, props] of schemas) for (const [k, d] of Object.entries(props)) expect(PROP_TYPES, `${mod.meta?.name}, ${where}: ${k} is "${d.type}"`).toContain(d.type);
    }
  });

  it('every simulated node starts and steps without error, never changing the state it is given', () => {
    let sims = 0;
    for (const mod of ALL) {
      for (const node of mod.nodes ?? []) {
        if (!node.simulate) continue;
        sims++;
        const p = defaults(node.props as never), sim = node.simulate;
        let s = freeze(sim.init(p as never, host(0)));
        for (let f = 1; f <= 5; f++) s = freeze(sim.step(s, p as never, 1 / 30, host(f / 30)));
        expect(JSON.stringify(s), `${node.type}`).not.toMatch(/NaN/);
      }
    }
    expect(sims).toBeGreaterThanOrEqual(5);
  });

  it('every node draws at a size of nothing, almost nothing or below, without a negative radius or a number that is not one', () => {
    const strict = () => {
      const ctx = recorder() as unknown as Record<string, unknown>;
      const bad = (name: string, ...a: unknown[]) => { throw new Error(`${name}(${a.map(String).join(', ')})`); };
      return new Proxy(ctx, {
        get: (t, k: string) => {
          const v = (t as Record<string, unknown>)[k];
          if (k === 'arc') return (...a: number[]) => (a[2] < 0 || a.some((x) => typeof x === 'number' && !Number.isFinite(x)) ? bad(k, ...a) : (v as (...x: unknown[]) => void)(...a));
          if (k === 'ellipse') return (...a: number[]) => (a[2] < 0 || a[3] < 0 || a.some((x) => typeof x === 'number' && !Number.isFinite(x)) ? bad(k, ...a) : (v as (...x: unknown[]) => void)(...a));
          return v;
        },
        set: (t, k: string, v) => { (t as Record<string, unknown>)[k] = v; return true; },
      }) as never;
    };
    for (const mod of ALL) {
      for (const node of mod.nodes ?? []) {
        if (!node.render?.canvas2d || node.simulate) continue;
        const props = defaults(node.props as never) as Record<string, unknown>;
        for (const size of [[0, 0], [2, 2], [12, 8], [-50, -30]]) {
          const p = { ...props, ...('size' in props ? { size } : {}), ...('width' in props && typeof props.width === 'number' ? { width: size[0] } : {}) };
          for (const t of [0.1, 1.5]) {
            try { node.render.canvas2d(strict(), p as never, host(t, size)); }
            catch (e) { if (/^(arc|ellipse)\(/.test((e as Error).message)) throw new Error(`${mod.meta?.name}, ${node.type} at ${size.join('×')}: ${(e as Error).message}`); }
          }
        }
      }
    }
  });
});

describe('a pack node added from the menu', () => {
  it('brings the data files it reads, once, where the pack\'s tool puts them', async () => {
    const { packFilesFor } = await import('../src/packs.ts');
    const { doc } = newProject({ name: 'P', width: 1920, height: 1080, fps: 30, duration: 4 });
    const node = { type: 'math.formula', props: { glyphs: { type: 'asset', default: null, packFile: 'glyphs.json', assetType: 'json' } } };
    const packs = [{ file: 'math.js', name: 'math', entries: [{ name: 'math.formula', kind: 'node' as const, line: '' }] }];
    const wrote: string[] = [];
    const first = await packFilesFor(doc, node as never, packs, async () => '{"glyphs":{}}', async (path) => { wrote.push(path); return path; });
    expect(wrote).toEqual(['assets/math/glyphs.json']);
    expect(first.props).toEqual({ glyphs: 'math-glyphs' });
    expect(first.ops).toEqual([{ op: 'add', path: '/assets/math-glyphs', value: { type: 'json', src: 'assets/math/glyphs.json', name: 'math glyphs.json' } }]);
    // the table already in the project (the formula tool wrote it): reused, nothing written
    doc.assets.mine = { type: 'json', src: 'assets/math/glyphs.json' };
    const again = await packFilesFor(doc, node as never, packs, async () => '{}', async (path) => { wrote.push(path); return path; });
    expect(again).toEqual({ props: { glyphs: 'mine' }, ops: [] });
    expect(wrote).toHaveLength(1);
    // a node of no shipped pack: nothing
    expect(await packFilesFor(doc, { type: 'own', props: { data: { type: 'asset', default: null, packFile: 'x.json' } } } as never, packs, async () => '', async (p) => p)).toEqual({ props: {}, ops: [] });
  });
});
