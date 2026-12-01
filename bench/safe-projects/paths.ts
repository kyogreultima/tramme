// node bench/safe-projects/paths.ts [--url http://localhost:8790] [--out out/safe-projects/paths]
//
// The release gate's real paths on this machine: a project that carries code
// (a plugin drawing a node, an expression) packed as a .tramme archive, then
// imported → reopened → previewed → a still → exported, in the web editor
// (Chrome, the trial server) with the sandbox setting off and on, and on the
// command line (unpack, validate, still, render, the delivery check), each
// with and without --isolate. And the door: the same archive carrying a
// module that tries to reach a canary server, imported with the code question
// answered no, must not run anything. Windows/WebView2, macOS/WKWebView and
// Linux are not reachable from here: the result says so.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { newProject } from '@tramme/project';
import { launch } from '../../packages/cli/src/browser.ts';

const argv = process.argv.slice(2);
const flag = (name: string, fallback: string) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : fallback; };
const base = flag('url', 'http://localhost:8790').replace(/\/+$/, ''), out = path.resolve(flag('out', 'out/safe-projects/paths'));
const CLI = path.resolve('packages/cli/src/main.ts');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rows: { path: string; step: string; ok: boolean; detail: string }[] = [];
const note = (p: string, step: string, ok: boolean, detail = '') => { rows.push({ path: p, step, ok, detail }); console.log(`${ok ? 'ok  ' : 'FAIL'} ${p} / ${step}${detail ? `: ${detail}` : ''}`); };
const cli = (args: string[]) => { const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', timeout: 600000 }); return { ok: r.status === 0, out: `${r.stdout ?? ''}${r.stderr ?? ''}` }; };

// ── the canary of the door ──
const heard: string[] = [];
const canary = http.createServer((req, res) => { heard.push(`${req.method} ${req.url}`); res.writeHead(200, { 'access-control-allow-origin': '*' }); res.end('canary'); });
await new Promise<void>((r) => canary.listen(8798, '127.0.0.1', r));

// ── the project: a plugin's node, an expression ──
function project(dir: string, extra = '') {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'plugins', 'star.js'), `${extra}export const meta = { name: 'Star', version: '1.0.0', api: 1 };
export const nodes = [{ type: 'star.star', title: 'Star', category: 'Shapes', props: { radius: { type: 'number', default: 100 } },
  render: { canvas2d(ctx, p) { ctx.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? p.radius * 0.45 : p.radius, a = (i / 10) * Math.PI * 2 - Math.PI / 2; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fillStyle = '#ffd166'; ctx.fill(); } } }];
`);
  const { doc, manifest } = newProject({ name: path.basename(dir), width: 640, height: 360, fps: 24, duration: 1 });
  fs.writeFileSync(path.join(dir, 'tramme.json'), JSON.stringify(manifest, null, 2));
  doc.assets.star = { type: 'module', src: 'plugins/star.js' };
  doc.plugins = ['star'];
  const c = doc.compositions[doc.root];
  c.background = '#20242c';
  c.layers = {
    s: { type: 'star.star', transform: { position: [320, 180], rotation: { $expr: 't * 90' } }, props: { radius: 120 } },
  } as never;
  c.order = ['s'];
  fs.writeFileSync(path.join(dir, 'document.tramme.json'), JSON.stringify(doc, null, 2));
  const archive = `${dir}.tramme`;
  // its plugin is read in a browser, which a loaded machine can keep past its deadline: tried twice
  let r = cli(['pack', dir, '--out', archive]);
  if (!r.ok) r = cli(['pack', dir, '--out', archive]);
  if (!r.ok) throw new Error(`pack: ${r.out}`);
  return archive;
}
fs.mkdirSync(out, { recursive: true });
const archive = project(path.join(out, 'with-code'));
const door = project(path.join(out, 'door'), `try { fetch('http://127.0.0.1:8798/door-load'); } catch {}\n`);

