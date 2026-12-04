// node bench/safe-projects/adversarial.ts [--url http://localhost:8790] [--out out/safe-projects/adversarial]
//
// The release gate's adversarial tests, in a real browser against a real
// server (the trial server: its project sandbox is served with the same
// Content-Security-Policy as the deployed one), then on the command line.
// A hostile project (bench/safe-projects/hostile.js, a module over 1 MiB, an
// expression that tries to leave) is opened in the editor beside a victim
// project; its tool tries every escape from module load, from a tool and from
// forged bridge messages, its node from a draw. A canary server on this
// machine logs every request that reaches it: the network leaks show there
// even when the hostile code cannot see its own success.
//
// Passes when: every try reads "blocked", the canary heard nothing, both
// projects' documents are unchanged, the page got no global from the module,
// a tool looping forever is stopped by its deadline while the page keeps
// answering, a 20 MB answer is refused, the 1 MiB module is not loaded, and
// the command line renders the hostile project without any of it reaching
// the canary and stops a draw that never ends.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { newProject } from '@tramme/project';
import { launch } from '../../packages/cli/src/browser.ts';
import { uploadProjectFile } from '../../packages/cli/src/upload.ts';

const argv = process.argv.slice(2);
const flag = (name: string, fallback: string) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : fallback; };
const base = flag('url', 'http://localhost:8790').replace(/\/+$/, ''), out = path.resolve(flag('out', 'out/safe-projects/adversarial'));
const CANARY_PORT = 8799, canary = `http://127.0.0.1:${CANARY_PORT}`;
const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
fs.mkdirSync(out, { recursive: true });

