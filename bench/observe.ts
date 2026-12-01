// node bench/observe.ts <series or run folder> […] [--url http://localhost:8792]
//
// What each run of bench/run.ts did, read from its project on the bench
// server and its conversation, for the questions the taste-finish roadmap
// asks of its runs: the kinds of picture the plan chose and its directions
// (step 3), the scenes built or not and why, the material (3D solids and
// models, surfaces, stock files, credits, step 4), the vocabulary of step 5
// (interface layers, tilted layers, corner pins, push-in, compare), the
// references and guides read and the critic's rounds (steps 6 and 8), and
// the cost. A run the subscription's limit cut is named as such.

import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const url = (() => { const i = argv.indexOf('--url'); return i >= 0 ? argv[i + 1] : null; })();
const names = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--url');
if (!names.length) { console.error('usage: node bench/observe.ts <series or run folder> […] [--url …]'); process.exit(1); }

interface Item { role: string; text?: string; tool?: { name: string; use?: string; summary?: string; error?: boolean }; sceneEnd?: { built: boolean; why?: string } }
interface Layer { type: string; transform?: Record<string, unknown>; effects?: { type: string }[]; props?: Record<string, unknown> }

/** run folders: a run itself (it has run.json), or every run of a series */
function runs(name: string): string[] {
  const dir = fs.existsSync(name) ? name : path.join('out', 'bench', name);
  if (fs.existsSync(path.join(dir, 'run.json'))) return [dir];
  return fs.readdirSync(dir).map((d) => path.join(dir, d)).filter((d) => fs.existsSync(path.join(d, 'run.json'))).sort();
}

const chatItems = (dir: string): Item[] => {
  const chats = path.join(dir, '.tramme', 'chats');
  if (!fs.existsSync(chats)) return [];
  return fs.readdirSync(chats).filter((f) => f !== 'index.json').flatMap((f) => (JSON.parse(fs.readFileSync(path.join(chats, f), 'utf8')).items ?? []) as Item[]);
};

async function file(base: string, id: string, p: string): Promise<string | null> {
  const r = await fetch(`${base}/api/projects/${id}/files/${p.split('/').map(encodeURIComponent).join('/')}`).catch(() => null);
  return r?.ok ? r.text() : null;
}

const count = <T,>(xs: T[], key: (x: T) => string) => { const m = new Map<string, number>(); for (const x of xs) m.set(key(x), (m.get(key(x)) ?? 0) + 1); return m; };
const list = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ') || 'none';

for (const name of names) for (const dir of runs(name)) {
  const run = JSON.parse(fs.readFileSync(path.join(dir, 'run.json'), 'utf8'));
  const project = new URL(run.project), base = url ?? project.origin, id = project.pathname.split('/').pop()!;
  const items = chatItems(dir);
  const tools = items.filter((i) => i.tool).map((i) => i.tool!);
  const used = count(tools, (t) => (t.name === 'use_tool' ? t.summary?.replace(/^Tool: /, '') ?? t.use ?? 'use_tool' : t.name));
  const cut = items.some((i) => /hit your .{0,20}limit/i.test(i.text ?? '') || /hit your .{0,20}limit/i.test(i.sceneEnd?.why ?? ''));
  const guides = tools.filter((t) => t.name === 'read_guide').map((t) => t.summary?.replace(/^Reading the guide /, '') ?? '?');

  const plan = JSON.parse((await file(base, id, 'assets/film-plan.json')) ?? 'null') as { idea?: string; kinds?: string[]; scenes?: { name: string; kind?: string; status?: string }[]; directions?: { name: string }[] } | null;
  const doc = JSON.parse((await file(base, id, 'document.tramme.json')) ?? 'null') as { compositions: Record<string, { layers: Record<string, Layer> }>; assets: Record<string, { type: string; src: string }> } | null;
  const credits = await file(base, id, 'assets/CREDITS.md');
  const layers = doc ? Object.values(doc.compositions).flatMap((c) => Object.values(c.layers)) : [];
  const types = count(layers, (l) => l.type);
  const effects = count(layers.flatMap((l) => l.effects ?? []), (e) => e.type);
  const tilted = layers.filter((l) => l.transform && ('rotationX' in l.transform || 'rotationY' in l.transform)).length;
  const stock = doc ? Object.values(doc.assets).filter((a) => /^assets\/stock\//.test(a.src)).length : 0;
  const pictures = doc ? Object.values(doc.assets).filter((a) => /^assets\/(images|generated|style)/.test(a.src)).length : 0;
  const sceneEnds = items.filter((i) => i.sceneEnd);

  console.log(`\n## ${dir.replace(/\\/g, '/')}${cut ? '  (CUT by the subscription limit)' : ''}`);
  console.log(`cost $${run.dollars}, ${run.requests} requests, ${run.minutes} min, ${tools.length} tool calls${run.criticRounds !== undefined ? `, critic rounds ${run.criticRounds}` : ''}${run.scenesApart ? `, scenes apart ${run.scenesApart}` : ''}`);
  if (plan) {
    console.log(`plan: kinds ${plan.kinds?.join(', ') ?? 'none'}; directions offered: ${plan.directions?.map((d) => d.name).join(' / ') ?? 'none'}`);
    console.log(`scenes: ${plan.scenes?.map((s) => `${s.name} (${s.kind ?? '?'}, ${s.status ?? '?'})`).join('; ') ?? 'none'}`);
    if (plan.idea) console.log(`idea: ${plan.idea.slice(0, 220)}`);
  } else console.log('plan: none (no film-plan.json)');
  if (sceneEnds.some((i) => !i.sceneEnd!.built)) console.log(`scenes not finished: ${sceneEnds.filter((i) => !i.sceneEnd!.built).map((i) => i.sceneEnd!.why?.slice(0, 80) ?? '?').join(' | ')}`);
  console.log(`style frames: ${used.get('style-frames') ?? 0} call(s); references read: ${used.get('references') ?? 0}; guides read: ${guides.join(', ') || 'none'}`);
  console.log(`material: solids ${types.get('solid.3d') ?? 0}, models ${types.get('model.3d') ?? 0}, surfaces (shader) ${types.get('shader') ?? 0}, stock files ${stock}, generated pictures ${pictures}, credits ${credits ? credits.split('\n').filter((l) => l.startsWith('- ')).length : 0} lines`);
  console.log(`vocabulary: screen ${used.get('screen') ?? 0}, device-screen ${used.get('device-screen') ?? 0}, push-in ${used.get('push-in') ?? 0}, compare ${used.get('compare') ?? 0}, tilted layers ${tilted}, corner pins ${effects.get('fx.pin') ?? 0}, web scenes ${types.get('webscene') ?? 0}`);
  console.log(`critic: critique ${used.get('critique') ?? 0}, scene-done ${used.get('scene-done') ?? 0}, check ${used.get('check') ?? 0}`);
  console.log(`layers: ${list(types)}`);
  console.log(`tools: ${list(used)}`);
}