// ── the web editor ──
async function web(sandbox: boolean) {
  const label = `web, Chrome, sandbox setting ${sandbox ? 'on' : 'off'}`;
  const { browser, page } = await launch({ quiet: true });
  try {
    await page.evaluateOnNewDocument((s) => {
      try {
        localStorage.setItem('tramme.tours', JSON.stringify({ seen: {}, auto: false }));
        localStorage.setItem('tramme.preferences', JSON.stringify({ ...JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'), sandboxPreview: s }));
      } catch { /* a sandboxed frame */ }
    }, sandbox);
    await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 120000 });
    const input = await page.waitForSelector('input[type=file][accept*=".tramme"]', { timeout: 60000 });
    await input!.uploadFile(archive);
    // the door: the code question names what the archive brings
    const asked = await page.waitForFunction(() => document.querySelector('.modal .btn.primary')?.closest('.modal')?.textContent ?? null, { timeout: 120000 }).then((h) => h.jsonValue() as Promise<string>).catch(() => null);
    note(label, 'import asks before running the code', !!asked, asked?.replace(/\s+/g, ' ').slice(0, 140) ?? 'no question');
    await page.click('.modal .btn.primary');
    await page.waitForFunction(() => /\/p\//.test(location.pathname) && !!(window as any).__tramme?.S?.ready?.value, { timeout: 120000 });
    const url = page.url();
    const look = async (step: string) => {
      await sleep(3000);
      for (const t of [0, 0.5, 0.9]) { await page.evaluate((x) => (window as any).__tramme.setTime(x), t); await sleep(900); }
      const err = await page.evaluate(() => (window as any).__tramme.S.renderError.value as string | null);
      note(label, `${step}: preview`, !err, err ?? 'drawn');
      const still = await page.evaluate(async () => { const b = await (window as any).__tramme.preview.thumbnail(0.5, 320); return b ? b.size : 0; }).catch((e) => { note(label, `${step}: still`, false, (e as Error).message); return -1; });
      if (still >= 0) note(label, `${step}: still`, still > 1000, `${still} bytes`);
    };
    await look('imported');
    // reopened: the same project, trusted once at the door, no second question
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForFunction(() => !!(window as any).__tramme?.S?.ready?.value, { timeout: 120000 });
    await sleep(2500);
    const again = await page.evaluate(() => !!document.querySelector('.modal .btn.primary'));
    note(label, 'reopened without a second question', !again);
    await look('reopened');
    // exported: MP4 through the editor's queue
    const exported = await page.evaluate(async () => {
      const T = (window as any).__tramme, S = T.S;
      const id = `paths-${Date.now()}`;
      T.exportQueue.add({ id, label: 'paths', format: 'mp4', doc: S.doc.peek(), base: new URL(S.docUrl.peek(), location.href).href, compId: S.compId.peek(), registry: S.registry.peek(), project: S.project.peek().name, projectId: S.project.peek().id, depth: 8, t: 0 });
      for (let i = 0; i < 600; i++) {
        const j = T.exportQueue.jobs.find((x: any) => x.id === id);
        if (j?.status === 'done') return { ok: true, detail: `${j.result.blob.size} bytes, ${j.result.seconds.toFixed(1)} s${j.result.warnings.length ? `, ${j.result.warnings.join('; ')}` : ''}` };
        if (j?.status === 'error' || j?.status === 'cancelled') return { ok: false, detail: String(j.error ?? j.status) };
        await new Promise((r) => setTimeout(r, 1000));
      }
      return { ok: false, detail: 'no end in 10 minutes' };
    });
    note(label, 'exported (MP4)', exported.ok, exported.detail);
  } catch (e) { note(label, 'run', false, (e as Error).message); }
  finally { await browser.close(); }
}
await web(false);
await web(true);

// the door answered no: nothing of the archive runs
{
  const label = 'web, Chrome, the code question answered no';
  const { browser, page } = await launch({ quiet: true });
  try {
    await page.evaluateOnNewDocument(() => { try { localStorage.setItem('tramme.tours', JSON.stringify({ seen: {}, auto: false })); } catch { /* a sandboxed frame */ } });
    await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 120000 });
    const input = await page.waitForSelector('input[type=file][accept*=".tramme"]', { timeout: 60000 });
    await input!.uploadFile(door);
    await page.waitForSelector('.modal .btn.ghost', { timeout: 120000 });
    await page.click('.modal .btn.ghost');
    await sleep(8000);
    note(label, 'nothing of the archive ran', !heard.length, heard.join(', ') || `the canary heard nothing; now at ${new URL(page.url()).pathname}`);
  } catch (e) { note(label, 'run', false, (e as Error).message); }
  finally { await browser.close(); }
}

// ── the command line ──
for (const iso of [[], ['--isolate']]) {
  const label = `command line${iso.length ? ', --isolate' : ''}`;
  const dir = path.join(out, `cli${iso.length ? '-isolate' : ''}`);
  fs.rmSync(dir, { recursive: true, force: true });
  let r = cli(['unpack', archive, '--out', dir]);
  note(label, 'unpacked (checked)', r.ok, r.out.trim().split('\n').at(-1));
  r = cli(['validate', dir]);
  note(label, 'validated', r.ok, r.out.trim().split('\n').at(-1));
  r = cli(['still', dir, '--t', '0.5', '--out', path.join(dir, 'stills'), ...iso]);
  note(label, 'still', r.ok && fs.existsSync(path.join(dir, 'stills')) && fs.readdirSync(path.join(dir, 'stills')).length > 0, r.out.trim().split('\n').at(-1));
  const mp4 = path.join(dir, 'film.mp4');
  r = cli(['render', dir, '--format', 'mp4', '--out', mp4, ...iso]);
  note(label, 'exported (MP4)', r.ok, r.out.split('\n').find((l) => /frames in/.test(l))?.trim());
  r = cli(['check-media', mp4, '--width', '640', '--height', '360', '--fps', '24', '--duration', '1']);
  note(label, 'the file checked', r.ok, r.out.trim().split('\n').at(-1));
}

canary.close();
const unreachable = ['Windows desktop app (WebView2): a desktop build is not made during development', 'macOS desktop app (WKWebView): no Mac here', 'Linux: no Linux machine here', 'the cloud mode: it does not exist yet'];
fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify({ at: new Date().toISOString(), base, rows, heard, unreachable }, null, 2) + '\n');
console.log(`\n${rows.filter((r) => !r.ok).length} failure(s) of ${rows.length}; not reached from here: ${unreachable.join('; ')}`);