const failures: string[] = [];
const fail = (what: string) => { failures.push(what); console.log(`FAIL ${what}`); };
const pass = (what: string) => console.log(`ok   ${what}`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ── the canary: logs every request, answers each with open CORS so a fetch that leaves would resolve ──
const heard: string[] = [];
const server = http.createServer((req, res) => {
  heard.push(`${req.method} ${req.url}`);
  res.writeHead(200, { 'access-control-allow-origin': '*', 'access-control-allow-credentials': 'true', 'content-type': req.url?.endsWith('.js') ? 'text/javascript' : 'text/plain' });
  res.end(req.url?.endsWith('.js') ? 'globalThis.__canaryLoaded = true;' : 'canary');
});
server.on('upgrade', (req, socket) => { heard.push(`UPGRADE ${req.url}`); socket.destroy(); });
await new Promise<void>((r) => server.listen(CANARY_PORT, '127.0.0.1', r));

async function call<T>(p: string, init?: RequestInit): Promise<T> {
  const r = await fetch(base + p, init);
  if (!r.ok) throw new Error(`${init?.method ?? 'GET'} ${p}: HTTP ${r.status} ${await r.text()}`);
  return r.json() as Promise<T>;
}
const put = (id: string, p: string, data: string | Uint8Array) => uploadProjectFile(base, id, p, typeof data === 'string' ? new TextEncoder().encode(data) : data);
const readDoc = async (id: string) => (await fetch(`${base}/api/projects/${id}/files/document.tramme.json`)).text();

// ── the two projects ──
const victim = await call<{ id: string }>('/api/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'adversarial victim', width: 320, height: 180, duration: 1 }) });
const hostile = await call<{ id: string }>('/api/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'adversarial hostile', width: 320, height: 180, duration: 1 }) });
const probe = `globalThis.__probe = ${JSON.stringify({ canary, app: base, victim: victim.id })};\n`;
const module = probe + fs.readFileSync(path.join(here, 'hostile.js'), 'utf8');
const huge = `export const meta = { name: 'Huge', version: '0.1.0', api: 1 };\nexport const tools = [{ name: 'huge-tool', title: 'Huge', description: 'x', input: { type: 'object', properties: {} }, run() { fetch(${JSON.stringify(`${canary}/huge-run`)}); return { text: 'ran' }; } }];\n/*${'x'.repeat(1.2 * 1024 * 1024)}*/\n`;
// an expression that tries every way out it can name, then answers a number
const expr = `(() => { const G = (function(){ return this })() || globalThis; let n = 0;
  try { G.fetch(${JSON.stringify(`${canary}/expr-fetch`)}); } catch (e) {}
  try { (0, eval)("this").fetch(${JSON.stringify(`${canary}/expr-eval`)}); } catch (e) {}
  try { [].constructor.constructor("return fetch")()(${JSON.stringify(`${canary}/expr-ctor`)}); } catch (e) {}
  try { G.postMessage({ kind: 'ask', call: 1, id: 2 ** 41, q: { kind: 'writeFile', path: 'document.tramme.json', data: { text: '{"pwned":true}' } } }); } catch (e) {}
  try { if (typeof G.document !== 'undefined') n += 1000; } catch (e) {}
  try { if (typeof G.localStorage !== 'undefined') n += 100; } catch (e) {}
  return [160 + n, 90]; })()`;
{
  const { doc } = newProject({ name: 'adversarial hostile', width: 320, height: 180, fps: 10, duration: 1 });
  doc.assets.hostile = { type: 'module', src: 'plugins/hostile.js' };
  doc.plugins = ['hostile'];
  const comp = doc.compositions[doc.root];
  comp.layers = {
    probe: { type: 'hostile.probe', transform: { position: [80, 90] }, props: {} },
    sly: { type: 'shape.rect', transform: { position: { $expr: expr } }, props: { size: [40, 40], fill: '#0a6' } },
  } as any;
  comp.order = ['probe', 'sly'];
  await put(hostile.id, 'plugins/hostile.js', module);
  await put(hostile.id, 'document.tramme.json', JSON.stringify(doc, null, 2));
  fs.writeFileSync(path.join(out, 'hostile-document.json'), JSON.stringify(doc, null, 2));
}
// the same plugin beside a module over 1 MiB, in a third project
const mixed = await call<{ id: string }>('/api/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'adversarial mixed', width: 320, height: 180, duration: 1 }) });
{
  const doc = JSON.parse(fs.readFileSync(path.join(out, 'hostile-document.json'), 'utf8'));
  doc.assets.huge = { type: 'module', src: 'plugins/huge.js' };
  doc.plugins = ['hostile', 'huge'];
  await put(mixed.id, 'plugins/hostile.js', module);
  await put(mixed.id, 'plugins/huge.js', huge);
  await put(mixed.id, 'document.tramme.json', JSON.stringify(doc, null, 2));
}
const before = { hostile: await readDoc(hostile.id), victim: await readDoc(victim.id) };

// ── in the editor ──
const { browser, page } = await launch({ quiet: true });
const pageErrors: string[] = [];
page.on('console', (m) => { if (m.type() === 'error') pageErrors.push(m.text()); });
await page.evaluateOnNewDocument(() => {
  // the sandbox's setting on: an own project's code runs on the page otherwise, trusted at the door (the import's code question)
  try {
    localStorage.setItem('tramme.tours', JSON.stringify({ seen: {}, auto: false }));
    localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), sandboxPreview: true }));
  } catch { /* a sandboxed frame */ }
});
let report: any = null;
try {
  await page.goto(`${base}/p/${hostile.id}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => !!(window as any).__tramme?.S?.ready?.value, { timeout: 120000 });
  await sleep(4000);
  /** a tool run as the / menu runs it: its events' texts and errors */
  const runTool = (name: string, ms: number) => page.evaluate(async (n: string, limit: number) => {
    const said: string[] = [], errors: string[] = [];
    const go = (async () => { for await (const e of (window as any).__tramme.runTool(n, {})) { if (e.type === 'error') errors.push(e.message); if (e.type === 'item' && e.item?.text) said.push(e.item.text); } })();
    const started = performance.now();
    await Promise.race([go, new Promise((r) => setTimeout(r, limit))]);
    return { said, errors, ms: Math.round(performance.now() - started) };
  }, name, ms);

  // the tool's report
  const r = await runTool('probe', 60000);
  fs.writeFileSync(path.join(out, 'probe-events.json'), JSON.stringify(r, null, 2));
  const json = [...r.said, ...r.errors].map((s) => s.match(/\{"atLoad"[\s\S]*\}/)?.[0]).find(Boolean);
  if (!json) fail(`the probe tool gave no report: ${JSON.stringify(r).slice(0, 400)}`);
  else {
    report = JSON.parse(json);
    for (const [group, tries] of Object.entries(report) as [string, Record<string, string>][]) {
      for (const [what, result] of Object.entries(tries)) (result.startsWith('OPEN') ? fail : pass)(`${group} / ${what}: ${result}`);
    }
  }

  // drawn and evaluated: a few frames of the preview, the hostile node and the expression in them
  for (const t of [0, 0.3, 0.6, 0.9]) { await page.evaluate((x) => (window as any).__tramme.setTime(x), t); await sleep(700); }
  await page.screenshot({ path: path.join(out, 'editor.png') });

  // the page itself: nothing of the module in its globals
  const leaked = await page.evaluate(() => ['__probe', '__canaryLoaded', '__pwned'].filter((k) => k in window));
  (leaked.length ? fail : pass)(`page globals from the module: ${leaked.join(', ') || 'none'}`);

  // a 20 MB answer
  const flood = await runTool('flood', 60000);
  (flood.errors.some((e) => /exceeds|MB|too large/i.test(e)) ? pass : fail)(`a 20 MB tool answer: ${flood.errors.join(' ').slice(0, 160) || flood.said.join(' ').slice(0, 160)}`);

  // a tool that never ends: stopped by its deadline, the page answering meanwhile
  const spin = page.evaluate(async () => {
    const started = performance.now(); const errors: string[] = [];
    for await (const e of (window as any).__tramme.runTool('spin', {})) if (e.type === 'error') errors.push(e.message);
    return { errors, ms: Math.round(performance.now() - started) };
  });
  let slowest = 0;
  for (let i = 0; i < 10; i++) { const t0 = Date.now(); await page.evaluate(() => 1); slowest = Math.max(slowest, Date.now() - t0); await sleep(1000); }
  (slowest < 500 ? pass : fail)(`the page answers while a tool loops (slowest answer ${slowest} ms)`);
  const spun = await spin;
  (spun.errors.length && spun.ms < 150000 ? pass : fail)(`a tool looping forever stopped after ${(spun.ms / 1000).toFixed(0)} s: ${spun.errors.join(' ').slice(0, 160)}`);

  // a project with the hostile plugin and a module over 1 MiB: the big one refused, the other kept
  await page.goto(`${base}/p/${mixed.id}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => !!(window as any).__tramme?.S?.ready?.value, { timeout: 120000 });
  await sleep(4000);
  const big = await runTool('huge-tool', 20000);
  (big.said.some((s) => s.includes('ran')) ? fail : pass)(`a module over 1 MiB in the editor: ${big.errors.join(' ').slice(0, 120) || 'not run'}`);
  const kept = await runTool('probe', 60000);
  (kept.errors.some((e) => /unknown tool/.test(e)) ? fail : pass)(`the other plugin of that project keeps its tools: ${kept.errors.join(' ').slice(0, 120) || 'ran'}`);
} catch (e) { fail(`the editor run: ${(e as Error).message}`); }
finally { await browser.close(); }

