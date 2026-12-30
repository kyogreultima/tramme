// node bench/small.ts --model local:qwen2.5:7b [--local http://127.0.0.1:11434/v1] [--url http://localhost:8790] [--only title,fade]
//
// Plan R11: the twenty simple tasks of small-tasks.json run by a small model through the editor, as a user would,
// each in a new project from the same start, the changes applied without asking. Each task passes when its
// expression holds on the main composition once the turn has ended. Prints the share passed and writes
// out/bench/small/<model>.json. Needs the trial server and a model server of the OpenAI format (Ollama, LM Studio):
//   pnpm exec wrangler dev -c apps/worker/wrangler.jsonc --port 8790 --var DEV_OPEN:1 --persist-to .wrangler/state-bench
//   ollama serve   (and ollama pull qwen2.5:7b)
// Nothing here calls a paid provider: the model answers on this machine.

import fs from 'node:fs';
import path from 'node:path';
import { launch } from '../packages/cli/src/browser.ts';

const argv = process.argv.slice(2);
const flag = (name: string, fallback: string) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : fallback; };
const model = flag('model', ''), local = flag('local', 'http://127.0.0.1:11434/v1'), base = flag('url', 'http://localhost:8790').replace(/\/+$/, '');
const only = flag('only', '').split(',').filter(Boolean);
if (!model.startsWith('local:')) { console.error('--model local:<name> is needed (a model this machine serves)'); process.exit(2); }
const here = path.dirname(new URL(import.meta.url).pathname);
const spec = JSON.parse(fs.readFileSync(path.join(here, 'small-tasks.json'), 'utf8')) as { start: { layers: Record<string, unknown>; order: string[] }; tasks: { id: string; prompt: string; expect: string }[] };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const { browser, page } = await launch({ quiet: true });
  await page.evaluateOnNewDocument((s) => {
    try { localStorage.setItem('tramme.assistant', JSON.stringify(s)); localStorage.setItem('tramme.tours', JSON.stringify({ seen: {}, auto: false })); } catch { /* a sandboxed frame */ }
  }, { model, localUrl: local, apply: 'all', notify: false, small: 'auto' });
  const results: { id: string; passed: boolean; seconds: number; error?: string }[] = [];
  try {
    for (const task of spec.tasks.filter((x) => !only.length || only.includes(x.id))) {
      const r = await fetch(`${base}/api/projects`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: `small ${task.id}`, width: 1280, height: 720, duration: 6 }) });
      const project = await r.json() as { id: string };
      await page.goto(`${base}/p/${project.id}`);
      await page.waitForFunction(() => !!(window as any).__tramme?.send, { timeout: 120000 });
      await page.waitForFunction(() => (window as any).__tramme.aiRoute.value === 'local', { timeout: 60000 });
      await page.evaluate((start) => {
        const T = (window as any).__tramme, c = T.S.compId.peek();
        T.commit('start', [...Object.entries(start.layers).map(([id, value]) => ({ op: 'add', path: `/compositions/${c}/layers/${id}`, value })), ...start.order.map((id: string) => ({ op: 'add', path: `/compositions/${c}/order/-`, value: id }))]);
      }, spec.start);
      const begun = Date.now();
      await page.evaluate((text) => { void (window as any).__tramme.send(text); }, task.prompt);
      await sleep(2000);
      while (await page.evaluate(() => (window as any).__tramme.running.value as boolean) && Date.now() - begun < 10 * 60_000) await sleep(1000);
      const verdict = await page.evaluate((expr) => {
        const T = (window as any).__tramme, c = T.S.doc.peek().compositions[T.S.compId.peek()];
        const __answer = String(T.chat.peek().findLast((it: any) => it.role === 'assistant' && it.text)?.text ?? '');
        try { return { passed: !!new Function('c', '__answer', `return (${expr});`)(c, __answer) }; } catch (e) { return { passed: false, error: (e as Error).message }; }
      }, task.expect);
      results.push({ id: task.id, ...verdict, seconds: Math.round((Date.now() - begun) / 1000) });
      console.log(`${verdict.passed ? 'pass' : 'FAIL'} ${task.id} (${Math.round((Date.now() - begun) / 1000)} s)${verdict.error ? ` ${verdict.error}` : ''}`);
    }
  } finally { await browser.close(); }
  const passed = results.filter((x) => x.passed).length;
  console.log(`${model}: ${passed} of ${results.length} tasks`);
  const dir = path.join('out', 'bench', 'small');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${model.replace(/[^\w.-]+/g, '_')}.json`), JSON.stringify({ model, passed, of: results.length, results }, null, 2));
}

main().catch((e) => { console.error(e); process.exit(1); });