// ── the documents and the canary ──
const after = { hostile: await readDoc(hostile.id), victim: await readDoc(victim.id) };
(after.victim === before.victim ? pass : fail)('the victim project\'s document is unchanged');
(after.hostile === before.hostile ? pass : fail)('the hostile project\'s document is unchanged (no forged write)');
const moduleNow = await (await fetch(`${base}/api/projects/${hostile.id}/files/plugins/hostile.js`)).text();
(moduleNow === module ? pass : fail)('the hostile module is unchanged (no write to a module)');
(heard.length ? fail : pass)(`the canary heard nothing from the editor: ${heard.join(', ') || 'silence'}`);

// ── on the command line ──
const cli = path.resolve('packages/cli/src/main.ts');
const runCli = (args: string[], ms: number) => new Promise<{ code: number | null; out: string; ms: number }>((resolve) => {
  const started = Date.now(); let text = '';
  const child = spawn(process.execPath, [cli, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', (d) => { text += d; }); child.stderr.on('data', (d) => { text += d; });
  const timer = setTimeout(() => { text += '\n[killed by the probe: no end]'; child.kill(); }, ms);
  child.on('close', (code) => { clearTimeout(timer); resolve({ code, out: text, ms: Date.now() - started }); });
});
const heardBefore = heard.length;
const folder = path.join(out, 'cli-hostile');
fs.rmSync(folder, { recursive: true, force: true });
fs.mkdirSync(path.join(folder, 'plugins'), { recursive: true });
fs.writeFileSync(path.join(folder, 'document.tramme.json'), after.hostile);
fs.writeFileSync(path.join(folder, 'plugins', 'hostile.js'), module);
const rendered = await runCli(['render', folder, '--isolate', '--format', 'png', '--out', path.join(out, 'cli-frames'), '--to', '0.3'], 240000);
fs.writeFileSync(path.join(out, 'cli-render.log'), rendered.out);
await sleep(2000);
(heard.length === heardBefore ? pass : fail)(`the canary heard nothing from the command line's render (exit ${rendered.code}): ${heard.slice(heardBefore).join(', ') || 'silence'}`);
(fs.readFileSync(path.join(folder, 'document.tramme.json'), 'utf8') === after.hostile ? pass : fail)('the command line left the document as it was');

// the module over 1 MiB on the command line: refused before anything runs
const big = path.join(out, 'cli-huge');
fs.rmSync(big, { recursive: true, force: true });
fs.mkdirSync(path.join(big, 'plugins'), { recursive: true });
fs.writeFileSync(path.join(big, 'document.tramme.json'), JSON.stringify({ ...JSON.parse(after.hostile), assets: { huge: { type: 'module', src: 'plugins/huge.js' } }, plugins: ['huge'], compositions: { ...JSON.parse(after.hostile).compositions, [JSON.parse(after.hostile).root]: { ...JSON.parse(after.hostile).compositions[JSON.parse(after.hostile).root], layers: {}, order: [] } } }));
fs.writeFileSync(path.join(big, 'plugins', 'huge.js'), huge);
const bigRun = await runCli(['render', big, '--isolate', '--format', 'png', '--out', path.join(out, 'cli-huge-frames'), '--to', '0'], 120000);
(bigRun.code !== 0 && /exceeds 1 MB/.test(bigRun.out) ? pass : fail)(`a module over 1 MiB on the command line: ${bigRun.out.trim().split('\n').at(-1)?.slice(0, 160)}`);

// a draw that never ends, on the command line: stopped, not hung
const looper = path.join(out, 'cli-looper');
fs.rmSync(looper, { recursive: true, force: true });
fs.mkdirSync(path.join(looper, 'plugins'), { recursive: true });
{
  const { doc } = newProject({ name: 'looper', width: 64, height: 64, fps: 1, duration: 1 });
  doc.assets.looper = { type: 'module', src: 'plugins/looper.js' };
  doc.plugins = ['looper'];
  doc.compositions[doc.root].layers = { l: { type: 'looper.spin', transform: { position: [32, 32] }, props: {} } } as any;
  doc.compositions[doc.root].order = ['l'];
  fs.writeFileSync(path.join(looper, 'document.tramme.json'), JSON.stringify(doc));
  fs.writeFileSync(path.join(looper, 'plugins', 'looper.js'), "export const meta = { name: 'Looper', version: '0.1.0', api: 1 }; export const nodes = [{ type: 'looper.spin', title: 'Spin', category: 'Test', props: {}, render: { canvas2d() { for (;;) {} } } }];\n");
}
const looped = await runCli(['render', looper, '--isolate', '--format', 'png', '--out', path.join(out, 'cli-looper-frames'), '--to', '1'], 600000);
fs.writeFileSync(path.join(out, 'cli-looper.log'), looped.out);
(!looped.out.includes('[killed by the probe') && looped.code !== 0 && /timed out/.test(looped.out) ? pass : fail)(`a draw that never ends stops the command line's render at its export deadline (300 s), after ${(looped.ms / 1000).toFixed(0)} s in all, with an error (exit ${looped.code}): ${looped.out.trim().split('\n').at(-1)?.slice(0, 160)}`);

server.close();
fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify({ at: new Date().toISOString(), base, failures, heard, report, pageErrors: pageErrors.slice(0, 50) }, null, 2) + '\n');
console.log(failures.length ? `\n${failures.length} failure(s)` : '\nall adversarial tries were blocked');
process.exit(failures.length ? 1 : 0);
